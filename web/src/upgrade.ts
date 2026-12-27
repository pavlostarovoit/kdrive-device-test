/** Перехід розпочатого протоколу на новішу редакцію його шаблону зі збереженням відповідей. */
import { protoPlaces } from './domain.ts';
import { filled, isNumber, isPicked, isRef, isSpan, list, mixed, num, refKind, rows, showNum, withTries, type Body, type Field, type Fields, type Section } from './model.ts';

interface Home { s: Section; f: Field }
/** Відповідь і поле, у яке її ввели: за ним видно, чи підходить вона новому полю. */
interface Entry { k: string; v: any; f?: Field }
export interface Upgrade {
  /** Зміни для збереження. */
  put: Fields;
  /** Поля, відповіді яких у новій редакції ніде показати. */
  lost: string[];
}

const homes = (b: Body): Map<string, Home> => new Map(mixed(b).steps.flatMap((st) => st.s.flatMap((s) => s.f.map((f) => [f.id, { s, f }] as const))));
/** Область без кількох вводів, вибір, фото й таблиця зберігають відповідь під власним id, решта полів — під id секції. */
const alone = (f: Field): string => ({ p: 'ph', d: 'd', n: f.ins?.length ? '' : 'n' } as Record<string, string>)[f.k ?? ''] ?? '';
const kindOf = (s: Section, f: Field): string =>
  isNumber(s, f) ? 'num' : f.k === 'd' || (!f.k && f.ty === 2) ? 'choice' : f.k === 'n' || (!f.k && f.ty === 1) ? 'text' : isSpan(f) ? 'span' : isRef(f) ? `ref ${refKind(f)}` : f.k ?? `ty ${f.ty}`;

/** Значення для зміненого поля; undefined — не підходить. */
function convert(from: string, s: Section, to: Field, v: any): any {
  const kind = kindOf(s, to);
  if (kind === 'choice' && ['choice', 'text'].includes(from)) return to.any || list(to.o).includes(String(v)) ? v : undefined;
  if (from === kind) return v;
  if (kind === 'text' && from === 'num') return showNum(v);
  if (kind === 'text' && from === 'choice') return v;
  if (kind === 'num' && from === 'text') {
    const n = num(v);
    return n == null || Number.isNaN(n) ? undefined : n;
  }
  return undefined;
}

/** Нове місце відповіді; null — такого поля вже немає або значення йому не підходить. */
function move(e: Entry, now: Map<string, Home>): { k: string; v: any } | null {
  const [what, scope, a, rest = ''] = e.k.split('.');
  if (what !== 'v') return { k: e.k, v: e.v };
  if (!e.f) return null;
  const to = now.get(e.f.id);
  if (!to) return null;
  const none = { ...to.s, k: 'f' as const };
  if (e.f.k === 't') {
    const [was, col] = [e.f.f?.find((c) => c.id === rest), to.f.k === 't' ? to.f.f?.find((c) => c.id === rest) : undefined];
    const v = was && col && convert(kindOf(none, was), none, col, e.v);
    return v === undefined ? null : { k: e.k, v };
  }
  const tail = a === e.f.id && alone(e.f) ? '' : rest.slice(e.f.id.length);
  // Пояснення до спроби — завжди текст, хоч би яке саме поле.
  const v = tail.endsWith('_n') ? e.v : convert(kindOf(none, e.f), none, to.f, e.v);
  if (v === undefined || (tail && alone(to.f)) || to.f.k === 't') return null;
  return { k: alone(to.f) ? `v.${scope}.${to.f.id}.${alone(to.f)}` : `v.${scope}.${to.s.id}.${to.f.id}${tail}`, v };
}

