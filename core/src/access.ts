/*
 * Доступи: кожна закрита частина бази має власний ключ, а кожна людина — власний пароль.
 *
 * Зміни закритої частини лишаються в журналі всіх пристроїв, але їхні значення й назви полів зашифровано ключем
 * частини. Хто ключа не має, той зберігає й передає далі лише шифротекст, тому дамп його пам'яті чи диска
 * закритого вмісту не відкриває. Видно без ключа: вид запису, його id, час зміни, автора й довжину шифротексту.
 *
 * Людина: пара ключів ECDH P-256. Приватний ключ обгорнуто її паролем. Ключ частини надають, шифруючи його для
 * відкритого ключа людини, тому пароль людини для цього не потрібен.
 */
import { concat, equalBytes, fromBase64, fromUtf8, isUuid, randomBytes, toBase64, toHex, utf8, uuidBytes, type Bytes } from './bytes.ts';
import { canonical, type Json } from './canonical.ts';
import { CoreError } from './errors.ts';
import { newKdf, passwordKey, requireStrong, type KdfChoice, type PasswordKdf } from './vault.ts';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const AES = { name: 'AES-GCM', length: 256 };
const NONCE = 12;
const MAGIC = utf8('PRTA');

/** Ключ частини, наданий одній людині. */
export interface Grant {
  /** Одноразовий відкритий ключ. */
  from: string;
  nonce: string;
  key: string;
}
/** Запис людини у файлі сховища. Секретів не містить. */
export interface Member {
  id: string;
  publicKey: string;
  kdf: PasswordKdf;
  nonce: string;
  wrappedKey: string;
  grants: { [area: string]: Grant };
}
/** Відкритий ключ частини. Неекспортований. */
export interface AreaKey {
  area: string;
  values: CryptoKey;
  names: CryptoKey;
}
/** Зашифроване значення поля. Замінює значення в журналі. */
export type Sealed = { a: string; n: string; c: string };
/** Де стоїть значення: шифротекст не можна перенести в інший запис чи поле. */
export interface Place {
  entity: string;
  id: string;
  field: string;
}

const memberAad = (vaultId: string, id: string) => utf8(`protocols-member/1|${vaultId}|${id}`);
const grantInfo = (vaultId: string, member: Member, area: string, from: string) => utf8(`protocols-grant/1|${vaultId}|${member.id}|${area}|${from}|${member.publicKey}`);
const placeAad = (area: string, p: Place) => utf8(canonical(['protocols-value/1', area, p.entity, p.id, p.field]));

const encrypt = async (key: CryptoKey, nonce: Bytes, aad: Bytes, data: Bytes): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, data));
async function decrypt(key: CryptoKey, nonce: Bytes, aad: Bytes, data: Bytes): Promise<Bytes> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, data));
  } catch (cause) {
    throw new CoreError('damaged', 'sealed data does not match its key or place', { cause });
  }
}

// ---- люди

async function wrapPrivate(vaultId: string, id: string, pkcs8: Bytes, password: string, choice: KdfChoice) {
  const kdf = newKdf(choice);
  const nonce = randomBytes(NONCE);
  return { kdf, nonce: toBase64(nonce), wrappedKey: toBase64(await encrypt(await passwordKey(password, kdf), nonce, memberAad(vaultId, id), pkcs8)) };
}
async function unwrapPrivate(vaultId: string, m: Member, password: string): Promise<Bytes> {
  try {
    return await decrypt(await passwordKey(password, m.kdf), fromBase64(m.nonce), memberAad(vaultId, m.id), fromBase64(m.wrappedKey));
  } catch (cause) {
    throw new CoreError('wrong-secret', 'cannot unlock the member with this password', { cause });
  }
}

export async function createMember(vaultId: string, id: string, password: string, kdf: KdfChoice = 'argon2id'): Promise<Member> {
  requireStrong(password);
  if (!isUuid(id)) throw new CoreError('invalid', `member id: ${id}`);
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const publicKey = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return { id, publicKey, ...(await wrapPrivate(vaultId, id, pkcs8, password, kdf)), grants: {} };
}

/** Приватний ключ людини. Неекспортований. */
export const unlockMember = async (vaultId: string, m: Member, password: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('pkcs8', await unwrapPrivate(vaultId, m, password), CURVE, false, ['deriveBits']);

export async function changeMemberPassword(vaultId: string, m: Member, old: string, next: string): Promise<Member> {
  requireStrong(next);
  return { ...m, ...(await wrapPrivate(vaultId, m.id, await unwrapPrivate(vaultId, m, old), next, m.kdf.name)) };
}

// ---- ключі частин

async function grantKey(own: CryptoKey, other: string, info: Bytes): Promise<CryptoKey> {
  const their = await crypto.subtle.importKey('raw', fromBase64(other), CURVE, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: their }, own, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info }, base, AES, false, ['encrypt', 'decrypt']);
}

