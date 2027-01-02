/** Сортування таблиць: перше натискання на заголовок — за зростанням, друге — за спаданням, третє повертає звичний порядок. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ACT } from './icons.ts';

/** Значення для порівняння: порожнє завжди стоїть у кінці. */
export type By = string | number | null | undefined;
export interface Sort { k: string; down: boolean }
const none = (x: By): boolean => x == null || x === '' || Number.isNaN(x);
export function compare(a: By, b: By, down = false): number {
  if (none(a) || none(b)) return +none(a) - +none(b);
  const n = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'uk', { numeric: true, sensitivity: 'base' });
  return down ? -n : n;
}

/** Вибір діє, доки застосунок відкрито. Після запуску таблиця знову має звичний порядок. */
const picked = new Map<string, Sort | null>();
export function useSort(table: string) {
  const [, draw] = useState(0);
  const now = picked.get(table) ?? null;
  const set = (x: Sort | null) => { picked.set(table, x); draw((n) => n + 1); };
  const next = (k: string) => set(now?.k !== k ? { k, down: false } : now.down ? null : { k, down: true });
  /** Властивості клітинки шапки. */
  const th = (k: string) => ({ 'aria-sort': now?.k !== k ? undefined : now.down ? 'descending' as const : 'ascending' as const });
  const face = (k: string, name: ComponentChildren) => <>{name}<svg class="x-so" data-on={now?.k === k ? 'yes' : undefined} width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={now?.k === k && now.down ? ACT.down : ACT.up} /></svg></>;
  const hint = (k: string) => (now?.k !== k ? 'Сортувати за зростанням' : now.down ? 'Повернути звичний порядок' : 'Сортувати за спаданням');
  /** Заголовок, який лише сортує. */
  const button = (k: string, name: string) => <button type="button" class="x-sh" aria-label={`Сортувати: ${name}`} title={hint(k)} onClick={() => next(k)}>{face(k, name)}</button>;
  return { now, set, next, th, face, hint, button };
}
