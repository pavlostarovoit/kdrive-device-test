import { expect, test } from 'vitest';
import { differs, isNewSince, Replica } from '../src/index.ts';
import { testVault } from './support.ts';

const ID = crypto.randomUUID();
const open = async () => Replica.open(crypto.randomUUID(), (await testVault()).keys);

test('повернене значення не відрізняється від збереженого', async () => {
  const r = await open();
  await r.write('a', ID, { x: 1 });
  await r.write('a', ID, { x: 2 });
  expect(await differs(r, 'a', ID, 'x', 1)).toBe(true);
  await r.write('a', ID, { x: 1 });
  expect(await differs(r, 'a', ID, 'x', 1)).toBe(false);
  // Відлік від іншого файлу: тоді в ньому було 2.
  expect(await differs(r, 'a', ID, 'x', 2)).toBe(true);
});

test('знята позначка в новому полі не є зміною', async () => {
  const r = await open();
  await r.write('a', ID, { y: 1 });
  await r.write('a', ID, { on: true });
  expect(await differs(r, 'a', ID, 'on', 1)).toBe(true);
  await r.write('a', ID, { on: false });
  expect(await differs(r, 'a', ID, 'on', 1)).toBe(false);
});

test('видалення й відновлення, новий запис', async () => {
  const r = await open();
  await r.write('a', ID, { x: 1 });
  expect(await isNewSince(r, 'a', ID, 0)).toBe(true);
  expect(await isNewSince(r, 'a', ID, 1)).toBe(false);
  await r.remove('a', ID);
  expect(await differs(r, 'a', ID, '_deleted', 1)).toBe(true);
  await r.restore('a', ID);
  expect(await differs(r, 'a', ID, '_deleted', 1)).toBe(false);
});