async function give(vaultId: string, m: Member, area: string, raw: Bytes): Promise<Member> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
  const from = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const info = grantInfo(vaultId, m, area, from);
  const nonce = randomBytes(NONCE);
  const key = await encrypt(await grantKey(pair.privateKey, m.publicKey, info), nonce, info, raw);
  return { ...m, grants: { ...m.grants, [area]: { from, nonce: toBase64(nonce), key: toBase64(key) } } };
}
async function take(vaultId: string, m: Member, own: CryptoKey, area: string): Promise<Bytes> {
  const g = Object.hasOwn(m.grants, area) ? m.grants[area] : undefined;
  if (!g) throw new CoreError('no-access', `no access to ${area}`);
  const info = grantInfo(vaultId, m, area, g.from);
  return decrypt(await grantKey(own, g.from, info), fromBase64(g.nonce), info, fromBase64(g.key));
}

/** Новий ключ частини, наданий першій людині. */
export const createArea = (vaultId: string, m: Member, area: string): Promise<Member> => give(vaultId, m, area, randomBytes(32));

/** Надати частину може лише той, хто сам має до неї доступ. */
export const shareArea = async (vaultId: string, from: Member, own: CryptoKey, to: Member, area: string): Promise<Member> =>
  give(vaultId, to, area, await take(vaultId, from, own, area));

/** Прибирає наданий ключ. Для нових даних частині потрібен новий ключ: старий людина могла зберегти. */
export function revokeArea(m: Member, area: string): Member {
  const { [area]: _gone, ...grants } = m.grants;
  return { ...m, grants };
}

export async function openArea(vaultId: string, m: Member, own: CryptoKey, area: string): Promise<AreaKey> {
  const base = await crypto.subtle.importKey('raw', await take(vaultId, m, own, area), 'HKDF', false, ['deriveKey']);
  const from = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: uuidBytes(vaultId), info: utf8(info) });
  const [values, names] = await Promise.all([
    crypto.subtle.deriveKey(from('protocols/1/area-values'), base, AES, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(from('protocols/1/area-names'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { area, values, names };
}

// ---- значення

/** Стала назва закритого поля: зміни того самого поля зливаються і там, де ключа немає. */
export const sealName = async (k: AreaKey, p: Place): Promise<string> =>
  `x.${toHex(new Uint8Array(await crypto.subtle.sign('HMAC', k.names, placeAad(k.area, p)))).slice(0, 40)}`;

/** Разом зі значенням шифрується справжня назва поля. */
export async function sealValue(k: AreaKey, p: Place, value: Json): Promise<Sealed> {
  const nonce = randomBytes(NONCE);
  const field = await sealName(k, p);
  return { a: k.area, n: toBase64(nonce), c: toBase64(await encrypt(k.values, nonce, placeAad(k.area, { ...p, field }), utf8(canonical([p.field, value])))) };
}
/** `p.field` — назва, під якою значення стоїть у журналі. */
export async function openValue(k: AreaKey, p: Place, v: Sealed): Promise<{ field: string; value: Json }> {
  const [field, value] = JSON.parse(fromUtf8(await decrypt(k.values, fromBase64(v.n), placeAad(k.area, p), fromBase64(v.c)))) as [string, Json];
  if ((await sealName(k, { ...p, field })) !== p.field) throw new CoreError('damaged', 'sealed field has another name');
  return { field, value };
}
export const isSealed = (v: unknown): v is Sealed =>
  typeof v === 'object' && v !== null && Object.keys(v).sort().join() === 'a,c,n' && Object.values(v).every((x) => typeof x === 'string');

// ---- фото й файли

const bytesAad = utf8('protocols-bytes/1');
export async function sealBytes(k: AreaKey, bytes: Bytes): Promise<Bytes> {
  const nonce = randomBytes(NONCE);
  return concat(MAGIC, nonce, await encrypt(k.values, nonce, bytesAad, bytes));
}
export const isSealedBytes = (b: Bytes): boolean => b.length > MAGIC.length + NONCE && equalBytes(b.subarray(0, MAGIC.length), MAGIC);
export function openBytes(k: AreaKey, b: Bytes): Promise<Bytes> {
  if (!isSealedBytes(b)) throw new CoreError('not-container', 'not sealed bytes');
  return decrypt(k.values, b.slice(MAGIC.length, MAGIC.length + NONCE), bytesAad, b.slice(MAGIC.length + NONCE));
}
