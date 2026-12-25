/**
 * Створює зразок сховища формату 1: `npx vite-node tools/make-fixture.ts`.
 * Зразок зберігається в git. Перестворювати його не слід: він доводить, що нові версії
 * програми читають старі файли.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { utf8 } from '../src/bytes.ts';
import { createVault } from '../src/index.ts';
import { serializeVault } from '../src/vault.ts';
import { node, MemoryFolder, visible } from '../test/support.ts';

const root = 'test/fixtures/format-1';
if (existsSync(root)) throw new Error(`${root} already exists`);
const password = 'Їжак, зразок формату 1';
const { vault, keys, recoveryKey } = await createVault(password);
const folder = new MemoryFolder();
const clock = { now: Date.UTC(2026, 11, 25, 9) };
const [laptop, android, phone] = await Promise.all([node({ folder, keys, clock }), node({ folder, keys, clock }), node({ keys, clock })]);
const [first, second] = ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'];
await laptop.db.write('product', first, { code: 'Зразок-1', mass: 1.5, tags: ['а', 'б'], size: { z: 1e-7, a: 1e21 }, ok: true, none: null });
await laptop.db.write('product', second, { code: 'Зразок-2' });
await laptop.direct.sync();
await android.direct.sync();
await phone.files.import([...folder.files].filter(([p]) => p.startsWith('знімки/')).map(([name, bytes]) => ({ name, bytes })));
await phone.db.write('product', first, { mass: 1.6 }, { by: 'bbbbbbbb-0000-4000-8000-000000000001' });
const { hash } = await phone.db.addBlob(utf8('умовне фото'));
await phone.db.write('attachment', 'cccccccc-0000-4000-8000-000000000001', { sha256: hash });
await laptop.db.write('product', first, { mass: 1.7, note: 'лапки "«»" 🚀' });
await laptop.db.remove('product', second);
await android.db.write('product', second, { code: 'Зразок-2а' });
const packet = (await phone.files.export())!;
folder.files.set(packet.path, packet.bytes);
for (const n of [laptop, android, laptop]) await n.direct.sync();
folder.files.set('vault.json', serializeVault(vault));
for (const [path, bytes] of folder.files) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), bytes);
}
writeFileSync(`${root}.json`, `${JSON.stringify({ password, recoveryKey, visible: await visible(laptop.db, ['attachment', 'product']) }, null, 2)}\n`);
