import { sha256, toHex, type Bytes } from './bytes.ts';
import type { Segment } from './change.ts';
import { transact, type OutPacket, type Self } from './db.ts';
import { encodePacket, type Receipts } from './packet.ts';
import { exchangePath, journalPath } from './paths.ts';
import { addRange, contains, count, last, subtract, union, type Ranges } from './ranges.ts';
import type { Replica } from './replica.ts';

/** 0 — лише на пристрої, 1 — надіслано, 2 — є у спільній папці, 3 — отримано іншим пристроєм. */
export type Delivery = 0 | 1 | 2 | 3;

const readSelf = async (replica: Replica): Promise<Self> => (await replica.db.get('self', 'self'))!;

/** Діапазони лише доповнюються, а рядки журналу незмінні, тож читання без спільної транзакції узгоджене. */
async function segments(replica: Replica, device: string, ranges: Ranges): Promise<Segment[]> {
  return Promise.all(
    ranges.map(async ([a, b]) => {
      const rows = await replica.db.getAll('log', IDBKeyRange.bound([device, a], [device, b]));
      if (rows.length !== b - a + 1) throw new Error('local log is inconsistent');
      return { device, from: a, prev: rows[0]!.prev, head: rows.at(-1)!.hash, lines: rows.map((r) => r.line) };
    }),
  );
}

async function receipts(replica: Replica): Promise<Receipts> {
  const out: Receipts = { changes: {}, packets: {}, blobs: await replica.db.getAllKeys('blobs') };
  for (const { device, ranges, packets } of await replica.db.getAll('peers')) {
    if (ranges.length) out.changes[device] = { ranges, head: (await replica.db.get('log', [device, last(ranges)]))!.hash };
    if (packets.length) out.packets[device] = packets;
  }
  return out;
}

const acknowledged = async (replica: Replica): Promise<Ranges> =>
  (await replica.db.getAll('peers')).reduce<Ranges>((acc, p) => union(acc, p.ackRanges), []);

const all = (seq: number): Ranges => (seq ? [[1, seq]] : []);

/**
 * Готує пакет і резервує його номер. null — передавати нічого.
 * journal: зміни, яких ще немає у своєму журналі папки.
 * exchange: усі зміни без квитанції (накопичувально) і фото, які ще не підтверджено.
 */
export async function buildPacket(replica: Replica, type: 'journal' | 'exchange'): Promise<{ record: OutPacket; bytes: Bytes } | null> {
  for (;;) {
    const self = await readSelf(replica);
    const outbox = await replica.db.getAll('outbox');
    let ranges: Ranges;
    let names: string[] = [];
    if (type === 'journal') {
      ranges = self.seq > self.journaledTo ? [[self.journaledTo + 1, self.seq]] : [];
      // Втрачений файл журналу передається знову, доки його зміни не потраплять у чинний пакет.
      const good = outbox.filter((p) => p.type === 'journal' && p.state !== 'lost');
      for (const p of outbox) if (p.state === 'lost') ranges = union(ranges, p.ranges);
      ranges = subtract(ranges, good.reduce<Ranges>((acc, p) => union(acc, p.ranges), []));
    } else {
      ranges = subtract(all(self.seq), await acknowledged(replica));
      const status = await blobDelivery(replica);
      names = [...status].filter(([, s]) => s < 2).map(([name]) => name);
    }
    if (!ranges.length && !names.length) return null;

    const number = self.packetNumber + 1;
    const createdAt = replica.now();
    const blobs = await Promise.all(names.map(async (name) => ({ name, bytes: (await replica.db.get('blobData', name))! })));
    const bytes = await encodePacket(replica.keys, {
      type, device: replica.device, number, prev: self.packetHash, createdAt, voids: self.voids,
      receipts: await receipts(replica), segments: await segments(replica, replica.device, ranges), blobs,
    });
    const record: OutPacket = {
      number, type, hash: toHex(sha256(bytes)), ranges, blobs: names, state: 'built', createdAt,
      path: type === 'journal' ? journalPath(replica.device, number) : exchangePath(replica.device, number, createdAt),
    };
    const reserved = await transact(replica.db, async (tx) => {
      const current = (await tx.objectStore('self').get('self'))!;
      if (current.packetNumber !== self.packetNumber) return false; // номер зайняла інша вкладка
      current.packetNumber = number;
      current.packetHash = record.hash;
      if (type === 'journal') current.journaledTo = Math.max(current.journaledTo, last(ranges));
      await tx.objectStore('self').put(current, 'self');
      await tx.objectStore('outbox').put(type === 'journal' ? { ...record, bytes } : record);
      return true;
    });
    if (reserved) return { record, bytes };
  }
}

/** Знімок: повний журнал усіх пристроїв і квитанції. null, якщо нічого не змінилося і знімок свіжий. */
export async function buildSnapshot(replica: Replica, maxAgeMs: number): Promise<{ bytes: Bytes; revision: number; createdAt: number } | null> {
  const self = await transact(replica.db, async (tx) => {
    const current = (await tx.objectStore('self').get('self'))!;
    if (current.revision === current.snapshotRevision && replica.now() - current.snapshotAt < maxAgeMs) return null;
    current.snapshotNumber += 1;
    await tx.objectStore('self').put(current, 'self');
    return current;
  });
  if (!self) return null;
  const parts = [await segments(replica, replica.device, all(self.seq))];
  const confirmed = await receipts(replica);
  for (const [device, { ranges }] of Object.entries(confirmed.changes)) parts.push(await segments(replica, device, ranges));
  const createdAt = replica.now();
  const bytes = await encodePacket(replica.keys, {
    type: 'snapshot', device: replica.device, number: self.snapshotNumber, prev: null, createdAt, voids: self.voids,
    receipts: confirmed, segments: parts.flat(), blobs: [],
  });
  return { bytes, revision: self.revision, createdAt };
}

