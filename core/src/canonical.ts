export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

// isWellFormed() у Safari є лише з 16.4, тому перевірка регулярним виразом.
const LONE_SURROGATE = /\p{Surrogate}/u;

/**
 * Канонічний JSON за RFC 8785 (JCS): ключі впорядковано за кодами UTF-16, без пробілів.
 * Значення, які JSON.stringify мовчки спотворює (NaN, undefined, Date), відхиляються.
 */
export function canonical(value: unknown): string {
  if (value === null || typeof value === 'boolean') return String(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('non-finite number');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    if (LONE_SURROGATE.test(value)) throw new TypeError('lone surrogate in string');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${Array.from(value, canonical).join(',')}]`;
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    // Перевірка за формою, а не за Object.prototype: значення з іншого контексту теж прості.
    if (proto !== null && Object.getPrototypeOf(proto) !== null) throw new TypeError('not a plain object');
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((k) => `${canonical(k)}:${canonical(object[k])}`)
      .join(',')}}`;
  }
  throw new TypeError(`unsupported value: ${typeof value}`);
}
