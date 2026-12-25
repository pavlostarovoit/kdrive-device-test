import { sha256, toHex, type Bytes } from './bytes.ts';
import { chainNext, chainStart, parseChange, type Change, type Segment } from './change.ts';
import { transact, type LogRow, type WriteTx } from './db.ts';
import { CoreError, type ErrorCode } from './errors.ts';
import { hlcTime } from './hlc.ts';
import { decodeFile, type Packet } from './packet.ts';
import { addRange, contains, last, union, type Ranges } from './ranges.ts';
import type { Replica } from './replica.ts';
import { blobName } from './vault.ts';

export type Problem =
  /** Дві різні історії з одним id: пристрій скопійовано або відновлено зі старої копії. */
  | { code: 'fork'; device: string; seq: number }
  /** У папці є наші зміни, яких немає в локальній базі: її відкочено назад. */
  | { code: 'own-history-lost'; device: string; seq: number }
  /** Під одним номером надійшли два різні пакети, або пакет не продовжує попередній. */
  | { code: 'packet-chain'; device: string; number: number }
  /** Годинник автора випереджає наш більш ніж на 10 хвилин. */
  | { code: 'clock-ahead'; device: string; ms: number };

export type ImportResult =
  | { name: string; ok: false; code: ErrorCode }
  | {
      name: string;
      ok: true;
      type: Packet['type'] | 'blob';
      device?: string;
      number?: number;
      /** Нові зміни. */
      added: number;
      /** Зміни, які вже були. */
      duplicates: number;
      blobs: number;
      problems: Problem[];
    };

const CLOCK_TOLERANCE = 10 * 60_000;

interface Checked {
  segment: Segment;
  hashes: string[];
}

/** Перераховує ланцюжок сегмента. Розбіжність означає пошкоджений вміст. */
function check(segment: Segment): Checked {
  let hash = segment.prev;
  const hashes = segment.lines.map((line) => (hash = chainNext(hash, line)));
  if (hash !== segment.head) throw new CoreError('invalid', 'change chain is broken');
  return { segment, hashes };
}

/**
 * Імпортує будь-який файл сховища. Файл або приймається цілком однією транзакцією,
 * або відхиляється без змін у базі й без квитанції.
 */
export async function importFile(replica: Replica, name: string, bytes: Bytes): Promise<ImportResult> {
  try {
    const decoded = await decodeFile(replica.keys, bytes);
    if (decoded.type === 'blob') {
      const blobs = await prepareBlobs(replica, [{ bytes: decoded.bytes }]);
      const count = await transact(replica.db, (tx) => storeBlobs(replica, tx, blobs, true));
      return { name, ok: true, type: 'blob', added: 0, duplicates: 0, blobs: count, problems: [] };
    }
    const { packet } = decoded;
    const checked = packet.segments.map(check);
    const blobs = await prepareBlobs(replica, packet.blobs);
    const fileHash = toHex(sha256(bytes));
    return await transact(replica.db, async (tx) => {
      const problems: Problem[] = [];
      let [added, duplicates] = [0, 0];
      let clock = '';
      for (const item of checked) {
        const result = await importSegment(replica, tx, item, problems);
        added += result.added;
        duplicates += item.segment.lines.length - result.added;
        if (result.clock > clock) clock = result.clock;
      }
      const ahead = clock ? hlcTime(clock) - replica.now() : 0;
      if (ahead > CLOCK_TOLERANCE) problems.push({ code: 'clock-ahead', device: packet.device, ms: ahead });
      const stored = await storeBlobs(replica, tx, blobs, false);
      const freshPacket = packet.device !== replica.device && (await recordPeer(replica, tx, packet, fileHash, problems));
      const self = (await tx.objectStore('self').get('self'))!;
      if (clock > self.clock) self.clock = clock;
      if (added || freshPacket) self.revision += 1;
      await tx.objectStore('self').put(self, 'self');
      return {
        name, ok: true as const, type: packet.type, device: packet.device, number: packet.number,
        added, duplicates, blobs: stored, problems,
      };
    });
  } catch (error) {
    if (error instanceof CoreError) return { name, ok: false, code: error.code };
    throw error;
  }
}

