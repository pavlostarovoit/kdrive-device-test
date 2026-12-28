import { useEffect, useState } from 'preact/hooks';
import { wall } from './time.ts';
import { all, canEdit, conflicts, every, events, find, get, getLocal, guest, org, save, setLocal, syncState, useStore, restore, remove, type Event, type Rec } from './store.ts';
import { day, duplicates, personName, protoPlaces, protoState, ownFields, subjectOf, titleOf, typeName, when, progress } from './domain.ts';
import { mixed, OWN, filled, missing, type Body, type Entity } from './model.ts';
import { Btn, Empty, go, Icon, ICONS, Link, pathOf, RecRow, Sec } from './ui.tsx';
import { Exchange } from './exchange.tsx';
import { clashes, dropClash, unsent } from './guest.ts';

export const LATE = { draft: 24, sync: 24 };
export interface Todo {
  key: string;
  title: string;
  sub: string;
  act: string;
  bad?: boolean;
  go: () => void;
}
const KIND_NAME: Record<string, string> = { item: 'Виріб', proto: 'Протокол', draw: 'Креслення', lot: 'Матеріал', tool: 'Обладнання', tpl: 'Шаблон', cmp: 'Порівняння' };
const open = (r: Rec) => go(pathOf(r, r.f.draft ? '/edit' : ''));

/** Конфлікти читаються з бази окремо, решту видно з даних у пам'яті. */
export function useInbox() {
  const v = useStore();
  const [conf, setConf] = useState<Awaited<ReturnType<typeof conflicts>> | null>(null);
  const [ev, setEv] = useState<Event[]>([]);
  useEffect(() => {
    let on = true;
    void Promise.all([conflicts(), events()]).then(([c, e]) => {
      if (!on) return;
      setConf(c);
      setEv(e);
    });
    return () => {
      on = false;
    };
  }, [v]);
  const late = { ...LATE, ...(org().late ?? {}) };
  const todo: Todo[] = [];
  const by = new Map<string, number>();
  for (const f of conf?.fields ?? []) by.set(f.id, (by.get(f.id) ?? 0) + 1);
  for (const d of conf?.deletions ?? []) by.set(d.id, (by.get(d.id) ?? 0) + 1);
  for (const id of by.keys()) {
    const r = find(id);
    if (r) todo.push({ key: `c${id}`, title: titleOf(r), sub: 'Різні значення з двох пристроїв', act: 'Узгодити', go: () => go(`/conflict/${id}`) });
  }
  for (const r of duplicates()) todo.push({ key: `n${r.id}`, title: titleOf(r), sub: `${KIND_NAME[r.e]}: такий номер має ще один запис`, act: 'Змінити', go: () => go(pathOf(r, r.e === 'proto' && !r.f.draft ? '' : '/edit')) });
  for (const p of all('proto').filter((x) => !x.f.archived && canEdit(x.id))) {
    const it = subjectOf(p.f);
    const of = it ? `, ${titleOf(it)}` : '';
    if (p.f.draft && p.f.back) todo.push({ key: `b${p.id}`, title: titleOf(p), sub: `Повернуто: ${p.f.back}`, act: 'Виправити', go: () => open(p) });
    else if (p.f.draft && Date.now() - (p.f.at ?? 0) > late.draft * 3_600_000) todo.push({ key: `d${p.id}`, title: titleOf(p), sub: `Не заповнено з ${day(p.f.at)}${of}`, act: 'Заповнити', bad: true, go: () => open(p) });
    else if (p.f.state === 'filled' || p.f.state === 'checked') todo.push({ key: `s${p.id}`, title: titleOf(p), sub: `${protoState(p).text}${of}`, act: p.f.state === 'filled' ? 'Перевірити' : 'Затвердити', go: () => open(p) });
  }
  // Правки людини з доступом, які суперечать нашим.
  for (const id of new Set(guest() ? [] : clashes().map((c) => c.id))) {
    const r = find(id);
    if (r && !r.deleted) todo.push({ key: `g${id}`, title: titleOf(r), sub: `${personName(clashes().find((c) => c.id === id)!.by)}: інші значення`, act: 'Узгодити', go: () => go(`/conflict/${id}`) });
  }
  const read = getLocal<Record<string, boolean>>('read', {});
  const news = guest() ? [] : ev.filter((e) => KIND_NAME[e.e]).map((e) => ({ e, text: tell(e), fresh: read[e.key] === undefined ? !e.own : !read[e.key] })).filter((x) => x.text);
  const s = syncState();
  const lateSync = !guest() && !!s.oldest && Date.now() - s.oldest > late.sync * 3_600_000;
  const n = { sync: guest() ? new Set(unsent().map((c) => c.id)).size : s.unsaved, todo: todo.length, news: news.filter((x) => x.fresh).length };
  return { todo, news, n, lateSync, sum: n.sync + n.todo + n.news, tone: n.sync ? 'bad' : n.todo ? '' : 'calm' };
}
export type Inbox = ReturnType<typeof useInbox>;

