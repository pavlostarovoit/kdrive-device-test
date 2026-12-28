import { argon2idAsync } from '@noble/hashes/argon2.js';
import { fromBase64, isUuid, randomBytes, sha256, toBase64, toHex, utf8, uuidBytes, type Bytes } from './bytes.ts';
import { CoreError } from './errors.ts';

/** Ключі, з якими працює застосунок. Неекспортовані; їх можна зберігати в IndexedDB. */
export interface VaultKeys {
  vaultId: string;
  /** AES-256-GCM: вміст файлів. */
  encryption: CryptoKey;
  /** HMAC-SHA-256: імена файлів фото. */
  naming: CryptoKey;
}

export type PasswordKdf =
  | { name: 'argon2id'; version: 19; memoryKiB: number; passes: number; lanes: number; salt: string }
  | { name: 'pbkdf2-sha256'; iterations: number; salt: string };
type RecoveryKdf = { name: 'hkdf-sha256'; salt: string };

interface Slot<K> {
  kdf: K;
  nonce: string;
  wrappedKey: string;
}

/** Вміст vault.json. Секретів не містить: ключ даних обгорнуто. */
export interface VaultFile {
  format: 'protocols-vault';
  version: 1;
  vaultId: string;
  createdAt: string;
  cipher: 'aes-256-gcm';
  password: Slot<PasswordKdf>;
  recovery: Slot<RecoveryKdf>;
}

export type Secret = { password: string } | { recoveryKey: string };
export type KdfChoice = 'argon2id' | 'pbkdf2-sha256';

export const MIN_PASSWORD_LENGTH = 12;
const MIN_PBKDF2 = 600_000;
const MIN_ARGON2_KIB = 19_456;

const newKdf = (choice: KdfChoice): PasswordKdf => {
  const salt = toBase64(randomBytes(16));
  return choice === 'argon2id'
    ? { name: 'argon2id', version: 19, memoryKiB: 65_536, passes: 3, lanes: 4, salt }
    : { name: 'pbkdf2-sha256', iterations: MIN_PBKDF2, salt };
};

const hkdf = (salt: Bytes, info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8(info) });
const AES = { name: 'AES-GCM', length: 256 };

async function passwordKey(password: string, kdf: PasswordKdf): Promise<CryptoKey> {
  // NFC: «й» та «ї» на різних клавіатурах можуть складатися з різних кодів.
  const secret = utf8(password.normalize('NFC'));
  const salt = fromBase64(kdf.salt);
  if (kdf.name === 'pbkdf2-sha256') {
    const base = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: kdf.iterations },
      base,
      AES,
      false,
      ['encrypt', 'decrypt'],
    );
  }
  const raw = await argon2idAsync(secret, salt, { m: kdf.memoryKiB, t: kdf.passes, p: kdf.lanes, dkLen: 32, version: 0x13 });
  return crypto.subtle.importKey('raw', raw as Bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function recoveryWrapKey(secret: Bytes, kdf: RecoveryKdf): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(hkdf(fromBase64(kdf.salt), 'protocols/1/recovery'), base, AES, false, ['encrypt', 'decrypt']);
}

const slotAad = (vaultId: string, slot: 'password' | 'recovery') => utf8(`protocols-vault/1|${vaultId}|${slot}`);

async function wrap<K>(key: CryptoKey, kdf: K, dataKey: Bytes, aad: Bytes): Promise<Slot<K>> {
  const nonce = randomBytes(12);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, dataKey);
  return { kdf, nonce: toBase64(nonce), wrappedKey: toBase64(new Uint8Array(sealed)) };
}

