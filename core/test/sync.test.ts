import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { utf8 } from '../src/bytes.ts';
import { deliverySummary, entityDelivery, peerStatus, type Bytes } from '../src/index.ts';
import { snapshotPath } from '../src/paths.ts';
import { Cloud, flip, MemoryFolder, node, only, sharedNodes, START, visible, type Node } from './support.ts';

const ID = '22222222-2222-4222-8222-222222222222';
const changes = async (n: Node) => (await deliverySummary(n.db)).changes;
const snapshotOf = (n: Node) => ({ name: 'знімок', bytes: n.folder.files.get(snapshotPath(n.db.device))! });
/** Користувач зберіг експортований файл у папку обміну. */
const save = (folder: MemoryFolder, file: { path: string; bytes: Bytes }) => void folder.files.set(file.path, file.bytes);

async function phoneAndAndroid() {
  const clock = { now: START };
  return { phone: await node({ clock }), android: await node({ clock }), clock };
}

describe('перевірки для приймання (§3.3)', () => {
  test('1: скасоване меню — стан 0, пропуску в нумерації немає', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1 });
    await phone.files.cancelled((await phone.files.export())!.number);
    expect(await changes(phone)).toEqual([1, 0, 0, 0]);
    const second = (await phone.files.export())!;
    await phone.files.sent(second.number);
    expect(await changes(phone)).toEqual([0, 1, 0, 0]);
    save(android.folder, second);
    await android.direct.sync();
    expect(only(await peerStatus(android.db))).toMatchObject({ missingPackets: [], missingChanges: [], lastPacket: 2 });
  });

  test('2: файл збережено не туди — самоперевірка не проходить, наступний пакет несе все', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1 });
    const photo = await phone.db.addBlob(utf8('фото 1'));
    const lost = (await phone.files.export())!;
    await phone.files.sent(lost.number);
    expect(await phone.files.verify(utf8('інший файл'))).toBeNull();
    expect((await deliverySummary(phone.db)).blobs).toEqual([0, 1, 0, 0]);

    await phone.db.write('protocol', ID, { b: 2 });
    const next = (await phone.files.export())!;
    await phone.files.sent(next.number);
    save(android.folder, next);
    expect(await phone.files.verify(next.bytes)).toBe(next.number);
    expect(await changes(phone)).toEqual([0, 0, 2, 0]);
    expect(await entityDelivery(phone.db, 'protocol', ID)).toBe(2);

    await android.direct.sync();
    expect(await android.db.getBlob(photo.name)).toEqual(utf8('фото 1'));
    expect(android.folder.files.has(`blobs/${photo.name}.bin`)).toBe(true);
    await phone.files.import([snapshotOf(android)]);
    expect(await deliverySummary(phone.db)).toMatchObject({ changes: [0, 0, 0, 2], blobs: [0, 0, 0, 1], safeToReset: true });
    expect(await entityDelivery(phone.db, 'protocol', ID)).toBe(3);
    expect(await phone.files.export()).toBeNull();
  });

  test('3: повторні експорти дублікатів не створюють', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1 });
    const [first, second] = [(await phone.files.export())!, (await phone.files.export())!];
    save(android.folder, first);
    save(android.folder, second);
    android.folder.files.set(second.path.replace('.chg', ' (1).chg'), second.bytes);
    const report = await android.direct.sync();
    expect(report.imported.map((r) => [r.added, r.duplicates])).toEqual([[1, 0], [0, 1], [0, 1]]);
    expect(report.imported.flatMap((r) => r.problems)).toEqual([]);
    expect(await android.db.history('protocol', ID)).toHaveLength(1);
  });

  test('4: пошкоджений або обрізаний файл відхилено без квитанції; після виправлення він приймається', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1 });
    const file = (await phone.files.export())!;
    for (const bytes of [file.bytes.slice(0, -5), flip(file.bytes, 100), new Uint8Array(0)]) {
      save(android.folder, { ...file, bytes });
      const report = await android.direct.sync();
      expect(only(report.rejected)).toMatchObject({ code: 'damaged', covered: false });
      expect(await android.db.get('protocol', ID)).toBeNull();
      await phone.files.import([snapshotOf(android)]);
      expect(await changes(phone)).toEqual([1, 0, 0, 0]);
    }
    save(android.folder, file);
    android.folder.files.set(file.path.replace('.chg', ' (1).chg'), file.bytes.slice(0, 50));
    const report = await android.direct.sync();
    expect(only(report.imported).added).toBe(1);
    expect(only(report.rejected).covered).toBe(true); // обрізаний двійник не є втратою
  });

  test('5: пакет №1 загублено, №2 надійшов — видно пропуск і те, що зміни отримано', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1 });
    await phone.files.sent((await phone.files.export())!.number);
    await phone.db.write('protocol', ID, { a: 2 });
    save(android.folder, (await phone.files.export())!);
    await android.direct.sync();
    expect(only(await peerStatus(android.db))).toMatchObject({ missingPackets: [[1, 1]], missingChanges: [] });
  });

  test('6: ноутбук вимкнено — квитанцію дає Android, а ноутбук потім отримує все', async () => {
    const { phone, android, clock } = await phoneAndAndroid();
    const laptop = await node({ clock, folder: android.folder });
    await phone.db.write('protocol', ID, { a: 1 });
    save(android.folder, (await phone.files.export())!);
    await android.direct.sync();
    await phone.files.import([snapshotOf(android)]);
    expect(await changes(phone)).toEqual([0, 0, 0, 1]);
    clock.now += 7 * 86_400_000;
    await laptop.direct.sync();
    expect((await laptop.db.get('protocol', ID))!.fields.a!.value).toBe(1);
  });

  test('7: без мережі зміни чекають локально й записуються, коли папка доступна', async () => {
    const [android, laptop] = (await sharedNodes(2)) as [Node, Node];
    android.folder.offline = true;
    await android.db.write('protocol', ID, { a: 1, b: 2 });
    const report = await android.direct.sync();
    expect(report.writeError).toBeDefined();
    expect(await deliverySummary(android.db)).toMatchObject({ changes: [2, 0, 0, 0], safeToReset: false });
    expect((await deliverySummary(android.db)).oldest[0]).toBeGreaterThan(START);
    android.folder.offline = false;
    expect((await android.direct.sync()).writeError).toBeUndefined();
    expect(await changes(android)).toEqual([0, 0, 2, 0]);
    await laptop.direct.sync();
    await android.direct.sync();
    expect(await changes(android)).toEqual([0, 0, 0, 2]);
  });
});