function tell(e: Event): string {
  const r = get(e.e, e.id);
  if (!r) return '';
  const n = `${KIND_NAME[e.e]} ${titleOf(r)}`;
  if (e.field === '_deleted') return `${n}: ${e.value ? 'видалено' : 'відновлено'}`;
  if (e.field === 'archived') return `${n}: ${e.value ? 'в архіві' : 'повернуто з архіву'}`;
  if (e.field === 'draft') return e.value || e.e === 'proto' ? '' : `${n}: додано`;
  return { filled: `${n}: заповнено`, checked: `${n}: перевірено`, approved: `${n}: затверджено`, cancelled: `${n}: скасовано`, draft: `${n}: повернуто до заповнення` }[e.value as string] ?? '';
}

function News({ box }: { box: Inbox }) {
  const [menu, setMenu] = useState('');
  const mark = (keys: string[], to: boolean) => void setLocal('read', { ...getLocal('read', {}), ...Object.fromEntries(keys.map((k) => [k, to])) });
  const [max, setMax] = useState(50);
  return (
    <Sec title="Усі оновлення" action={box.n.news > 0 && <Link onClick={() => mark(box.news.filter((x) => x.fresh).map((x) => x.e.key), true)}>Позначити всі прочитаними</Link>}>
      <div class="a-box">
        {box.news.slice(0, max).map(({ e, text, fresh }) => {
          const flip = () => {
            mark([e.key], fresh);
            setMenu('');
          };
          return (
            <div class="a-up" key={e.key} data-new={fresh ? 'yes' : undefined}>
              <button type="button" onClick={() => { if (fresh) mark([e.key], true); const r = get(e.e, e.id); if (r) go(pathOf(r)); }}><span class="a-rt"><strong>{text}</strong><span>{[personName(e.by), when(e.at)].filter(Boolean).join(', ')}</span></span></button>
              <button type="button" class="a-lk" onClick={flip}>{fresh ? 'Прочитано' : 'Непрочитане'}</button>
              <button type="button" class="a-dots" aria-label={`Дії: ${text}`} aria-expanded={menu === e.key} onClick={() => setMenu(menu === e.key ? '' : e.key)}><Icon d={ICONS.dots} size={24} /></button>
              {menu === e.key && <button type="button" class="a-pop" onClick={flip}>{fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'}</button>}
            </div>
          );
        })}
        {!box.news.length && <Empty>Оновлень ще немає</Empty>}
      </div>
      {box.news.length > max && <Link onClick={() => setMax(max + 100)}>Показати давніші</Link>}
    </Sec>
  );
}

export function Today({ box, tab }: { box: Inbox; tab: string }) {
  const tabs: [string, string, number, string][] = [['', 'Продовжити', 0, ''], ['todo', 'Потребує дії', box.n.todo, ''], ...(guest() ? [] : [['news', 'Оновлення', box.n.news, 'calm'] as [string, string, number, string]]), ['sync', 'Обмін', box.n.sync, 'bad']];
  const drafts = (['proto', 'item', 'draw', 'lot', 'tool', 'tpl', 'cmp'] as Entity[]).flatMap((e) => all(e).filter((r) => r.f.draft && !r.f.archived).sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0)));
  const first = drafts.find((r) => r.e === 'proto');
  const rest = drafts.filter((r) => r !== first);
  const left = first?.f.body ? missing(first.f.body as Body, first.f, protoPlaces(first.f)).length : 0;
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const date = wall(now).toLocaleDateString('uk-UA', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <div class="a-hd">
        <div class="a-tt"><div><h1>Сьогодні</h1><p>{date[0].toUpperCase() + date.slice(1).replace(' р.', '')}</p></div></div>
        <nav class="a-tb" aria-label="Що показати">{tabs.map(([k, n, c, t]) => <button type="button" key={k} aria-current={tab === k} onClick={() => go(`/today${k && `/${k}`}`)}><span>{n}</span>{c > 0 && <span class="a-n" data-t={t}>{c > 99 ? '99+' : c}</span>}</button>)}</nav>
      </div>
      <div class="a-td a-one">
        {tab === '' && (
          <>
            {first && (
              <section class="a-sec"><div class="a-box a-pad a-hero">
                <RecHead r={first} />
                <p>{progress(first.f, left)}</p>
                <Btn onClick={() => open(first)}>Продовжити заповнення</Btn>
              </div></section>
            )}
            {rest.length > 0 && <Sec title={first ? 'Інші чернетки' : 'Чернетки'}><div class="a-box">{rest.map((r) => <RecRow key={r.id} r={r} onClick={() => open(r)} />)}</div></Sec>}
            {!drafts.length && <Sec title="Незавершених записів немає"><p>{every('item').length ? 'Новий протокол можна почати зі сторінки виробу або в розділі «Протоколи».' : 'Почніть із виробу: створіть його, а потім додайте протокол за шаблоном.'}</p><div class="a-cs"><Btn onClick={() => go(every('item').length ? '/protos' : '/items')}>{every('item').length ? 'Відкрити протоколи' : 'Відкрити вироби'}</Btn></div></Sec>}
          </>
        )}
        {tab === 'todo' && <Sec title="Потребує дії"><div class="a-box">{box.todo.map((t) => <button type="button" class="a-row" key={t.key} onClick={t.go}><span class="a-rt"><strong>{t.title}</strong><span data-bad={t.bad ? 'bad' : undefined}>{t.sub}</span></span><span class="a-lk x-lk">{t.act}</span></button>)}{!box.todo.length && <Empty>Нічого не потребує дії</Empty>}</div></Sec>}
        {tab === 'news' && <News box={box} />}
        {tab === 'sync' && <Exchange />}
      </div>
    </>
  );
}
const RecHead = ({ r }: { r: Rec }) => {
  const it = subjectOf(r.f);
  return <div class="a-rt"><strong>{titleOf(r)}</strong><span>{[r.f.name || r.f.tplName, it && titleOf(it)].filter(Boolean).join(', ')}</span></div>;
};

