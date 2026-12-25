import { fromHex, isHash, isUuid, sha256, toHex, utf8 } from './bytes.ts';
import { canonical, type Json } from './canonical.ts';
import { CoreError } from './errors.ts';
import { isHlc } from './hlc.ts';

/** Для кожного пристрою — найбільший номер зміни, яку автор уже бачив. */
export type Seen = { [device: string]: number };

/** Одна зміна одного поля. Після запису не змінюється. */
export interface Change {
  device: string;
  /** Наскрізний номер на пристрої: 1, 2, 3… */
  seq: number;
  hlc: string;
  /** Покази годинника пристрою, якщо вони відрізняються від часу в hlc. */
  at?: number;
  entity: string;
  id: string;
  field: string;
  value: Json;
  /** Зміни цього поля, які ця зміна свідомо замінює. */
  seen: Seen;
  /** Лише для вилучення: увесь журнал, відомий на момент вилучення. */
  context?: Seen;
  /** UUID людини, від імені якої внесено зміну. */
  by?: string;
}

/** Службове поле: позначка вилучення сутності. */
export const DELETED = '_deleted';

const ENTITY = /^[a-z][a-z0-9-]{0,39}$/;
const FIELD = /^[\p{L}\p{N}_.:-]{1,200}$/u;

const isSeen = (v: unknown): v is Seen =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.entries(v).every(([d, n]) => isUuid(d) && Number.isSafeInteger(n) && n >= 1);

export function assertTarget(entity: string, id: string, field: string): void {
  if (!ENTITY.test(entity)) throw new CoreError('invalid', `entity name: ${entity}`);
  if (!isUuid(id)) throw new CoreError('invalid', `entity id: ${id}`);
  if (!FIELD.test(field) || field === '__proto__') throw new CoreError('invalid', `field name: ${field}`);
}

/** Рядок журналу. Саме його байти входять у ланцюжок хешів. */
export const encodeChange = (change: Change): string => canonical(change);

export function parseChange(line: string): Change {
  let c: Change;
  try {
    c = JSON.parse(line) as Change;
    // Канонічність гарантує, що повторний запис зміни дасть ті самі байти й той самий хеш.
    if (canonical(c) !== line) throw new TypeError('not canonical');
  } catch (cause) {
    throw new CoreError('invalid', 'malformed change', { cause });
  }
  assertTarget(c.entity, c.id, c.field);
  if (
    !isUuid(c.device) ||
    !Number.isSafeInteger(c.seq) ||
    c.seq < 1 ||
    !isHlc(c.hlc) ||
    c.value === undefined ||
    !isSeen(c.seen) ||
    (c.at !== undefined && !Number.isSafeInteger(c.at)) ||
    (c.by !== undefined && !isUuid(c.by)) ||
    (c.field === DELETED ? typeof c.value !== 'boolean' || !isSeen(c.context) : c.context !== undefined)
  ) {
    throw new CoreError('invalid', 'unexpected change fields');
  }
  return c;
}

/** Початок ланцюжка пристрою; прив'язує журнал до сховища й пристрою. */
export const chainStart = (vaultId: string, device: string): string =>
  toHex(sha256(utf8(`protocols-chain/1|${vaultId}|${device}`)));

export const chainNext = (prev: string, line: string): string => toHex(sha256(fromHex(prev), utf8(line)));

/** Неперервна частина журналу одного пристрою. */
export interface Segment {
  device: string;
  from: number;
  /** Хеш зміни from−1 або початок ланцюжка. */
  prev: string;
  /** Хеш останньої зміни сегмента. */
  head: string;
  lines: string[];
}

export const isSegmentInfo = (s: Partial<Segment> & { count?: unknown }): boolean =>
  isUuid(s.device) && Number.isSafeInteger(s.from) && s.from! >= 1 && isHash(s.prev) && isHash(s.head) &&
  Number.isSafeInteger(s.count) && (s.count as number) >= 1;
