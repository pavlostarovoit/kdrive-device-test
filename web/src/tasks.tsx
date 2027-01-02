/** Завдання: що чекає на людину, і окремою вкладкою — що змінилося. Кожен запис названо один раз, поруч дія. */
import { useEffect, useState } from 'preact/hooks';
import { all, canEdit, conflicts, every, events, find, get, getLocal, guest, hasOlder, cmpOn, org, readAllNews, save, setLocal, syncState, useStore, type Event, type Rec } from './store.ts';
import { day, duplicates, personName, plural, progress, protoPlaces, signName, subjectOf, titleOf, when } from './domain.ts';
import { missing, ORG, type Body, type Entity } from './model.ts';
import { Btn, Chips, Empty, go, Icon, ICONS, Link, KIND_ICON, newPath, NewProto, pathOf, RecRow, Sec, Tabs } from './ui.tsx';
import { clashes, unsent } from './guest.ts';

export const LATE = { draft: 24, sync: 24 };
export interface Todo {
  key: string;
  e: Entity;
  title: string;
  sub: string;
  /** Другий рядок: що саме не так або хто й коли заповнив. */
  why?: string;
  act: string;
  bad?: boolean;
  go: () => void;
}
const KIND_NAME: Record<string, string> = { item: 'Виріб', proto: 'Протокол', draw: 'Креслення', lot: 'Матеріал', tool: 'Обладнання', tpl: 'Шаблон', cmp: 'Порівняння' };
const open = (r: Rec) => go(pathOf(r, r.f.draft ? '/edit' : ''));
const about = (p: Rec): string => [p.f.name || p.f.tplName, subjectOf(p.f) && titleOf(subjectOf(p.f)!)].filter(Boolean).join(', ');