describe('стійкість і відновлення', () => {
  test('перерваний запис виявлено, повтор виправляє файл', async () => {
    const [a, b] = (await sharedNodes(2)) as [Node, Node];
    await a.db.write('protocol', ID, { a: 1 });
    a.folder.truncateWrites = 1;
    expect((await a.direct.sync()).writeError).toMatchObject({ code: 'write-mismatch' });
    expect(await changes(a)).toEqual([1, 0, 0, 0]);
    expect(only((await b.direct.sync()).rejected).code).toBe('damaged');
    await a.direct.sync();
    expect((await b.direct.sync()).rejected).toEqual([]);
    expect((await b.db.get('protocol', ID))!.fields.a!.value).toBe(1);
  });

  test('новий пристрій відновлює все з папки, навіть без журналів або без знімків', async () => {
    const [a, b] = (await sharedNodes(2)) as [Node, Node];
    await a.db.write('protocol', ID, { a: 1 });
    const { name } = await a.db.addBlob(utf8('фото'));
    await a.direct.sync();
    await b.direct.sync();
    await b.db.write('protocol', ID, { a: 2 });
    await b.db.remove('protocol', ID);
    await b.direct.sync();
    await a.direct.sync();
    const expected = await visible(a.db, ['protocol']);
    for (const kept of [/./, /^(devices|blobs)/, /^(знімки|blobs)/]) {
      const folder = new MemoryFolder();
      for (const [path, bytes] of a.folder.files) if (kept.test(path)) folder.files.set(path, bytes);
      const fresh = await node({ folder });
      const report = await fresh.direct.sync();
      expect([report.rejected, report.imported.flatMap((r) => r.problems)]).toEqual([[], []]);
      expect(await visible(fresh.db, ['protocol'])).toEqual(expected);
      expect(await fresh.db.history('protocol', ID)).toHaveLength(3);
      expect(await fresh.db.getBlob(name)).toEqual(utf8('фото'));
    }
  });

  test('втрачені й пошкоджені файли журналу та фото передаються повторно', async () => {
    const [a, b] = (await sharedNodes(2)) as [Node, Node];
    for (let i = 1; i <= 3; i++) {
      await a.db.write('protocol', ID, { a: i });
      await a.direct.sync();
    }
    const { name } = await a.db.addBlob(utf8('фото'));
    await a.direct.sync();
    const [first, second] = [...a.folder.files.keys()].filter((p) => p.startsWith('devices/'));
    a.folder.files.delete(first!);
    a.folder.files.set(second!, a.folder.files.get(second!)!.slice(0, 40));
    a.folder.files.delete(`blobs/${name}.bin`);
    a.folder.files.delete(snapshotPath(a.db.device));
    await b.direct.sync();
    expect(only(await peerStatus(b.db))).toMatchObject({ missingChanges: [[1, 2]] });
    expect((await b.db.get('protocol', ID))!.fields.a!.value).toBe(3);

    expect(await a.direct.requeueMissing()).toBe(3);
    expect((await a.direct.sync()).writeError).toBeUndefined();
    const report = await b.direct.sync();
    expect(report.rejected.map((r) => r.covered)).toEqual([true]);
    expect(only(await peerStatus(b.db))).toMatchObject({ missingChanges: [], missingPackets: [] });
    expect(await b.db.history('protocol', ID)).toHaveLength(3);
    expect(await b.db.getBlob(name)).toEqual(utf8('фото'));
    expect(await a.direct.requeueMissing()).toBe(0);
  });

  test('два пристрої з одним id виявляються, чужі дані при цьому приймаються', async () => {
    const { phone, android, clock } = await phoneAndAndroid();
    const other = await node({ clock });
    await phone.db.write('protocol', ID, { a: 1 });
    const original = (await phone.files.export())!;
    // Копія бази з тим самим id: замінюємо id пристрою в іншій базі.
    const clone = await node({ clock });
    const self = (await clone.db.db.get('self', 'self'))!;
    await clone.db.db.put('self', { ...self, device: phone.db.device, head: (await phone.db.db.get('log', [phone.db.device, 1]))!.prev }, 'self');
    const { Replica, FileExchange } = await import('../src/index.ts');
    const reopened = (await Replica.open(clone.db.db.name, undefined, { now: () => (clock.now += 1000) }))!;
    await reopened.write('protocol', ID, { a: 'інша історія' });
    await new FileExchange(reopened).import([{ name: 'x', bytes: (await other.db.write('product', ID, { ok: 1 }), (await other.files.export())!.bytes) }]);
    const forked = (await new FileExchange(reopened).export())!;

    await android.files.import([{ name: '1', bytes: original.bytes }]);
    const [result] = await android.files.import([{ name: '2', bytes: forked.bytes }]);
    expect(result).toMatchObject({ ok: true, added: 0, problems: [{ code: 'fork', seq: 1 }, { code: 'packet-chain' }] });
    expect((await android.db.get('protocol', ID))!.fields.a!.value).toBe(1);

    const receiver = await node({ clock });
    await receiver.files.import([{ name: '2', bytes: forked.bytes }]);
    await receiver.direct.sync();
    const [ack] = await phone.files.import([snapshotOf(receiver)]);
    expect(ack).toMatchObject({ problems: [{ code: 'fork' }, { code: 'fork' }] });
    expect((await changes(phone))[3]).toBe(0); // квитанція на чужу історію не зараховується
  });

  test('відкочену назад локальну базу виявлено', async () => {
    const { phone, android } = await phoneAndAndroid();
    await phone.db.write('protocol', ID, { a: 1, b: 2 });
    await android.files.import([{ name: '1', bytes: (await phone.files.export())!.bytes }]);
    await android.direct.sync();
    const first = (await phone.db.db.get('log', [phone.db.device, 1]))!;
    const self = (await phone.db.db.get('self', 'self'))!;
    await phone.db.db.put('self', { ...self, seq: 1, head: first.hash }, 'self');
    await phone.db.db.delete('log', [phone.db.device, 2]);
    const [result] = await phone.files.import([snapshotOf(android)]);
    expect(result).toMatchObject({ problems: expect.arrayContaining([{ code: 'own-history-lost', device: phone.db.device, seq: 2 }]) });
  });

  test('годинник, що випереджає, позначено; порядок змін зберігається', async () => {
    const fast = await node({ clock: { now: START + 3 * 3_600_000 } });
    const normal = await node();
    await fast.db.write('protocol', ID, { a: 1 });
    const [result] = await normal.files.import([{ name: '1', bytes: (await fast.files.export())!.bytes }]);
    expect(result).toMatchObject({ problems: [{ code: 'clock-ahead' }] });
    const [change] = await normal.db.write('protocol', ID, { a: 2 });
    expect(change!.at).toBeLessThan(START + 3_600_000);
    expect((await normal.db.get('protocol', ID))!.fields.a).toMatchObject({ value: 2, conflict: false });
  });

  test('без змін повторна синхронізація нічого не записує', async () => {
    const nodes = await sharedNodes(3);
    await nodes[0]!.db.write('protocol', ID, { a: 1 });
    for (let round = 0; round < 3; round++) for (const n of nodes) await n.direct.sync();
    for (const n of nodes) expect((await n.direct.sync()).written).toEqual([]);
    nodes[0]!.clock.now += 13 * 3_600_000;
    expect((await nodes[0]!.direct.sync()).written).toEqual([snapshotPath(nodes[0]!.db.device)]);
  });

  test('паралельні записи й експорт не гублять номерів', async () => {
    const { phone, android } = await phoneAndAndroid();
    const ids = Array.from({ length: 30 }, () => crypto.randomUUID());
    const packets = await Promise.all(ids.flatMap((id, i) => [phone.db.write('product', id, { n: i }), i % 6 ? null : phone.files.export()]));
    const files = [...packets.filter((p) => p && 'bytes' in p), await phone.files.export()] as { number: number; bytes: Bytes }[];
    expect(new Set(files.map((f) => f.number)).size).toBe(files.length);
    await android.files.import(files.map((f) => ({ name: String(f.number), bytes: f.bytes })));
    expect(await android.db.list('product')).toHaveLength(30);
    expect(only(await peerStatus(android.db)).missingChanges).toEqual([]);
  });

  test('після перезапуску база відкривається без пароля', async () => {
    const { phone } = await phoneAndAndroid();
    const { Replica } = await import('../src/index.ts');
    await phone.db.write('protocol', ID, { a: 1 });
    phone.db.close();
    const again = (await Replica.open(phone.db.db.name))!;
    expect(again.device).toBe(phone.db.device);
    expect((await again.get('protocol', ID))!.fields.a!.value).toBe(1);
    expect(await Replica.open('ніколи-не-створена')).toBeNull();
  });
});

