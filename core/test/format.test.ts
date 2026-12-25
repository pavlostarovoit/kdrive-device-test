import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { readVault, unlockVault, type Bytes } from '../src/index.ts';
import { BLOBS, DEVICES, EXCHANGE, SNAPSHOTS } from '../src/paths.ts';
import { MemoryFolder, node, visible } from './support.ts';

const root = join(import.meta.dirname, 'fixtures/format-1');
const expected = JSON.parse(readFileSync(`${root}.json`, 'utf8')) as { password: string; recoveryKey: string; visible: unknown[][] };
const out = mkdtempSync(join(tmpdir(), 'vault-'));
afterAll(() => rmSync(out, { recursive: true }));

test('файли формату 1, створені раніше, читаються', async () => {
  const folder = new MemoryFolder();
  for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const path = join(root, name);
    if (statSync(path).isFile()) folder.files.set(relative(root, path), new Uint8Array(readFileSync(path)) as Bytes);
  }
  const vault = (await readVault(folder))!;
  await unlockVault(vault, { recoveryKey: expected.recoveryKey });
  const fresh = await node({ folder, keys: await unlockVault(vault, { password: expected.password }) });
  const report = await fresh.direct.sync();
  expect([report.rejected, report.imported.flatMap((r) => (r.problems))]).toEqual([[], []]);
  expect(await visible(fresh.db, ['attachment', 'product'])).toEqual(expected.visible);
});

const python = spawnSync('python3', ['-c', 'from cryptography.hazmat.primitives.kdf.argon2 import Argon2id']).status === 0;

test.skipIf(!python).each(['password', 'recoveryKey'] as const)('Python без застосунку отримує той самий стан: %s', (kind) => {
  const run = spawnSync('python3', [join(import.meta.dirname, '../tools/read_vault.py'), root, out], { input: `${expected[kind]}\n`, encoding: 'utf8' });
  expect([run.status, run.stderr]).toEqual([0, '']);
  const state = JSON.parse(readFileSync(join(out, 'state.json'), 'utf8')) as any[];
  expect(
    state.map((e) => [e.entity, e.id, e.deleted, !!e.deletionConflict, Object.entries(e.fields).map(([f, v]) => [f, v, !!e.conflicts?.[f]])]),
  ).toEqual(expected.visible.map(([entity, id, deleted, conflict, fields]) => [entity, id, deleted, conflict, (fields as unknown[][]).map((f) => f.slice(0, 3))]));
  expect(readdirSync(join(out, 'photos'))).toHaveLength(1);
});

test('однакові назви каталогів у NFC і NFD', () => {
  // macOS і Android можуть повертати імена в різних формах; ці назви від форми не залежать.
  for (const dir of [DEVICES, EXCHANGE, SNAPSHOTS, BLOBS]) expect(dir.normalize('NFD')).toBe(dir.normalize('NFC'));
});