/** Журнал подій читається з бази окремо, решту видно з даних у пам'яті. */
export function useInbox() {
  const v = useStore();
  const [ev, setEv] = useState<Event[]>([]);
  useEffect(() => {
    let on = true;
    void events().then((e) => on && setEv(e));
    return () => {
      on = false;
    };
  }, [v]);
  const late = { ...LATE, ...(org().late ?? {}) };
  const mine = all('proto').filter((x) => !x.f.archived && canEdit(x.id));
  const drafts = (['proto', 'item', 'draw', 'lot', 'tool', 'tpl', ...(cmpOn() ? ['cmp'] : [])] as Entity[]).flatMap((e) => all(e).filter((r) => r.f.draft && !r.f.archived).sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0)));
  /** Останній розпочатий протокол: його найімовірніше й відкриють. */
  const first = drafts.find((r) => r.e === 'proto' && !r.f.back);
  const todo: Todo[] = [];
  for (const r of conflicts()) todo.push({ key: `c${r.id}`, e: r.e, title: titleOf(r), sub: 'Різні значення з двох пристроїв', act: 'Узгодити', go: () => go(`/conflict/${r.id}`) });
  // Правки людини з доступом, які суперечать нашим.
  for (const id of new Set(guest() ? [] : clashes().map((c) => c.id))) {
    const r = find(id);
    if (r && !r.deleted) todo.push({ key: `g${id}`, e: r.e, title: titleOf(r), sub: `${personName(clashes().find((c) => c.id === id)!.by)}: інші значення`, act: 'Узгодити', go: () => go(`/conflict/${id}`) });
  }
  for (const r of duplicates()) todo.push({ key: `n${r.id}`, e: r.e, title: titleOf(r), sub: `${KIND_NAME[r.e]}: такий номер має ще один запис`, act: 'Змінити', go: () => go(pathOf(r, r.e === 'proto' && !r.f.draft ? '' : '/edit')) });
  const old = (p: Rec) => Date.now() - (p.f.at ?? 0) > late.draft * 3_600_000;
  for (const p of mine) {
    if (p.f.draft && p.f.back) todo.push({ key: `b${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: `Повернуто: ${p.f.back}`, act: 'Виправити', go: () => open(p) });
    else if (p.f.draft && p !== first && old(p)) todo.push({ key: `d${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: `Не заповнено з ${day(p.f.at)}`, act: 'Заповнити', bad: true, go: () => open(p) });
  }
  const sign: Todo[] = mine.filter((p) => p.f.state === 'filled' || p.f.state === 'checked').map((p) => {
    const s = p.f.state === 'filled' ? p.f['sign.filled'] : p.f['sign.checked'];
    return { key: `s${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: s && `${p.f.state === 'filled' ? 'Заповнено' : 'Перевірено'}: ${signName(s)}, ${day(s.at)}`, act: p.f.state === 'filled' ? 'Перевірити' : 'Затвердити', go: () => open(p) };
  });
  const rest = drafts.filter((r) => r !== first && !(r.e === 'proto' && canEdit(r.id) && (r.f.back || old(r))));
  const read = getLocal<Record<string, boolean>>('read', {});
  const from = getLocal<Record<string, number>>('newsFrom', {});
  const isNew = (e: Event) => !e.own && +e.key.slice(e.key.lastIndexOf(':') + 1) > (from[e.key.slice(0, e.key.lastIndexOf(':'))] ?? 0);
  const news = guest() ? [] : ev.filter((e) => KIND_NAME[e.e]).map((e) => ({ e, text: tell(e), fresh: read[e.key] === undefined ? isNew(e) : !read[e.key] })).filter((x) => x.text);
  const s = syncState();
  const lateSync = !guest() && !!s.oldest && Date.now() - s.oldest > late.sync * 3_600_000;
  const n = { sync: guest() ? new Set(unsent().map((c) => c.id)).size : s.unsaved, todo: todo.length + sign.length, news: news.filter((x) => x.fresh).length };
  const older = hasOlder() ? () => void events(true).then(setEv) : null;
  return { first, late: !!first && old(first), todo, sign, drafts: rest, news, older, n, lateSync };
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
const mark = (keys: string[], to: boolean) => setLocal('read', { ...getLocal('read', {}), ...Object.fromEntries(keys.map((k) => [k, to])) });
const visit = ({ e, fresh }: Inbox['news'][number]) => {
  if (fresh) void mark([e.key], true);
  const r = get(e.e, e.id);
  if (r) go(pathOf(r));
};

const Todos = ({ title, list }: { title: string; list: Todo[] }) => (
  <Sec title={title}><div class="a-box">{list.map((t) => (
    <button type="button" class="a-row" key={t.key} onClick={t.go}><Icon d={KIND_ICON[t.e] ?? ICONS.protos} /><span class="a-rt"><strong>{t.title}</strong>{t.sub && <span>{t.sub}</span>}{t.why && <span data-bad={t.bad ? 'bad' : undefined}>{t.why}</span>}</span><span class="a-lk x-lk">{t.act}</span></button>
  ))}</div></Sec>
);

/** Після якого часу нагадувати. Стоїть поруч із нагадуваннями, а не серед інших налаштувань. */
function Remind({ onDone }: { onDone: () => void }) {
  const late = { ...LATE, ...(org().late ?? {}) };
  const put = (k: 'draft' | 'sync', v: string) => void save('org', ORG, { late: { ...late, [k]: +v } });
  const o = [['4', '4 год'], ['24', '1 доба'], ['72', '3 доби'], ['168', '7 діб']].map(([v, name]) => ({ v, name }));
  return (
    <div class="n-note x-bell" role="group" aria-label="Коли нагадувати">
      <div class="n-f"><span>Протокол не заповнено довше ніж</span><Chips label="Незаповнений протокол" value={String(late.draft)} opts={o} onPick={(v) => put('draft', v)} /></div>
      <div class="n-f"><span>Базу не збережено у файл довше ніж</span><Chips label="Незбережена база" value={String(late.sync)} opts={o} onPick={(v) => put('sync', v)} /></div>
      <p>Діє для всіх, хто працює з базою. Нагадування видно, коли застосунок відкрито: для системних сповіщень потрібен сервер.</p>
      <div class="a-cs"><Btn second onClick={onDone}>Готово</Btn></div>
    </div>
  );
}

export function Tasks({ box, wide, tab, onSeek }: { box: Inbox; wide: boolean; tab: string; onSeek: () => void }) {
  const [bell, setBell] = useState(false);
  const log = tab === 'news' && !guest();
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>Завдання</h1><div class="a-cs">{!wide && <button type="button" class="a-b a-b2 x-cols-b" aria-label="Знайти запис" title="Знайти запис" onClick={onSeek}><Icon d={ICONS.find} size={24} /></button>}{!guest() && <button type="button" class="a-b a-b2 x-cols-b" aria-label="Коли нагадувати" title="Коли нагадувати" aria-expanded={bell} onClick={() => setBell(!bell)}><Icon d={ICONS.gear} size={wide ? 20 : 24} /></button>}{!guest() && <NewProto second={!!box.first} go={() => go(newPath('proto'))} />}</div></div>
        {!guest() && <Tabs label="Завдання й зміни" base="today" at={log ? 'news' : ''} tabs={[['', 'Зробити', box.n.todo, 'bad'], ['news', 'Зміни в базі', box.n.news, 'calm']]} />}</div>
      {bell && <Remind onDone={() => setBell(false)} />}
      {log ? <Log box={box} /> : <ToDo box={box} wide={wide} />}
    </>
  );
}

function ToDo({ box, wide }: { box: Inbox; wide: boolean }) {
  const { first, todo, sign, drafts } = box;
  const left = first?.f.body ? missing(first.f.body as Body, first.f, protoPlaces(first.f)).length : 0;
  const none = !first && !todo.length && !sign.length && !drafts.length;
  // Людина з доступом сама записів не створює: без виданих їй записів починати ні з чого.
  const has = every('item').length > 0 || (!!guest() && (['proto', 'lot', 'tool', 'draw'] as Entity[]).some((e) => every(e).length > 0));
  const main = first || todo.length > 0 || none;
  const more = drafts.length > 0 || sign.length > 0;
  return (
    <>
      {!wide && box.n.sync > 0 && !box.lateSync && <div class="x-strip"><Icon d={ICONS.base} /><span>{plural(box.n.sync, 'запис', 'записи', 'записів')} не збережено у файл</span><Link onClick={() => go('/file')}>Зберегти</Link></div>}
      <div class={main && more ? 'a-td x-two' : 'a-td a-one'}>
        {main && <div class="a-col">
          {first && (
            <Sec title="Продовжити"><div class="a-box a-pad a-hero">
              <div class="a-rt"><strong>{titleOf(first)}</strong><span>{about(first)}</span>{box.late && <span data-bad="bad">Не заповнено з {day(first.f.at)}</span>}</div>
              <p>{progress(first.f, left)}</p>
              <Btn onClick={() => open(first)}>Продовжити заповнення</Btn>
            </div></Sec>
          )}
          {todo.length > 0 && <Todos title="Потребує уваги" list={todo} />}
          {none && <Sec title={has ? 'Усе зроблено' : guest() ? 'Записів ще немає' : 'З чого почати'}><div class="a-box a-pad"><p>{has ? 'Незавершених протоколів і записів немає.' : guest() ? 'Вам ще не надали жодного запису. Коли нададуть, додайте новий файл у розділі «База».' : 'Почніть із виробу: створіть його, а потім додайте протокол за шаблоном.'}</p>{!has && !guest() && <div class="a-cs"><Btn second onClick={() => go(newPath('item'))}>+ Новий виріб</Btn></div>}</div></Sec>}
        </div>}
        {more && <div class="a-col">
          {sign.length > 0 && <Todos title="Перевірити й затвердити" list={sign} />}
          {drafts.length > 0 && <Sec title={first ? 'Інші чернетки' : 'Чернетки'}><div class="a-box">{drafts.map((r) => <RecRow key={r.id} r={r} onClick={() => open(r)} />)}</div></Sec>}
        </div>}
      </div>
    </>
  );
}

/** Повний журнал: хто, що й коли зробив у базі. */
function Log({ box }: { box: Inbox }) {
  const [who, setWho] = useState('');
  const [max, setMax] = useState(50);
  const [menu, setMenu] = useState('');
  const list = box.news.filter((x) => !who || !x.e.own);
  return (
    <>
      <div class="a-flt"><Chips label="Чиї зміни" value={who} opts={[{ v: '', name: 'Усі' }, { v: 'others', name: 'З інших пристроїв' }]} onPick={setWho} />{box.n.news > 0 && <Link onClick={() => void readAllNews()}>Позначити все прочитаним</Link>}</div>
      <div class="a-box">
        {list.slice(0, max).map((x) => {
          const { e, text, fresh } = x;
          const flip = () => {
            void mark([e.key], fresh);
            setMenu('');
          };
          return (
            <div class="a-up" key={e.key} data-new={fresh ? 'yes' : undefined}>
              <button type="button" onClick={() => visit(x)}><Icon d={KIND_ICON[e.e] ?? ICONS.protos} /><span class="a-rt"><strong>{text}</strong><span>{[personName(e.by), when(e.at)].filter(Boolean).join(', ')}</span></span></button>
              {!e.own && <><button type="button" class="a-lk" onClick={flip}>{fresh ? 'Прочитано' : 'Непрочитане'}</button>
                <button type="button" class="a-dots" aria-label={`Дії: ${text}`} aria-expanded={menu === e.key} onClick={() => setMenu(menu === e.key ? '' : e.key)}><Icon d={ICONS.dots} size={24} /></button>
                {menu === e.key && <button type="button" class="a-pop" onClick={flip}>{fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'}</button>}</>}
            </div>
          );
        })}
        {!list.length && <Empty>Змін ще немає</Empty>}
      </div>
      {(list.length > max || box.older) && <Link onClick={() => { if (list.length <= max) box.older?.(); setMax(max + 100); }}>Показати давніші</Link>}
    </>
  );
}
