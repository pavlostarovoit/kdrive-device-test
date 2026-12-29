import { describe, expect, test } from 'vitest';
import { fromHex, toHex, utf8 } from '../src/bytes.ts';
import { canonical } from '../src/canonical.ts';
import { open, seal } from '../src/container.ts';
import { blobName, isNewerVault, newKeyFile, parseKeyFile, rotateVault } from '../src/vault.ts';
import { changePassword, createVault, parseRecoveryKey, parseVault, placeVault, readVault, replaceVault, serializeVault, unlockVault } from './exports.ts';
import { flip, MemoryFolder, PASSWORD, testVault } from './support.ts';

const code = (c: string) => expect.objectContaining({ code: c });
const SECRET = crypto.randomUUID();
const content = { kind: 'journal' as const, text: `${SECRET}\n`, tail: fromHex('00ff10') };

describe('vault', () => {
  test('пароль і ключ відновлення відкривають той самий ключ даних', async () => {
    const { vault, keys, recoveryKey } = await testVault();
    const file = await seal(keys, content);
    for (const secret of [{ password: PASSWORD }, { recoveryKey }, { recoveryKey: recoveryKey.toLowerCase().replaceAll('-', ' ') }]) {
      expect(await open(await unlockVault(vault, secret), file)).toEqual(content);
    }
  });

  test('Argon2id — типовий KDF; vault.json проходить запис і читання', async () => {
    const { vault } = await createVault(PASSWORD);
    expect(vault.password.kdf.name).toBe('argon2id');
    const parsed = parseVault(new TextDecoder().decode(serializeVault(vault)));
    expect(parsed).toEqual(vault);
    await unlockVault(parsed, { password: PASSWORD });
  });

  test('різне кодування «й» та «ї» не змінює пароля', async () => {
    const composed = `йї${crypto.randomUUID()}`;
    const { vault } = await createVault(composed.normalize('NFC'), { kdf: 'pbkdf2-sha256' });
    await unlockVault(vault, { password: composed.normalize('NFD') });
  });

  test('неправильні секрети відхиляються', async () => {
    const { vault, recoveryKey } = await testVault();
    await expect(unlockVault(vault, { password: `${PASSWORD}!` })).rejects.toEqual(code('wrong-secret'));
    const typo = (recoveryKey[0] === 'A' ? 'B' : 'A') + recoveryKey.slice(1);
    expect(() => parseRecoveryKey(typo)).toThrow(code('bad-recovery-key'));
    await expect(createVault('x'.repeat(11))).rejects.toEqual(code('weak-password'));
  });

  test('зміна пароля не потребує перешифрування; старий пароль більше не діє', async () => {
    const { vault, keys, recoveryKey } = await testVault();
    const file = await seal(keys, content);
    const other = crypto.randomUUID();
    const next = await changePassword(vault, { recoveryKey }, other);
    expect(await open(await unlockVault(next, { password: other }), file)).toEqual(content);
    expect(await open(await unlockVault(next, { recoveryKey }), file)).toEqual(content);
    await expect(unlockVault(next, { password: PASSWORD })).rejects.toEqual(code('wrong-secret'));
  });

  test('послаблені або надмірні параметри KDF відхиляються', async () => {
    const { vault } = await testVault();
    for (const iterations of [1000, 1e12]) {
      const weak = { ...vault, password: { ...vault.password, kdf: { ...vault.password.kdf, iterations } } };
      expect(() => parseVault(JSON.stringify(weak))).toThrow(code('invalid'));
    }
    expect(() => parseVault('{"format":"protoc')).toThrow(code('damaged'));
  });

  test('ключі неекспортовані', async () => {
    const { keys } = await testVault();
    expect([keys.encryption.extractable, keys.naming.extractable]).toEqual([false, false]);
  });

  test('друге сховище в тій самій папці не створюється', async () => {
    const { vault } = await testVault();
    const folder = new MemoryFolder();
    expect(await readVault(folder)).toBeNull();
    await placeVault(folder, vault);
    expect(await readVault(folder)).toEqual(vault);
    await expect(placeVault(folder, vault)).rejects.toEqual(code('vault-exists'));
    folder.files.delete('vault.json');
    folder.files.set('знімки/x.chg', utf8('…'));
    await expect(placeVault(folder, vault)).rejects.toEqual(code('folder-not-empty'));
    await placeVault(new MemoryFolder(), vault);
    folder.files.set('vault.json', serializeVault((await createVault(PASSWORD, { kdf: 'pbkdf2-sha256' })).vault));
    await expect(replaceVault(folder, vault)).rejects.toEqual(code('wrong-vault'));
  });
});