test('випадкові сценарії: після відновлення зв’язку всі пристрої мають однаковий стан', async () => {
  const ids = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`);
  const op = fc.oneof(
    { weight: 6, arbitrary: fc.record({ op: fc.constant('write' as const), n: fc.nat(3), id: fc.nat(1), field: fc.constantFrom('x', 'y'), value: fc.nat(3) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constantFrom('remove' as const, 'restore' as const), n: fc.nat(3), id: fc.nat(1) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('blob' as const), n: fc.nat(3), value: fc.nat(3) }) },
    { weight: 4, arbitrary: fc.record({ op: fc.constant('sync' as const), n: fc.nat(1), fault: fc.constantFrom('', '', 'offline', 'truncate') }) },
    { weight: 4, arbitrary: fc.record({ op: fc.constant('cloud' as const), n: fc.nat(1) }) },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('export' as const), n: fc.integer({ min: 2, max: 3 }), outcome: fc.constantFrom('saved', 'lost', 'cancelled', 'damaged') }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('import' as const), n: fc.integer({ min: 2, max: 3 }) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('skew' as const), n: fc.nat(3), ms: fc.integer({ min: -9e6, max: 9e6 }) }) },
  );
  await fc.assert(
    fc.asyncProperty(fc.array(op, { minLength: 5, maxLength: 40 }), async (ops) => {
      const cloud = new Cloud();
      // 0 і 1 — прямий доступ зі своїми копіями папки; 2 і 3 — обмін файлами.
      const nodes = await Promise.all([node(), node(), node(), node()]);
      const upload = (path: string, bytes: Bytes) => cloud.files.set(path, bytes);
      const snapshots = () => [...cloud.files].filter(([p]) => p.startsWith('знімки/')).map(([name, bytes]) => ({ name, bytes }));
      let written = 0;
      for (const o of ops) {
        const me = nodes[o.n]!;
        const id = 'id' in o ? ids[o.id]! : '';
        if (o.op === 'write') {
          const view = await me.db.get('item', id);
          if (view?.deleted) continue;
          const basedOn = view?.fields[o.field] ? { [o.field]: view.fields[o.field]!.version } : {};
          written += (await me.db.write('item', id, { [o.field]: o.value }, { basedOn })).length;
        } else if (o.op === 'skew') {
          me.clock.now += o.ms;
        } else if (o.op === 'remove' || o.op === 'restore') {
          await (o.op === 'remove' ? me.db.remove('item', id) : me.db.restore('item', id));
          written += 1;
        } else if (o.op === 'blob') {
          await me.db.addBlob(utf8(`фото ${o.value}`));
        } else if (o.op === 'sync') {
          me.folder.offline = o.fault === 'offline';
          me.folder.truncateWrites = o.fault === 'truncate' ? 1 : 0;
          await me.direct.sync();
          me.folder.offline = false;
          me.folder.truncateWrites = 0;
        } else if (o.op === 'cloud') {
          cloud.sync(me.folder);
        } else if (o.op === 'export') {
          const file = await me.files.export();
          if (!file) continue;
          if (o.outcome === 'cancelled') await me.files.cancelled(file.number);
          else await me.files.sent(file.number);
          if (o.outcome === 'saved') upload(file.path, file.bytes);
          if (o.outcome === 'damaged') upload(file.path, file.bytes.slice(0, -1));
        } else {
          await me.files.import(snapshots());
        }
      }
      for (let round = 0; round < 3; round++) {
        for (const phone of nodes.slice(2)) {
          const file = await phone.files.export();
          if (file) upload(file.path, file.bytes);
        }
        for (const n of [0, 1, 0, 1]) {
          cloud.sync(nodes[n]!.folder);
          expect((await nodes[n]!.direct.sync()).writeError).toBeUndefined();
          cloud.sync(nodes[n]!.folder);
        }
        for (const phone of nodes.slice(2)) await phone.files.import(snapshots());
      }
      const states = await Promise.all(nodes.map((n) => visible(n.db, ['item'])));
      for (const state of states) expect(state).toEqual(states[0]);
      for (const n of nodes) {
        expect(await n.db.db.count('log')).toBe(written);
        expect((await deliverySummary(n.db)).safeToReset).toBe(true);
        const peers = await peerStatus(n.db);
        expect(peers.flatMap((p) => p.missingChanges)).toEqual([]);
      }
      const photos = await Promise.all(nodes.slice(0, 2).map((n) => n.db.db.getAllKeys('blobs')));
      expect(photos[0]).toEqual(photos[1]);
      for (const n of nodes) n.db.close();
    }),
    { numRuns: Number(process.env.SCENARIOS ?? 150) },
  );
}, 300_000);