export async function markPacket(replica: Replica, number: number, state: OutPacket['state'], path?: string): Promise<void> {
  await transact(replica.db, async (tx) => {
    const record = await tx.objectStore('outbox').get(number);
    if (!record) throw new Error(`unknown packet ${number}`);
    // Перевірений пакет не повертається до «надіслано»: система може відповісти із запізненням.
    if (record.state === 'verified' && state !== 'lost') return;
    record.state = state;
    if (path) record.path = path;
    if (state !== 'built') delete record.bytes;
    await tx.objectStore('outbox').put(record);
    const self = (await tx.objectStore('self').get('self'))!;
    self.voids = state === 'void' || state === 'lost' ? addRange(self.voids, number, number) : subtract(self.voids, [[number, number]]);
    await tx.objectStore('self').put(self, 'self');
  });
}

async function deliveryRanges(replica: Replica): Promise<[Ranges, Ranges, Ranges]> {
  const by = (states: OutPacket['state'][], packets: OutPacket[]) =>
    packets.filter((p) => states.includes(p.state)).reduce<Ranges>((acc, p) => union(acc, p.ranges), []);
  const packets = await replica.db.getAll('outbox');
  return [by(['sent'], packets), by(['verified'], packets), await acknowledged(replica)];
}

/** Стан доставки фото, доданих на цьому пристрої. */
export async function blobDelivery(replica: Replica): Promise<Map<string, Delivery>> {
  const acked = new Set((await replica.db.getAll('peers')).flatMap((p) => p.ackBlobs));
  const packets = await replica.db.getAll('outbox');
  const within = (state: OutPacket['state']) => new Set(packets.filter((p) => p.state === state).flatMap((p) => p.blobs));
  const [verified, sent] = [within('verified'), within('sent')];
  const out = new Map<string, Delivery>();
  for (const { name, own, inFolder } of await replica.db.getAll('blobs')) {
    if (own) out.set(name, acked.has(name) ? 3 : inFolder || verified.has(name) ? 2 : sent.has(name) ? 1 : 0);
  }
  return out;
}

export interface DeliverySummary {
  /** Кількість власних змін у кожному стані 0..3. */
  changes: [number, number, number, number];
  /** Час найдавнішої зміни в кожному стані. */
  oldest: [number | null, number | null, number | null, number | null];
  blobs: [number, number, number, number];
  /** Стерти дані можна лише тоді, коли все має стан 3. */
  safeToReset: boolean;
}

/** Дані для банера, значка й нагадувань. Пороги застосовує інтерфейс. */
export async function deliverySummary(replica: Replica): Promise<DeliverySummary> {
  const { seq } = await readSelf(replica);
  const [sent, verified, acked] = await deliveryRanges(replica);
  let rest = all(seq);
  const take = (ranges: Ranges): Ranges => {
    const outside = subtract(rest, ranges);
    const inside = subtract(rest, outside);
    rest = outside;
    return inside;
  };
  const [r3, r2, r1] = [take(acked), take(verified), take(sent)];
  const groups = [rest, r1, r2, r3];
  const oldest = await Promise.all(
    groups.map(async (r) => {
      if (!r.length) return null;
      const row = (await replica.db.get('log', [replica.device, r[0]![0]]))!;
      const { at, hlc } = JSON.parse(row.line) as { at?: number; hlc: string };
      return at ?? parseInt(hlc.slice(0, 12), 16);
    }),
  );
  const blobs: DeliverySummary['blobs'] = [0, 0, 0, 0];
  for (const status of (await blobDelivery(replica)).values()) blobs[status] += 1;
  const changes = groups.map(count) as DeliverySummary['changes'];
  return { changes, oldest: oldest as DeliverySummary['oldest'], blobs, safeToReset: changes[3] === seq && !blobs[0] && !blobs[1] && !blobs[2] };
}

/** Скільки власних змін уже підтвердили інші пристрої. Те саме число, що `changes[3]`, але без перегляду фото й пакетів. */
export async function acknowledgedCount(replica: Replica): Promise<number> {
  const own = all((await readSelf(replica)).seq);
  return count(subtract(own, subtract(own, await acknowledged(replica))));
}

/** Найгірший стан доставки серед власних змін сутності; для умови затвердження. */
export async function entityDelivery(replica: Replica, entity: string, id: string): Promise<Delivery> {
  const [sent, verified, acked] = await deliveryRanges(replica);
  const rows = await replica.db.getAllFromIndex('log', 'target', IDBKeyRange.bound([entity, id], [entity, id, []]));
  const status = ({ seq }: { seq: number }): Delivery =>
    contains(acked, seq) ? 3 : contains(verified, seq) ? 2 : contains(sent, seq) ? 1 : 0;
  return rows.filter((r) => r.device === replica.device).reduce<Delivery>((min, r) => Math.min(min, status(r)) as Delivery, 3);
}
