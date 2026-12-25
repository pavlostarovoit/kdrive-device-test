import { canonical, type Json } from './canonical.ts';
import type { Change, Seen } from './change.ts';

/*
 * Поле — регістр із кількома значеннями. `heads` — зміни, яких не замінила жодна інша.
 * Одна голова: конфлікту немає. Кілька голів із різними значеннями: поле змінили
 * незалежно на різних пристроях. Результат не залежить від порядку надходження змін.
 */

/** Чи замінює `a` зміну `b` того самого поля. */
export const supersedes = (a: Change, b: Change): boolean =>
  a.device === b.device ? a.seq > b.seq : (a.seen[b.device] ?? 0) >= b.seq;

export function mergeChange(heads: Change[], change: Change): Change[] {
  const same = (h: Change) => h.device === change.device && h.seq === change.seq;
  if (heads.some((h) => same(h) || supersedes(h, change))) return heads;
  return [...heads.filter((h) => !supersedes(change, h)), change].sort(byAge);
}

/** Від найпізнішої до найдавнішої; за однакового часу вирішує id пристрою. */
export const byAge = (a: Change, b: Change): number => {
  const [x, y] = [`${a.hlc}|${a.device}`, `${b.hlc}|${b.device}`];
  return x < y ? 1 : x > y ? -1 : b.seq - a.seq;
};

/** Діюче значення: найпізніша з незамінених змін. */
export const winner = (heads: Change[]): Change | undefined => heads[0];

/** Однакові значення, введені незалежно, конфліктом не вважаються. */
export const inConflict = (heads: Change[]): boolean => new Set(heads.map((h) => canonical(h.value))).size > 1;

/** Усе, що бачить той, хто дивиться на ці голови. Стає `seen` наступної зміни. */
export function seenOf(heads: Change[]): Seen {
  const seen: Seen = {};
  const add = (device: string, seq: number) => (seen[device] = Math.max(seen[device] ?? 0, seq));
  for (const h of heads) {
    add(h.device, h.seq);
    for (const [device, seq] of Object.entries(h.seen)) add(device, seq);
  }
  return seen;
}

export interface FieldView {
  value: Json;
  /** Коли й де введено діюче значення. */
  change: Change;
  conflict: boolean;
  /** Незамінені зміни, від найпізнішої; у конфлікті — усі варіанти для показу. */
  heads: Change[];
  /** Передається у write() як basedOn: що саме бачив користувач, коли редагував. */
  version: Seen;
}

export function viewField(heads: Change[]): FieldView {
  const top = winner(heads)!;
  return { value: top.value, change: top, conflict: inConflict(heads), heads, version: seenOf(heads) };
}