async function importSegment(
  replica: Replica,
  tx: WriteTx,
  { segment, hashes }: Checked,
  problems: Problem[],
): Promise<{ added: number; clock: string }> {
  const { device, from, lines } = segment;
  const to = from + lines.length - 1;
  const log = tx.objectStore('log');
  const own = device === replica.device;
  const self = (await tx.objectStore('self').get('self'))!;
  const peer = own ? null : await replica.peer(tx, device);
  const known: Ranges = own ? (self.seq ? [[1, self.seq]] : []) : peer!.ranges;
  const nothing = { added: 0, clock: '' };

  // Збіг хешу в одній точці доводить збіг усієї попередньої історії в неперервному проміжку,
  // тому досить порівняти кінець кожного спільного проміжку та стики з відомими сусідами.
  const hashAt = async (seq: number) => (await log.get([device, seq]))!.hash;
  const fork = (seq: number) => {
    problems.push({ code: 'fork', device, seq });
    return nothing;
  };
  if (from === 1 && segment.prev !== chainStart(replica.keys.vaultId, device)) return fork(1);
  if (from > 1 && contains(known, from - 1) && (await hashAt(from - 1)) !== segment.prev) return fork(from - 1);
  for (const [a, b] of known) {
    const seq = Math.min(b, to);
    if (seq >= Math.max(a, from) && (await hashAt(seq)) !== hashes[seq - from]) return fork(seq);
  }
  if (!contains(known, to) && contains(known, to + 1)) {
    const next = (await log.get([device, to + 1]))!;
    if (next.prev !== segment.head) return fork(to + 1);
  }
  if (own) {
    if (to > self.seq) problems.push({ code: 'own-history-lost', device, seq: to });
    return nothing;
  }

  const items: Parameters<Replica['store']>[1] = [];
  let clock = '';
  for (let i = 0; i < lines.length; i++) {
    const seq = from + i;
    if (contains(known, seq)) continue;
    const change: Change = parseChange(lines[i]!);
    if (change.device !== device || change.seq !== seq) throw new CoreError('invalid', 'change does not match its segment');
    items.push({ change, line: lines[i]!, prev: hashes[i - 1] ?? segment.prev, hash: hashes[i]! });
    if (change.hlc > clock) clock = change.hlc;
  }
  await replica.store(tx, items);
  const added = items.length;
  if (added) await tx.objectStore('peers').put({ ...peer!, ranges: addRange(known, from, to) });
  return { added, clock };
}

/** Записує факт отримання пакета та квитанції, які він містить. */
async function recordPeer(replica: Replica, tx: WriteTx, packet: Packet, hash: string, problems: Problem[]): Promise<boolean> {
  const peer = await replica.peer(tx, packet.device);
  let fresh = false;
  peer.voids = union(peer.voids, packet.voids);
  if (packet.type === 'snapshot') {
    peer.snapshotAt = Math.max(peer.snapshotAt, packet.createdAt);
  } else {
    const inbox = tx.objectStore('inbox');
    const { device, number, prev } = packet;
    const [same, before, after] = await Promise.all([inbox.get([device, number]), inbox.get([device, number - 1]), inbox.get([device, number + 1])]);
    if ((same && same.hash !== hash) || (before && before.hash !== prev) || (after && after.prev !== hash)) {
      problems.push({ code: 'packet-chain', device, number });
    }
    if (!same) {
      await inbox.put({ device, number, hash, prev });
      peer.packets = addRange(peer.packets, number, number);
      peer.lastPacketAt = Math.max(peer.lastPacketAt, packet.createdAt);
      fresh = true;
    }
  }
  const ack = packet.receipts.changes[replica.device];
  if (ack) {
    const seq = last(ack.ranges);
    const row: LogRow | undefined = await tx.objectStore('log').get([replica.device, seq]);
    // Квитанція зараховується лише за збігу хешу: інакше підтверджено чужу історію.
    if (row?.hash === ack.head) peer.ackRanges = union(peer.ackRanges, ack.ranges);
    else problems.push({ code: row ? 'fork' : 'own-history-lost', device: replica.device, seq });
    peer.ackAt = Math.max(peer.ackAt, packet.createdAt);
  }
  if (packet.receipts.blobs.length) {
    const own = new Set(peer.ackBlobs);
    for (const name of packet.receipts.blobs) own.add(name);
    peer.ackBlobs = [...own];
  }
  await tx.objectStore('peers').put(peer);
  return fresh;
}

interface PreparedBlob {
  name: string;
  hash: string;
  bytes: Bytes;
}

async function prepareBlobs(replica: Replica, blobs: { name?: string; bytes: Bytes }[]): Promise<PreparedBlob[]> {
  return Promise.all(
    blobs.map(async ({ name, bytes }) => {
      const digest = sha256(bytes);
      const actual = await blobName(replica.keys, digest);
      if (name !== undefined && name !== actual) throw new CoreError('invalid', 'attachment does not match its name');
      return { name: actual, hash: toHex(digest), bytes };
    }),
  );
}

async function storeBlobs(replica: Replica, tx: WriteTx, blobs: PreparedBlob[], inFolder: boolean): Promise<number> {
  let stored = 0;
  for (const { name, hash, bytes } of blobs) {
    const row = { name, hash, size: bytes.length, own: false, addedAt: replica.now(), inFolder };
    if (await replica.storeBlob(tx, row, bytes)) stored += 1;
  }
  return stored;
}
