/**
 * Людей позначено кодом виду NULL-ABC, а не іменем. Код зберігається в записі людини; усюди, де людину вказано
 * посиланням, він оновлюється сам, а записаний текстом замінюється під час зміни коду.
 */
import { useState } from 'preact/hooks';
import { all, ENTITY_LIST, get, me, save, setLocal, type Rec } from './store.ts';
import type { Fields } from './model.ts';
import { Btn } from './ui.tsx';

const PREFIX = 'NULL-';
const CODE = /^NULL-[\p{L}\p{N}]{3}$/u;
export const isCode = (name: unknown): boolean => typeof name === 'string' && CODE.test(name);
/** Три символи з введеного; повний код можна ввести або вставити цілком. */
export const tidy = (t: string): string => [...t.toUpperCase().replace(/^\s*NULL-?/, '').replace(/[^\p{L}\p{N}]/gu, '')].slice(0, 3).join('');
export const codeOf = (t: string): string => PREFIX + tidy(t);
export const tail = (name: unknown): string => (isCode(name) ? (name as string).slice(PREFIX.length) : '');
/** Чому такий код не можна зберегти; порожньо, якщо можна. */
export const badCode = (t: string, except = ''): string =>
  [...tidy(t)].length < 3 ? 'ID: 3 символи, літери або цифри.' : all('person').some((p) => p.id !== except && p.f.name === codeOf(t)) ? `${codeOf(t)} уже має інша людина.` : '';

export async function addPerson(code: string, use = false, more: Fields = {}): Promise<string> {
  const id = crypto.randomUUID();
  if (use) await setLocal('me', id);
  await save('person', id, { name: codeOf(code), at: Date.now(), ...more });
  return id;
}

/** Замінює старий підпис у тексті. Одне слово, як-от лише ім'я, збігалося б із чужим текстом, тому його міняємо лише в полі, де більше нічого немає. */
const swapper = (old: string, now: string) => {
  const inside = /\s/.test(old) || isCode(old) ? new RegExp(`(?<![\\p{L}\\p{N}])${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu') : null;
  const go = (v: any): any => {
    if (typeof v === 'string') return v === old ? now : inside && !v.startsWith('data:') ? v.replace(inside, () => now) : v;
    if (Array.isArray(v)) return v.map(go);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x)])) : v;
  };
  return go;
};

/** Змінює код людини й усі місця, де її записано текстом: підписи протоколів, зафіксовані дані, поля. */
export async function setCode(p: Rec, code: string): Promise<void> {
  const now = codeOf(code);
  const old = String(p.f.name ?? '').trim();
  const swap = old ? swapper(old, now) : (v: any) => v;
  for (const e of ENTITY_LIST) {
    if (e === 'person') continue;
    for (const r of all(e)) {
      const f: Fields = {};
      for (const [k, x] of Object.entries(r.view.fields)) {
        // Поле з незалежними змінами спершу має узгодити людина.
        if (x.conflict || x.value == null) continue;
        const v = x.value as any;
        const next = k.startsWith('sign.') && v.by === p.id ? { ...v, name: now } : swap(v);
        if (JSON.stringify(next) !== JSON.stringify(v)) f[k] = next;
      }
      if (Object.keys(f).length) await save(e, r.id, f);
    }
  }
  // Останнім: якщо застосунок закриють раніше, заміну можна повторити з початку.
  await save('person', p.id, { name: now });
}

/** Поле коду: початок NULL- сталий, вводять лише три символи. */
export function CodeField({ name = 'Ваш ID', value, onInput, note, auto }: { name?: string; value: string; onInput: (v: string) => void; note?: string; auto?: boolean }) {
  return (
    <label class="n-f"><span>{name}</span>
      <span class="x-id"><b aria-hidden="true">{PREFIX}</b><input type="text" autocomplete="off" autocapitalize="characters" spellcheck={false} autofocus={auto} aria-label={name} value={value} onInput={(e) => { const v = tidy(e.currentTarget.value); e.currentTarget.value = v; onInput(v); }} /></span>
      {note && <small>{note}</small>}</label>
  );
}
export const Avatar = ({ p }: { p: Rec | null }) => <i class="a-av" data-id={isCode(p?.f.name) ? 'yes' : undefined} aria-hidden="true">{tail(p?.f.name) || '?'}</i>;

/** Зміна коду в налаштуваннях і під час першого запуску після оновлення. */
export function EditCode({ p, name, onDone, onCancel }: { p: Rec; name?: string; onDone?: () => void; onCancel?: () => void }) {
  const [t, set] = useState(tail(p.f.name));
  const [busy, setBusy] = useState(false);
  const bad = badCode(t, p.id);
  const same = codeOf(t) === p.f.name;
  return (
    <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (bad || busy) return; if (same) return onDone?.(); setBusy(true); void setCode(get('person', p.id)!, t).finally(() => { setBusy(false); onDone?.(); }); }}>
      <CodeField name={name} value={t} onInput={set} note="3 символи: літери або цифри. ID оновиться в усіх записах і протоколах." />
      <div class="a-cs"><button type="submit" class="a-b" disabled={!!bad || busy}>{busy ? 'Оновлюю записи…' : 'Зберегти'}</button>{onCancel && <Btn second onClick={onCancel}>Скасувати</Btn>}</div>
      {bad && [...t].length === 3 && <p role="status" class="n-e">{bad}</p>}
    </form>
  );
}
export const needsCode = (): boolean => !!me() && !isCode(me()!.f.name);
