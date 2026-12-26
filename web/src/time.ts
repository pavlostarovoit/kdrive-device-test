/** Часовий пояс застосунку. Анонімні браузери повідомляють чужий пояс, тому його можна вибрати або додати поправку. */
import { getLocal, setLocal } from './store.ts';

export interface Zone {
  /** Порожньо — як у браузері. */
  mode: '' | 'zone' | 'shift';
  zone?: string;
  /** Поправка до часу браузера, хв. */
  min?: number;
}
export const zone = (): Zone => getLocal<Zone>('zone', { mode: '' });
export const setZone = (z: Zone): Promise<void> => setLocal('zone', z);

const formats = new Map<string, Intl.DateTimeFormat>();
/** Зсув поясу від UTC у хвилинах на вказаний момент, з урахуванням літнього часу. */
export function zoneOffset(name: string, at: number): number {
  let f = formats.get(name);
  if (!f) formats.set(name, (f = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, +x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000) / 60_000);
}
const offset = (at: number): number => {
  const z = zone();
  if (z.mode === 'zone' && z.zone) return zoneOffset(z.zone, at);
  return -new Date(at).getTimezoneOffset() + (z.mode === 'shift' ? z.min ?? 0 : 0);
};

/** Дата, у якої методи getUTC… повертають місцевий час застосунку. Рядок без поясу вже записано в місцевому часі. */
export function wall(t: number | string | Date = Date.now()): Date {
  if (typeof t === 'string' && /^\d{4}-\d\d-\d\d(T[\d:.]+)?$/.test(t)) return new Date(t.includes('T') ? `${t}Z` : t);
  const at = +new Date(t);
  return Number.isNaN(at) ? new Date(NaN) : new Date(at + offset(at) * 60_000);
}

/** «2», «+2:00» або «-1:30» у хвилинах; NaN, якщо це не поправка. */
export function parseShift(s: string): number {
  const m = /^([+\-−–]?)\s*(\d{1,2})(?::([0-5]\d))?$/.exec(s.trim());
  if (!m || +m[2] > 26) return NaN;
  const v = +m[2] * 60 + +(m[3] ?? 0);
  return m[1] && m[1] !== '+' ? -v : v;
}
export const showShift = (min: number): string => `${min < 0 ? '-' : '+'}${Math.floor(Math.abs(min) / 60)}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
