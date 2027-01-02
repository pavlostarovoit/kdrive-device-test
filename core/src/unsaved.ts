import { canonical, type Json } from './canonical.ts';
import { parseChange } from './change.ts';
import { inConflict, mergeChange, winner } from './merge.ts';
import type { Replica } from './replica.ts';

/** Незаповнене поле, знята позначка й очищений текст означають те саме, що й поле, якого ще не було. */
const blank = (v: Json | undefined): boolean => v === undefined || v === null || v === false || v === '' || (Array.isArray(v) && !v.length);

/**
 * Чи відрізняється поле від того, яким воно було до власних змін з номером понад `from`.
 * Зміна, яку повернули назад, лишається в журналі, але передавати її окремо не потрібно.
 */
export async function differs(replica: Replica, entity: string, id: string, field: string, from: number): Promise<boolean> {
  const key = [entity, id, field];
  const [rows, register] = await Promise.all([replica.db.getAllFromIndex('log', 'target', IDBKeyRange.only(key)), replica.db.get('registers', key as [string, string, string])]);
  const before = rows.filter((r) => r.device !== replica.device || r.seq <= from).map((r) => parseChange(r.line)).reduce(mergeChange, []);
  const now = register?.heads ?? [];
  if (inConflict(before) || inConflict(now)) return true;
  const [a, b] = [winner(before)?.value, winner(now)?.value];
  return before.length ? canonical(a!) !== canonical(b!) && !(blank(a) && blank(b)) : !blank(b);
}

/** Чи запис уперше з'явився у власних змінах з номером понад `from`. */
export async function isNewSince(replica: Replica, entity: string, id: string, from: number): Promise<boolean> {
  const rows = await replica.db.getAllFromIndex('log', 'target', IDBKeyRange.bound([entity, id], [entity, id, []]));
  return rows.every((r) => r.device === replica.device && r.seq > from);
}