describe('container', () => {
  test('зміна будь-якого байта виявляється', async () => {
    const { keys } = await testVault();
    const file = await seal(keys, content);
    for (let i = 0; i < file.length; i++) await expect(open(keys, flip(file, i)), `байт ${i}`).rejects.toThrow();
  });

  test('обрізання до будь-якої довжини виявляється', async () => {
    const { keys } = await testVault();
    const file = await seal(keys, content);
    for (let i = 0; i < file.length; i++) {
      await expect(open(keys, file.slice(0, i)), `довжина ${i}`).rejects.toEqual(expect.objectContaining({ name: 'CoreError' }));
    }
    await expect(open(keys, new Uint8Array(500))).rejects.toEqual(code('damaged'));
  });

  test('чужі файли розрізняються', async () => {
    const { keys } = await testVault();
    const other = await createVault(PASSWORD, { kdf: 'pbkdf2-sha256' });
    await expect(open(keys, await seal(other.keys, content))).rejects.toEqual(code('wrong-vault'));
    await expect(open(keys, utf8('%PDF-1.7 будь-що'))).rejects.toEqual(code('not-container'));
  });

  test('файл не містить відкритого тексту', async () => {
    const { keys } = await testVault();
    const hex = toHex(await seal(keys, { ...content, tail: utf8(SECRET) }));
    expect(hex).not.toContain(toHex(utf8(SECRET)));
  });
});

test('канонічний JSON за RFC 8785', () => {
  // Приклад із розділу 3.2.2 RFC 8785.
  const source = '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/","literals":[null,true,false]}';
  expect(canonical(JSON.parse(source))).toBe(
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
  );
  for (const bad of [NaN, Infinity, undefined, new Date(), '\ud800', { a: undefined }, [,1]]) expect(() => canonical(bad)).toThrow();
});

describe('файл-ключ і заміна ключа', () => {
  const code = (c: string) => expect.objectContaining({ code: c });
  test('пароль без файлу-ключа не відкриває базу; старий ключ не читає нових файлів', async () => {
    const { vault, keys } = await testVault();
    const before = await seal(keys, content);
    const { keyFile, text } = newKeyFile();
    expect(parseKeyFile(text)).toEqual(keyFile);
    const next = await rotateVault(vault, { password: PASSWORD }, { password: PASSWORD, keyFile });
    const read = parseVault(new TextDecoder().decode(serializeVault(next.vault)));
    expect(read).toEqual(next.vault);
    const after = await seal(next.keys, content);

    await expect(unlockVault(read, { password: PASSWORD })).rejects.toEqual(code('key-file-needed'));
    await expect(unlockVault(read, { password: PASSWORD, keyFile: newKeyFile().keyFile })).rejects.toEqual(code('wrong-key-file'));
    await expect(unlockVault(read, { password: `${PASSWORD}!`, keyFile })).rejects.toEqual(code('wrong-secret'));
    await expect(unlockVault(read, { password: PASSWORD, keyFile: { id: keyFile.id, secret: newKeyFile().keyFile.secret } })).rejects.toEqual(code('wrong-secret'));
    // Прибрати вимогу з файлу не допоможе.
    const { keyFile: _, ...bare } = read.password;
    await expect(unlockVault({ ...read, password: bare }, { password: PASSWORD })).rejects.toEqual(code('wrong-secret'));
    await expect(open(keys, after)).rejects.toEqual(code('damaged'));

    for (const secret of [{ password: PASSWORD, keyFile }, { recoveryKey: next.recoveryKey }]) {
      const k = await unlockVault(read, secret);
      expect(await open(k, after)).toEqual(content);
      expect(await open(k, before)).toEqual(content);
      expect(await blobName(k, fromHex('00'.repeat(32)))).toBe(await blobName(keys, fromHex('00'.repeat(32))));
    }
    const pass = crypto.randomUUID();
    const changed = await changePassword(read, { password: PASSWORD, keyFile }, pass);
    expect(await open(await unlockVault(changed, { password: pass, keyFile }), after)).toEqual(content);
    await expect(unlockVault(changed, { password: pass })).rejects.toEqual(code('key-file-needed'));

    const off = await rotateVault(read, { password: PASSWORD, keyFile }, { password: PASSWORD });
    const last = await unlockVault(parseVault(JSON.stringify(off.vault)), { password: PASSWORD });
    for (const f of [before, after]) expect(await open(last, f)).toEqual(content);
    expect([isNewerVault(off.vault, vault), isNewerVault(vault, off.vault), isNewerVault(vault, vault)]).toEqual([true, false, false]);
  });
  test('зіпсований файл-ключ розпізнається', () => {
    const { text } = newKeyFile();
    expect(() => parseKeyFile(text.replace(/(.)=\n/, (_, c) => `${c === 'A' ? 'E' : 'A'}=\n`))).toThrow(code('bad-key-file'));
    expect(() => parseKeyFile('')).toThrow(code('bad-key-file'));
  });
});
