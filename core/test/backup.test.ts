import { expect, test } from 'vitest';
import { backupParts, CoreError, createSharedVault, createVault, decodeFile, deliverySummary, importBackup, packBackup, readBackup, Replica, unlockVault, writeBackup } from '../src/index.ts';
import { flip, node, PASSWORD, testVault, visible } from './support.ts';

/** Дані створюються під час запуску: зразків у репозиторії немає. */
const word = () => crypto.randomUUID();
const photo = () => crypto.getRandomValues(new Uint8Array(500));

test('файл бази відкриває новий пристрій: зміни, фото, видалення', async () => {
  const { vault } = await testVault();
  const a = await node();
  const [x, y] = [crypto.randomUUID(), crypto.randomUUID()];
  const image = photo();
  const { name } = await a.db.addBlob(image);
  await a.db.write('item', x, { num: word(), photo: name });
  await a.db.write('item', y, { num: word() });
  await a.db.remove('item', y);

  const backup = readBackup((await writeBackup(a.db, vault)).bytes);
  const keys = await unlockVault(backup.vault, { password: PASSWORD });
  const b = await Replica.open(`backup-${crypto.randomUUID()}`, keys);
  expect((await importBackup(b, backup)).every((r) => r.ok)).toBe(true);
  expect(await visible(b, ['item'])).toEqual(await visible(a.db, ['item']));
  expect(await b.getBlob(name)).toEqual(image);
});

test('обмін файлами в обидва боки зливає зміни й передає квитанції', async () => {
  const { vault } = await testVault();
  const [a, b] = [await node(), await node()];
  const id = crypto.randomUUID();
  const [note, drawing] = [word(), word()];
  await a.db.write('item', id, { num: word(), note: word() });
  await importBackup(b.db, readBackup((await writeBackup(a.db, vault)).bytes));
  await b.db.write('item', id, { drawing });
  await a.db.write('item', id, { note });

  const fromB = readBackup((await writeBackup(b.db, vault)).bytes);
  await importBackup(a.db, fromB);
  const again = await importBackup(a.db, fromB);
  expect(again.every((r) => r.ok && r.added === 0)).toBe(true);
  const view = (await a.db.get('item', id))!;
  expect([view.fields.note!.value, view.fields.drawing!.value]).toEqual([note, drawing]);
  expect((await deliverySummary(a.db)).changes).toEqual([1, 0, 0, 2]);

  // Файл третього пристрою містить і чужі зміни: достатньо одного файлу, щоб зібрати все.
  const c = await node();
  await importBackup(c.db, readBackup((await writeBackup(a.db, vault)).bytes));
  expect(await visible(c.db, ['item'])).toEqual(await visible(a.db, ['item']));
});

test('номер у файлі не випереджає його вміст', async () => {
  const { vault } = await testVault();
  const a = await node();
  await a.db.write('item', crypto.randomUUID(), { num: word(), note: word() });
  const first = await writeBackup(a.db, vault);
  expect(first.seq).toBe(2);
  expect((await writeBackup(a.db, vault)).hash).not.toBe(first.hash);
});

test('чужий, обрізаний або змінений файл не змінює базу', async () => {
  const { vault } = await testVault();
  const [a, b] = [await node(), await node()];
  await a.db.write('item', crypto.randomUUID(), { num: word() });
  const { bytes } = await writeBackup(a.db, vault);
  for (const n of [0, 3, 8, 40, bytes.length - 1]) expect(() => readBackup(bytes.slice(0, n))).toThrow();
  expect(await importBackup(b.db, readBackup(flip(bytes, -1)))).toMatchObject([{ ok: false, code: 'damaged' }]);
  expect(await b.db.list('item')).toEqual([]);
  const other = await createVault(PASSWORD, { kdf: 'pbkdf2-sha256' });
  await expect(importBackup(b.db, { ...readBackup(bytes), vault: other.vault })).rejects.toMatchObject({ code: 'wrong-vault' });
  await expect(writeBackup(a.db, other.vault)).rejects.toMatchObject({ code: 'wrong-vault' });
});

test('частину людини відкриває її пароль, а решту файлу він не розшифровує', async () => {
  const { vault } = await testVault();
  const a = await node();
  await a.db.write('item', crypto.randomUUID(), { num: word(), photo: (await a.db.addBlob(photo())).name });
  const own = word();
  const shared = await createSharedVault(own);
  const part = packBackup(shared.vault, []);
  const file = readBackup((await writeBackup(a.db, vault, async () => [part])).bytes);
  expect(backupParts(file)).toEqual([part]);

  await expect(unlockVault(file.vault, { password: own })).rejects.toMatchObject({ code: 'wrong-secret' });
  const keys = await unlockVault(readBackup(backupParts(file)[0]!).vault, { password: own });
  for (const f of file.files.filter((x) => !x.name.startsWith('guest-'))) await expect(decodeFile(keys, f.bytes)).rejects.toBeInstanceOf(CoreError);
  // Застосунок власника вкладених частин не чіпає.
  expect((await importBackup(a.db, file)).every((r) => r.ok)).toBe(true);
});