async function deriveKeys(vaultId: string, dataKey: Bytes): Promise<VaultKeys> {
  const base = await crypto.subtle.importKey('raw', dataKey, 'HKDF', false, ['deriveKey']);
  const salt = uuidBytes(vaultId);
  const [encryption, naming] = await Promise.all([
    crypto.subtle.deriveKey(hkdf(salt, 'protocols/1/files'), base, AES, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(hkdf(salt, 'protocols/1/names'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { vaultId, encryption, naming };
}

function requireStrong(password: string): void {
  if ([...password.normalize('NFC')].length < MIN_PASSWORD_LENGTH) {
    throw new CoreError('weak-password', `password must have at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

interface VaultOptions {
  kdf?: KdfChoice;
  now?: number;
}
export async function createVault(password: string, options: VaultOptions = {}): Promise<{ vault: VaultFile; keys: VaultKeys; recoveryKey: string }> {
  const { vault, dataKey, recoveryKey } = await makeVault(password, options);
  return { vault, keys: await deriveKeys(vault.vaultId, dataKey), recoveryKey };
}

/**
 * Сховище для іншої людини. Його ключ даних власник зберігає у своїй базі: ним готує файли й змінює забутий пароль,
 * тому ключ відновлення не потрібен.
 */
export async function createSharedVault(password: string, options: VaultOptions = {}): Promise<{ vault: VaultFile; dataKey: string }> {
  const { vault, dataKey } = await makeVault(password, options);
  return { vault, dataKey: toBase64(dataKey) };
}
export const keysOf = (vault: VaultFile, dataKey: string): Promise<VaultKeys> => deriveKeys(vault.vaultId, fromBase64(dataKey));
export async function resetPassword(vault: VaultFile, dataKey: string, password: string): Promise<VaultFile> {
  requireStrong(password);
  const kdf = newKdf(vault.password.kdf.name);
  return { ...vault, password: await wrap(await passwordKey(password, kdf), kdf, fromBase64(dataKey), slotAad(vault.vaultId, 'password')) };
}

async function makeVault(password: string, options: VaultOptions): Promise<{ vault: VaultFile; dataKey: Bytes; recoveryKey: string }> {
  requireStrong(password);
  const vaultId = crypto.randomUUID();
  const dataKey = randomBytes(32);
  const recovery = randomBytes(20);
  const kdf = newKdf(options.kdf ?? 'argon2id');
  const recoveryKdf: RecoveryKdf = { name: 'hkdf-sha256', salt: toBase64(randomBytes(16)) };
  const vault: VaultFile = {
    format: 'protocols-vault',
    version: 1,
    vaultId,
    createdAt: new Date(options.now ?? Date.now()).toISOString(),
    cipher: 'aes-256-gcm',
    password: await wrap(await passwordKey(password, kdf), kdf, dataKey, slotAad(vaultId, 'password')),
    recovery: await wrap(await recoveryWrapKey(recovery, recoveryKdf), recoveryKdf, dataKey, slotAad(vaultId, 'recovery')),
  };
  return { vault, dataKey, recoveryKey: formatRecoveryKey(recovery) };
}

async function unwrapDataKey(vault: VaultFile, secret: Secret): Promise<Bytes> {
  const kind = 'password' in secret ? 'password' : 'recovery';
  const slot = vault[kind];
  const key =
    'password' in secret
      ? await passwordKey(secret.password, vault.password.kdf)
      : await recoveryWrapKey(parseRecoveryKey(secret.recoveryKey), vault.recovery.kdf);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(slot.nonce), additionalData: slotAad(vault.vaultId, kind) },
        key,
        fromBase64(slot.wrappedKey),
      ),
    );
  } catch (cause) {
    throw new CoreError('wrong-secret', `cannot unlock the vault with this ${kind}`, { cause });
  }
}

export async function unlockVault(vault: VaultFile, secret: Secret): Promise<VaultKeys> {
  return deriveKeys(vault.vaultId, await unwrapDataKey(vault, secret));
}

/** Новий пароль для того самого ключа даних: файли не перешифровуються, ключ відновлення лишається чинним. */
export async function changePassword(vault: VaultFile, secret: Secret, newPassword: string): Promise<VaultFile> {
  requireStrong(newPassword);
  const dataKey = await unwrapDataKey(vault, secret);
  const kdf = newKdf(vault.password.kdf.name);
  const password = await wrap(await passwordKey(newPassword, kdf), kdf, dataKey, slotAad(vault.vaultId, 'password'));
  return { ...vault, password };
}

export const serializeVault = (vault: VaultFile): Bytes => utf8(`${JSON.stringify(vault, null, 2)}\n`);

export function parseVault(text: string): VaultFile {
  let v: VaultFile;
  try {
    v = JSON.parse(text) as VaultFile;
  } catch (cause) {
    throw new CoreError('damaged', 'vault.json is not valid JSON', { cause });
  }
  if (v?.format !== 'protocols-vault') throw new CoreError('not-container', 'not a vault file');
  if (v.version !== 1) throw new CoreError('unsupported-version', `vault version ${String(v.version)}`);
  const int = (n: unknown, min: number, max: number) => Number.isSafeInteger(n) && (n as number) >= min && (n as number) <= max;
  const b64 = (s: unknown, length: number) => {
    try {
      return typeof s === 'string' && fromBase64(s).length === length;
    } catch {
      return false;
    }
  };
  // Верхні межі не дають підміненому файлу зависити обчислення, нижні — послабити захист пароля.
  const kdf = v.password?.kdf;
  const kdfOk =
    kdf?.name === 'argon2id'
      ? kdf.version === 19 && int(kdf.memoryKiB, MIN_ARGON2_KIB, 1_048_576) && int(kdf.passes, 1, 16) && int(kdf.lanes, 1, 16)
      : kdf?.name === 'pbkdf2-sha256' && int(kdf.iterations, MIN_PBKDF2, 20_000_000);
  const slotOk = (s: Slot<{ salt: string }> | undefined) => !!s && b64(s.kdf?.salt, 16) && b64(s.nonce, 12) && b64(s.wrappedKey, 48);
  if (!isUuid(v.vaultId) || v.cipher !== 'aes-256-gcm' || !kdfOk || !slotOk(v.password) || !slotOk(v.recovery) || v.recovery.kdf.name !== 'hkdf-sha256') {
    throw new CoreError('invalid', 'vault.json has unexpected values');
  }
  return v;
}

/** Ім'я файлу фото: HMAC від хешу вмісту. Відкритий SHA-256 дав би змогу впізнати відомий файл. */
export async function blobName(keys: VaultKeys, contentHash: Bytes): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', keys.naming, contentHash)));
}

// Ключ відновлення: 160 випадкових бітів + 20 бітів контрольної суми, Crockford Base32, 9 груп по 4.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function base32(bytes: Bytes): string {
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  return bits.match(/.{5}/g)!.map((g) => ALPHABET[parseInt(g, 2)]).join('');
}

const checksum = (secret: Bytes) => base32(sha256(utf8('protocols-recovery/1'), secret).slice(0, 5)).slice(0, 4);

const formatRecoveryKey = (secret: Bytes) => (base32(secret) + checksum(secret)).match(/.{4}/g)!.join('-');

export function parseRecoveryKey(input: string): Bytes {
  const text = input.toUpperCase().replace(/[\s\-–—]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  if (text.length === 36 && [...text].every((c) => ALPHABET.includes(c))) {
    const bits = [...text.slice(0, 32)].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
    const secret = Uint8Array.from(bits.match(/.{8}/g)!, (b) => parseInt(b, 2));
    if (checksum(secret) === text.slice(32)) return secret;
  }
  throw new CoreError('bad-recovery-key', 'recovery key has a typo');
}
