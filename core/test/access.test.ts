import { describe, expect, test } from 'vitest';
import {
  type Sealed, changeMemberPassword, createArea, createMember, isSealed, openArea, openBytes, openValue, revokeArea, sealBytes, sealName, sealValue, shareArea, unlockMember,
} from '../src/access.ts';
import { toHex, utf8 } from '../src/bytes.ts';
import { readBackup, writeBackup, importBackup, Replica } from '../src/index.ts';
import { testVault } from './support.ts';

const code = (c: string) => expect.objectContaining({ code: c });
const V = crypto.randomUUID();
const pw = () => crypto.randomUUID();
const KDF = 'pbkdf2-sha256' as const;
const at = (field: string) => ({ entity: 'lot', id: crypto.randomUUID(), field });
const setup = async () => {
  const [p1, p2] = [pw(), pw()];
  let a = await createMember(V, crypto.randomUUID(), p1, KDF);
  const b = await createMember(V, crypto.randomUUID(), p2, KDF);
  for (const area of ['lot', 'proto']) a = await createArea(V, a, area);
  return { a, b, p1, p2, ka: await unlockMember(V, a, p1), kb: await unlockMember(V, b, p2) };
};

describe('доступи', () => {
  test('людина з доступом читає, без доступу ні', async () => {
    const { a, b, ka, kb } = await setup();
    const key = await openArea(V, a, ka, 'lot');
    const p = at('name');
    const secret = crypto.randomUUID();
    const sealed = await sealValue(key, p, { x: secret });
    const place = { ...p, field: await sealName(key, p) };
    expect(isSealed(sealed)).toBe(true);
    await expect(openArea(V, b, kb, 'lot')).rejects.toEqual(code('no-access'));
    await expect(shareArea(V, b, kb, b, 'lot')).rejects.toEqual(code('no-access'));
    const shared = await shareArea(V, a, ka, b, 'lot');
    expect(await openValue(await openArea(V, shared, kb, 'lot'), place, sealed)).toEqual({ field: 'name', value: { x: secret } });
    await expect(openArea(V, shared, kb, 'proto')).rejects.toEqual(code('no-access'));
    await expect(openArea(V, revokeArea(shared, 'lot'), kb, 'lot')).rejects.toEqual(code('no-access'));
  });

  test('наданий ключ не працює для іншої людини, частини чи сховища', async () => {
    const { a, b, ka, kb } = await setup();
    const shared = await shareArea(V, a, ka, b, 'lot');
    await expect(openArea(V, { ...b, grants: a.grants }, kb, 'lot')).rejects.toEqual(code('damaged'));
    await expect(openArea(V, { ...shared, grants: { proto: shared.grants.lot! } }, kb, 'proto')).rejects.toEqual(code('damaged'));
    await expect(openArea(crypto.randomUUID(), shared, kb, 'lot')).rejects.toEqual(code('damaged'));
  });

  test('значення не можна перенести в інший запис, поле чи частину', async () => {
    const { a, ka } = await setup();
    const [lot, proto] = [await openArea(V, a, ka, 'lot'), await openArea(V, a, ka, 'proto')];
    const p = at('name');
    const field = await sealName(lot, p);
    const sealed = await sealValue(lot, p, 1);
    for (const [k, q] of [[lot, { ...p, field, id: crypto.randomUUID() }], [lot, { ...p, field: await sealName(lot, { ...p, field: 'num' }) }], [proto, { ...p, field }]] as const) {
      await expect(openValue(k, q, sealed)).rejects.toEqual(code('damaged'));
    }
    expect(await sealName(lot, p)).toBe(field);
    expect(await sealName(proto, p)).not.toBe(field);
  });

  test('власний пароль: зміна зберігає доступи', async () => {
    const { a, p1 } = await setup();
    const next = pw();
    const m = await changeMemberPassword(V, a, p1, next);
    await expect(unlockMember(V, m, p1)).rejects.toEqual(code('wrong-secret'));
    const own = await unlockMember(V, m, next);
    expect((await openArea(V, m, own, 'lot')).area).toBe('lot');
    await expect(crypto.subtle.exportKey('pkcs8', own)).rejects.toThrow();
  });

  test('на пристрої без доступу закритого вмісту немає ніде в локальній базі', async () => {
    const { a, ka } = await setup();
    const key = await openArea(V, a, ka, 'lot');
    const { vault, keys } = await testVault();
    const one = await Replica.open(crypto.randomUUID(), keys);
    const p = at('note');
    const [secret, photo] = [crypto.randomUUID(), crypto.randomUUID()];
    await one.write(p.entity, p.id, { [await sealName(key, p)]: { ...(await sealValue(key, p, secret)) } });
    const { name } = await one.addBlob(await sealBytes(key, utf8(photo)));
    const two = await Replica.open(crypto.randomUUID(), keys);
    await importBackup(two, readBackup((await writeBackup(one, vault)).bytes));

    let dump = '';
    for (const store of two.db.objectStoreNames) for (const row of await two.db.getAll(store)) dump += JSON.stringify(row, (_, v) => (v instanceof Uint8Array ? toHex(v) : v));
    for (const text of [secret, photo, 'note']) {
      expect(dump).not.toContain(text);
      expect(dump).not.toContain(toHex(utf8(text)));
    }
    // Той самий вміст із ключем читається.
    const [field, view] = Object.entries((await two.get(p.entity, p.id))!.fields)[0]!;
    expect(await openValue(key, { ...p, field }, view.value as unknown as Sealed)).toEqual({ field: 'note', value: secret });
    expect(await openBytes(key, (await two.getBlob(name))!)).toEqual(utf8(photo));
    one.close();
    two.close();
  });
});