// ---- узгодження

const NAMES: Record<string, string> = { num: 'Номер', name: 'Назва', type: 'Тип', note: 'Опис', drawing: 'Креслення', rev: 'Ревізія', date: 'Дата', author: 'Розробив(-ла)', files: 'Файли', state: 'Стан', body: 'Кроки й поля', fields: 'Поля шаблону', tpl: 'Шаблон', photos: 'Фото', item: 'Виріб', maker: 'Постачальник', batch: 'Партія', left: 'Кількість', url: 'Посилання', sort: 'Вид', serial: 'Заводський №', draft: 'Чернетка', archived: 'Архів' };
function nameOf(r: Rec, field: string): string {
  if (field.startsWith('v.')) {
    const [, , sec, f] = field.split('.');
    if (sec === OWN.id) return ownFields(r.f).find((x) => x.id === f)?.n ?? 'Поле шаблону';
    for (const st of r.f.body ? mixed(r.f.body as Body).steps : []) for (const s of st.s) {
      const own = s.f.find((x) => x.k && x.k !== 'g' && x.id === sec);
      if (own) return [...new Set([st.t, s.t, own.n, own.f?.find((x) => f.startsWith(x.id))?.n])].filter(Boolean).join(', ');
      if (s.id === sec) return [st.t, s.t, s.f.find((x) => f.startsWith(x.id))?.n].filter(Boolean).join(', ');
    }
  }
  if (field.startsWith('link.')) return `Прив'язка: ${titleOf(find(field.slice(5)) ?? ({ f: {} } as Rec))}`;
  if (field.startsWith('try.')) return 'Спроба таймера';
  if (field.startsWith('tie.')) return 'Прив\'язка поля';
  if (field.startsWith('part.')) return 'Що входить у виріб';
  if (field.startsWith('sign.')) return 'Підпис';
  return NAMES[field] ?? 'Службове поле';
}
function valueOf(field: string, v: any): string {
  if (!filled(v)) return 'Порожньо';
  if (field === 'body') return `${v.steps.length} кр., ${v.steps.map((s: any) => s.t).join(', ')}`;
  if (field === 'type') return typeName(v);
  if (typeof v === 'boolean') return v ? 'Так' : 'Ні';
  if (Array.isArray(v)) return `Записів: ${v.length}`;
  if (typeof v === 'object') return v.name ?? (v.i !== undefined ? titleOf(get('item', v.i) ?? ({ f: { name: 'Не вибрано' } } as unknown as Rec)) : 'Інше значення');
  const r = typeof v === 'string' ? find(v) : null;
  return r ? titleOf(r) : String(v).replace('.', ',');
}

