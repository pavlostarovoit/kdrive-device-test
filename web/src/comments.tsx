/**
 * Коментарі до записів. Кожен зберігається окремим полем самого запису (`c.<id>`), тому коментарі з різних пристроїв
 * не суперечать один одному й доступні рівно тим, кому доступний запис.
 */
import { useState } from 'preact/hooks';
import { canEdit, get, guest, me, save, type Rec } from './store.ts';
import { personName, signName, when } from './domain.ts';
import { guests, scope } from './guest.ts';
import { Avatar } from './person.tsx';
import { Ask, Btn, Link, Sec, Text } from './ui.tsx';

export interface Say { t: string; by: string; name: string; at: number; ed?: number }
export const isSay = (k: string): boolean => k.startsWith('c.');
export const commentsOf = (r: Rec): (Say & { k: string })[] =>
  Object.keys(r.f).filter((k) => isSay(k) && typeof r.f[k]?.t === 'string').map((k) => ({ ...(r.f[k] as Say), k })).sort((a, b) => a.at - b.at);

/** Відкриває сторінку на коментарях: викликають одразу після переходу. */
export const toComments = () => setTimeout(() => document.getElementById('comments')?.scrollIntoView({ block: 'center' }), 150);

/** Недописане не зникає, якщо перейти на іншу сторінку. */
const typed = new Map<string, string>();
/** Скільки останніх коментарів видно одразу. */
const LAST = 10;

export function Comments({ r }: { r: Rec }) {
  const [t, put] = useState(typed.get(r.id) ?? '');
  const [edit, setEdit] = useState<{ k: string; t: string } | null>(null);
  const [del, setDel] = useState('');
  const [all, setAll] = useState(false);
  const [bad, setBad] = useState('');
  const list = commentsOf(r);
  const who = me();
  const may = !r.deleted && !!who && canEdit(r.id);
  if (!list.length && !may) return null;
  const set = (v: string) => { typed.set(r.id, v); put(v); };
  const write = (k: string, v: Say | null) => save(r.e, r.id, { [k]: v }).then(() => { setBad(''); return true; }, () => { setBad('Не вдалося зберегти. Повторіть.'); return false; });
  const add = async () => {
    const text = t.trim();
    if (!text) return;
    set('');
    if (!(await write(`c.${crypto.randomUUID()}`, { t: text, by: who!.id, name: who!.f.name, at: Date.now() }))) set(text);
  };
  const change = async () => {
    const x = list.find((y) => y.k === edit!.k);
    const text = edit!.t.trim();
    if (!x || !text) return;
    const { k, ...old } = x;
    if (text === old.t || await write(k, { ...old, t: text, ed: Date.now() })) setEdit(null);
  };
  const send = (run: () => Promise<void>) => (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run(); } };
  const see = may && !guest() ? guests().filter((p) => scope(p).has(r.id)).map((p) => p.f.name) : [];
  const shown = all ? list : list.slice(-LAST);
  return (
    <div class="a-td a-one"><Sec id="comments" title={list.length ? `Коментарі: ${list.length}` : 'Коментарі'}><div class="a-box">
      {shown.length < list.length && <div class="a-pad"><Link onClick={() => setAll(true)}>{`Показати попередні: ${list.length - shown.length}`}</Link></div>}
      {shown.map((x) => {
        const own = may && x.by === who!.id;
        return (
          <article class="x-say" key={x.k}>
            <Avatar p={get('person', x.by)} name={x.name} />
            <div>
              <header><strong>{signName(x)}</strong><time>{when(x.at)}{x.ed ? ', змінено' : ''}</time></header>
              {edit?.k === x.k ? <div onKeyDown={send(change)}><Text name="Текст коментаря" area value={edit.t} onInput={(v) => setEdit({ k: x.k, t: v })} /><div class="a-cs"><Btn second off={!edit.t.trim()} onClick={() => void change()}>Зберегти</Btn><Link onClick={() => setEdit(null)}>Скасувати</Link></div></div>
                : <p class="x-pre">{x.t}</p>}
              {edit?.k !== x.k && (own || (may && !guest())) && <footer>{own && <Link onClick={() => setEdit({ k: x.k, t: x.t })}>Редагувати</Link>}<Link onClick={() => setDel(x.k)}>Видалити</Link></footer>}
            </div>
          </article>
        );
      })}
      {may && <div class="a-pad x-sayf" onKeyDown={send(add)}>
        <Text name="Новий коментар" area value={t} onInput={set} note={see.length ? `Побачать також: ${see.join(', ')}` : undefined} />
        <Btn second off={!t.trim()} onClick={() => void add()}>Додати коментар</Btn>
      </div>}
      {bad && <p role="status" class="n-e a-pad">{bad}</p>}
      {del && <Ask title="Видалити коментар?" text={`${personName(list.find((x) => x.k === del)?.by ?? '') || 'Автор'}: «${(list.find((x) => x.k === del)?.t ?? '').slice(0, 120)}»`} yes="Видалити" onNo={() => setDel('')} onYes={() => { void write(del, null); setDel(''); }} />}
    </div></Sec></div>
  );
}