/** Чи покаже протокол цю відповідь. */
function shown(f: Fields, was: Map<string, Home>, now: Map<string, Home>): (k: string) => boolean {
  const all = protoPlaces(f);
  const picks = new Set(all.filter((p) => p.pick).map((p) => `${p.scope}.${p.section.id}`));
  const ties = new Set<string>();
  const cells = new Set<string>();
  const tries = new Set<string>();
  for (const { section: s, scope, gap, pick } of all) {
    if (gap || pick) continue;
    if (s.tie && s.tid) ties.add(`${scope}.${s.tid}`);
    if (s.k === 't') for (const r of rows(f, scope, s)) for (const c of s.f) cells.add(`v.${scope}:w${r}.${s.id}.${c.id}`);
    else if (s.k === 'p' || s.k === 'd' || s.k === 'n') cells.add(`v.${scope}.${s.id}.${s.k === 'p' ? 'ph' : s.k}`);
    else for (const x of s.f) {
      if (x.again) tries.add(`${scope}.${x.id}`);
      for (const y of [...withTries(f, scope, x), x]) cells.add(`v.${scope}.${s.id}.${y.id}`);
      // Пояснення спроб лишаються, навіть якщо текстову область вимкнули: їх поверне той самий шаблон.
      if (s.k === 'g' && s.sty === 1) for (const t of ['_t', '_d']) cells.add(`v.${scope}.${s.id}.${x.id}${t}`);
    }
  }
  return (k) => {
    const [what, scope, a] = k.split('.');
    if (what === 'v') return cells.has(k);
    if (what === 'try') return tries.has(`${scope}.${a}`);
    if (what === 'ref') return picks.has(`${scope}.${a}`);
    const [old, tie] = [was.get(a)?.f.tie, now.get(a)?.f.tie];
    return ties.has(`${scope}.${a}`) && (!old || !tie || !tie.k || old.k === tie.k);
  };
}

const ENTRY = /^(v|ref|tie|try)\./;
/** `fresh` — поля, які шаблон дає новому протоколу: з них беруться початкові значення доданих полів. */
export function upgrade(f: Fields, fresh: Fields): Upgrade {
  const [was, now] = [homes(f.body as Body), homes(fresh.body as Body)];
  const shelf = `was.${f.tpl}.old`;
  const source = (k: string): Field | undefined => {
    const [, , a, rest = ''] = k.split('.');
    const own = was.get(a)?.f;
    return own && (own.k === 't' || alone(own)) ? own : was.get(rest.split('_')[0])?.f;
  };
  const mine: Entry[] = Object.keys(f).filter((k) => ENTRY.test(k) && filled(f[k])).map((k) => {
    const own = k.startsWith('v.') && source(k);
    // Порожніх властивостей база не приймає.
    return { k, v: f[k], ...(own ? { f: JSON.parse(JSON.stringify(own)) as Field } : {}) };
  });
  const kept = (f[shelf] ?? []) as Entry[];
  const next: Fields = { ...f, body: fresh.body };
  const put: Fields = { body: fresh.body, tplName: fresh.tplName, tplRev: fresh.tplRev };
  const set = (k: string, v: any) => { put[k] = v; next[k] = v; };
  for (const e of mine) set(e.k, null);
  const placed: { e: Entry; k: string }[] = [];
  const rest: Entry[] = [];
  for (const e of [...mine, ...kept]) {
    const to = move(e, now);
    if (!to || filled(next[to.k])) rest.push(e);
    else {
      set(to.k, to.v);
      placed.push({ e, k: to.k });
    }
  }
  const see = shown(next, was, now);
  for (const { e, k } of placed) if (!see(k)) {
    set(k, null);
    rest.push(e);
  }
  for (const [k, v] of Object.entries(fresh)) {
    if (k.startsWith('link.') && f[k] === undefined) put[k] = v;
    // Початкове значення дістають лише нові поля: наявне могли залишити порожнім навмисно.
    if (k.startsWith('v.') && !was.has(k.split('.')[3].split('_')[0])) {
      put[k] = v;
      put[`pre.${k.split('.')[3]}`] = true;
    }
    if (k.startsWith('rep.') && !Object.keys(f).some((x) => x.startsWith('rep.') && f[x] != null)) put[k] = v;
  }
  // Незмінене не записуємо: історія й обмін лишаються короткими.
  for (const k of Object.keys(put)) if (k !== 'body' && put[k] === f[k]) delete put[k];
  if (rest.length || f[shelf]) put[shelf] = rest.length ? rest : null;
  const name = (e: Entry): string => {
    const id = e.f?.id ?? e.k.split('.')[2];
    const h = was.get(id) ?? now.get(id);
    const s = h?.s ?? mixed(f.body as Body).steps.flatMap((x) => x.s).find((x) => x.id === id && isPicked(x));
    return e.f?.n.trim() || h?.f.n.trim() || s?.t || 'поле без назви';
  };
  return { put, lost: [...new Set(rest.filter((e) => !kept.includes(e)).map(name))] };
}
