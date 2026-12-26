import { expect, test } from 'vitest';
import { createVault, deliverySummary, importBackup, readBackup, Replica, unlockVault, writeBackup } from '../src/index.ts';
import { flip, node, PASSWORD, testVault, visible } from './support.ts';

const photo = (n: number) => Uint8Array.from({ length: 500 }, (_, i) => (i * n) % 251);

test('файл бази відкриває новий пристрій: зміни, фото, видалення', async () => {
  const { vault } = await testVault();
  const a = await node();
  const [x, y] = [crypto.randomUUID(), crypto.randomUUID()];
  const { name } = await a.db.addBlob(photo(3));
  await a.db.write('item', x, { num: 'A-1', photo: name });
  await a.db.write('item', y, { num: 'A-2' });
  await a.db.remove('item', y);

  const backup = readBackup((await writeBackup(a.db, vault)).bytes);
  const keys = await unlockVault(backup.vault, { password: PASSWORD });
  const b = await Replica.open(`backup-${crypto.randomUUID()}`, keys);
  expect((await importBackup(b, backup)).every((r) => r.ok)).toBe(true);
  expect(await visible(b, ['item'])).toEqual(await visible(a.db, ['item']));
  expect(await b.getBlob(name)).toEqual(photo(3));
});

test('обмін файлами в обидва боки зливає зміни й передає квитанції', async () => {
  const { vault } = await testVault();
  const [a, b] = [await node(), await node()];
  const id = crypto.randomUUID();
  await a.db.write('item', id, { num: 'A-1', note: 'а' });
  await importBackup(b.db, readBackup((await writeBackup(a.db, vault)).bytes));
  await b.db.write('item', id, { drawing: 'К-1' });
  await a.db.write('item', id, { note: 'нове' });

  const fromB = readBackup((await writeBackup(b.db, vault)).bytes);
  await importBackup(a.db, fromB);
  const again = await importBackup(a.db, fromB);
  expect(again.every((r) => r.ok && r.added === 0)).toBe(true);
  const view = (await a.db.get('item', id))!;
  expect([view.fields.note!.value, view.fields.drawing!.value]).toEqual(['нове', 'К-1']);
  expect((await deliverySummary(a.db)).changes).toEqual([1, 0, 0, 2]);

  // Файл третього пристрою містить і чужі зміни: достатньо одного файлу, щоб зібрати все.
  const c = await node();
  await importBackup(c.db, readBackup((await writeBackup(a.db, vault)).bytes));
  expect(await visible(c.db, ['item'])).toEqual(await visible(a.db, ['item']));
});

test('номер у файлі не випереджає його вміст', async () => {
  const { vault } = await testVault();
  const a = await node();
  await a.db.write('item', crypto.randomUUID(), { num: '1', note: '2' });
  const first = await writeBackup(a.db, vault);
  expect(first.seq).toBe(2);
  expect((await writeBackup(a.db, vault)).hash).not.toBe(first.hash);
});

test('чужий, обрізаний або змінений файл не змінює базу', async () => {
  const { vault } = await testVault();
  const [a, b] = [await node(), await node()];
  await a.db.write('item', crypto.randomUUID(), { num: '1' });
  const { bytes } = await writeBackup(a.db, vault);
  for (const n of [0, 3, 8, 40, bytes.length - 1]) expect(() => readBackup(bytes.slice(0, n))).toThrow();
  expect(await importBackup(b.db, readBackup(flip(bytes, -1)))).toMatchObject([{ ok: false, code: 'damaged' }]);
  expect(await b.db.list('item')).toEqual([]);
  const other = await createVault(PASSWORD, { kdf: 'pbkdf2-sha256' });
  await expect(importBackup(b.db, { ...readBackup(bytes), vault: other.vault })).rejects.toMatchObject({ code: 'wrong-vault' });
  await expect(writeBackup(a.db, other.vault)).rejects.toMatchObject({ code: 'wrong-vault' });
});