export function Conflict({ id }: { id: string }) {
  useStore();
  const r = find(id);
  if (!r) return <p>Запису немає.</p>;
  const list = Object.entries(r.view.fields).filter(([, f]) => f.conflict);
  const theirs = clashes().filter((c) => c.id === id);
  return (
    <>
      <div class="a-hd"><div><h1>{titleOf(r)}</h1><p>{list.length || theirs.length || r.view.deletionConflict ? 'Поле змінили на двох пристроях незалежно. Виберіть, яке значення лишити.' : 'Усе узгоджено.'}</p></div></div>
      <div class="a-td a-one">
        {r.view.deletionConflict && <Sec title="Запис видалили й водночас змінили"><div class="a-box a-pad"><div class="a-cs"><Btn onClick={() => void restore(r)}>Залишити запис</Btn><Btn second danger onClick={() => void remove(r)}>Видалити</Btn></div></div></Sec>}
        {list.map(([k, f]) => (
          <Sec key={k} title={nameOf(r, k)}><div class="a-box">{f.heads.map((h) => (
            <div class="a-row" key={h.device}><span class="a-rt"><strong>{valueOf(k, h.value)}</strong><span>{[personName(h.by ?? ''), when(parseInt(h.hlc.slice(0, 12), 16))].filter(Boolean).join(', ')}</span></span><Link onClick={() => void save(r.e, r.id, { [k]: h.value }, { [k]: f.version })}>Лишити це</Link></div>
          ))}</div></Sec>
        ))}
        {theirs.map((c) => (
          <Sec key={`g${c.k}`} title={nameOf(r, c.k)}><div class="a-box">
            <div class="a-row"><span class="a-rt"><strong>{valueOf(c.k, r.f[c.k])}</strong><span>Зараз у базі</span></span><Link onClick={() => void dropClash(c)}>Лишити це</Link></div>
            <div class="a-row"><span class="a-rt"><strong>{valueOf(c.k, c.v)}</strong><span>{personName(c.by)}</span></span><Link onClick={() => void save(r.e, r.id, { [c.k]: c.v }, undefined, c.by).then(() => dropClash(c))}>Лишити це</Link></div>
          </div></Sec>
        ))}
        {!list.length && !theirs.length && !r.view.deletionConflict && <Btn onClick={() => go(pathOf(r))}>Відкрити запис</Btn>}
      </div>
    </>
  );
}
