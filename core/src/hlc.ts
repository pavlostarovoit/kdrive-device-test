/**
 * Гібридний логічний годинник: `<мс, 12 hex>-<лічильник, 4 hex>`.
 * Рядки порівнюються лексикографічно. За однакового часу порядок визначає id пристрою.
 */
const HLC = /^[0-9a-f]{12}-[0-9a-f]{4}$/;

export const HLC_ZERO = '000000000000-0000';
export const isHlc = (v: unknown): v is string => typeof v === 'string' && HLC.test(v);
export const hlcTime = (hlc: string): number => parseInt(hlc.slice(0, 12), 16);

const format = (ms: number, counter: number) =>
  `${ms.toString(16).padStart(12, '0')}-${counter.toString(16).padStart(4, '0')}`;

/** Наступна позначка: пізніша за `latest`, навіть якщо системний годинник відстає. */
export function hlcNext(latest: string, now: number): string {
  const ms = hlcTime(latest);
  if (now > ms) return format(now, 0);
  const counter = parseInt(latest.slice(13), 16) + 1;
  return counter > 0xffff ? format(ms + 1, 0) : format(ms, counter);
}
