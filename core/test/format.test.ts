import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomBytes } from '../src/bytes.ts';
import { createVault, placeVault, readVault, unlockVault, type Json } from '../src/index.ts';
import { BLOBS, DEVICES, EXCHANGE, SNAPSHOTS } from '../src/paths.ts';
import { MemoryFolder, node, START, visible } from './support.ts';

const root = mkdtempSync(join(tmpdir(), 'vault-'));
const out = mkdtempSync(join(tmpdir(), 'out-'));
afterAll(() => [root, out].forEach((dir) => rmSync(dir, { recursive: true })));

const folder = new MemoryFolder();
const secrets = { password: crypto.randomUUID() as string, recoveryKey: '' };
let expected: unknown[][];

/** Сховище з усіма видами файлів: журнали, пакет, знімки, фото, конфлікт і вилучення. */
beforeAll(async () => {
  const { vault, keys, recoveryKey } = await createVault(secrets.password);
  secrets.recoveryKey = recoveryKey;
  await placeVault(folder, vault);
  const clock = { now: START };
  const [a, b] = [await node({ folder, keys, clock }), await node({ folder, keys, clock })];
  const c = await node({ keys, clock });
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
  // Значення, у яких легко помилитися: числа з експонентою, порядок ключів, лапки, емодзі.
  const values: { [field: string]: Json } = { x: Math.random(), list: [1, '«"\\'], map: { z: 1e-7, a: 1e21 }, yes: true, none: null, text: '🚀\n' };
  await a.db.write('item', first, values);
  await a.db.write('item', second, { x: 1 });
  for (const n of [a, b]) await n.direct.sync();
  await c.files.import([...folder.files].filter(([p]) => p.startsWith(SNAPSHOTS)).map(([name, bytes]) => ({ name, bytes })));
  await c.db.write('item', first, { x: 2 }, { by: crypto.randomUUID() });
  await c.db.addBlob(randomBytes(32));
  await a.db.write('item', first, { x: 3 });
  await a.db.remove('item', second);
  await b.db.write('item', second, { x: 4 });
  const packet = (await c.files.export())!;
  folder.files.set(packet.path, packet.bytes);
  for (const n of [a, b, a]) await n.direct.sync();
  expected = (await visible(a.db, ['item'])) as unknown[][];
  for (const [path, bytes] of folder.files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), bytes);
  }
});

test('новий пристрій читає сховище за паролем і ключем відновлення', async () => {
  for (const secret of [{ password: secrets.password }, { recoveryKey: secrets.recoveryKey }]) {
    const fresh = await node({ folder, keys: await unlockVault((await readVault(folder))!, secret) });
    const report = await fresh.direct.sync();
    expect([report.rejected, report.imported.flatMap((r) => r.problems)]).toEqual([[], []]);
    expect(await visible(fresh.db, ['item'])).toEqual(expected);
  }
});

const reader = join(import.meta.dirname, '../tools/read_vault.py');
const python = existsSync(reader) && spawnSync('python3', ['-c', 'from cryptography.hazmat.primitives.kdf.argon2 import Argon2id']).status === 0;

test.skipIf(!python).each(['password', 'recoveryKey'] as const)('Python без застосунку отримує той самий стан: %s', (kind) => {
  const run = spawnSync('python3', [reader, root, out], { input: `${secrets[kind]}\n`, encoding: 'utf8' });
  expect([run.status, run.stderr]).toEqual([0, '']);
  const state = JSON.parse(readFileSync(join(out, 'state.json'), 'utf8')) as any[];
  expect(
    state.map((e) => [e.entity, e.id, e.deleted, !!e.deletionConflict, Object.entries(e.fields).map(([f, v]) => [f, v, !!e.conflicts?.[f]])]),
  ).toEqual(expected.map(([entity, id, deleted, conflict, fields]) => [entity, id, deleted, conflict, (fields as unknown[][]).map((f) => f.slice(0, 3))]));
  expect(state.map((e) => [e.deletionConflict ?? false, !!e.conflicts]).sort()).toEqual([[false, true], [true, false]]);
  expect(readdirSync(join(out, 'photos'))).toHaveLength(1);
});

test('однакові назви каталогів у NFC і NFD', () => {
  // macOS і Android можуть повертати імена в різних формах; ці назви від форми не залежать.
  for (const dir of [DEVICES, EXCHANGE, SNAPSHOTS, BLOBS]) expect(dir.normalize('NFD')).toBe(dir.normalize('NFC'));
});
