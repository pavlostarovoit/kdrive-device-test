/**
 * PIN-код цього пристрою: закриває екран застосунку, але не шифрує базу.
 * Зберігається лише тут, у файл бази не потрапляє. Замість нього завжди діє пароль бази.
 */
import { fromHex, toHex } from '../../core/src/bytes.ts';
import { getLocal, setLocal } from './store.ts';

export const PIN = /^\d{4,8}$/;
const ROUNDS = 600_000;
/** Після стількох помилок поспіль кожна наступна спроба чекає вдвічі довше. */
const FREE_TRIES = 5;

interface Saved {
  salt: string;
  hash: string;
  length: number;
}
interface Tries {
  n: number;
  until: number;
}

const digest = async (pin: string, salt: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toHex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations: ROUNDS }, key, 256)));
};

export const pinLength = (): number => getLocal<Saved | null>('pin', null)?.length ?? 0;
export const hasPin = (): boolean => pinLength() > 0;
export const pinWait = (): number => Math.max(0, Math.ceil((getLocal<Tries>('pinTries', { n: 0, until: 0 }).until - Date.now()) / 1000));
export const resetTries = (): Promise<void> => setLocal('pinTries', { n: 0, until: 0 });

export async function setPin(pin: string): Promise<void> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  await setLocal('pin', { salt, hash: await digest(pin, salt), length: pin.length } satisfies Saved);
  await resetTries();
}
export const removePin = (): Promise<void> => setLocal('pin', null);

export async function checkPin(pin: string): Promise<boolean> {
  const saved = getLocal<Saved | null>('pin', null);
  if (!saved || pinWait()) return false;
  if ((await digest(pin, saved.salt)) === saved.hash) {
    await resetTries();
    return true;
  }
  const n = getLocal<Tries>('pinTries', { n: 0, until: 0 }).n + 1;
  await setLocal('pinTries', { n, until: n < FREE_TRIES ? 0 : Date.now() + Math.min(30 * 2 ** (n - FREE_TRIES), 3600) * 1000 });
  return false;
}

/** Через скільки секунд після згортання блокувати; -1 — лише після закриття. */
export const lockAfter = (): number => getLocal('lockAfter', 60);
