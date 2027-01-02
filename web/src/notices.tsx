/** Сповіщення: що сталося. Те, що треба зробити, стоїть у «Завданнях», а повний перелік змін — у журналі бази. */
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { Who } from './person.tsx';
import { getLocal, guest, me, readAllNews } from './store.ts';
import { clock, day, personName, plural, titleOf, when } from './domain.ts';
import { ACT } from './icons.ts';
import { about, lateRule, mark, visit, type Inbox } from './tasks.tsx';
import type { Piece } from './alerts.ts';
import { Nothing } from './viz.tsx';
import { Chips, Empty, go, Icon, ICONS, KIND_ICON, Link, pathOf } from './ui.tsx';

type Kind = 'late' | 'news' | 'app';
/** `list` — зміни одного дня, зібрані в один запис. */
export interface Note { key: string; kind: Kind; title: string; sub: string; at: number; fresh: boolean; by?: string; /** Ключ людини, чию позначку показати. */ who?: string; /** Сторінка для сповіщення браузера. */ path?: string; go?: () => void; list?: Note[] }
/** Вид сповіщення видно за іконкою. */
const ICON: Record<Kind, [icon: string, name: string]> = { late: [ICONS.clock, 'Нагадування'], news: [ICONS.history, 'Зміна в базі'], app: [ICONS.fresh, 'Застосунок'] };
/** Скільки сповіщень показано; решта змін є в журналі. */
const MAX = 30;
/** Понад стільки змін за день стають одним записом, у розгорнутому видно не більше `OPEN`. */
const LOOSE = 3;
const OPEN = 10;
const HOUR = 3_600_000;
/** Оновлення застосунку на цьому пристрої: яка версія стала й після якої. */
export interface Update { v: string; from: string; at: number }

/** Усі сповіщення одним переліком, найновіші перші. */
export function notesOf(box: Inbox, onApp: (from: string) => void): Note[] {
  const read = getLocal<Record<string, boolean>>('read', {});
  const late = lateRule();
  const out: Omit<Note, 'fresh'>[] = box.over.map((p) => ({ key: `late:${p.id}:${p.f.at}`, kind: 'late', title: `${titleOf(p)} не заповнено`, sub: [about(p), `розпочато ${day(p.f.at)}`].filter(Boolean).join(', '), at: (p.f.at ?? 0) + late.draft * HOUR, path: pathOf(p, '/edit'), go: () => go(pathOf(p, '/edit')) }));
  if (box.lateSync) out.push({ key: `late:sync:${box.oldest}`, kind: 'late', title: 'Базу давно не збережено у файл', sub: `Найдавніша зміна: ${when(box.oldest)}`, at: box.oldest + late.sync * HOUR, path: '/file', go: () => go('/file') });
  for (const u of getLocal<Update[]>('updates', [])) out.push({ key: `app:${u.v}`, kind: 'app', title: `Застосунок оновлено до версії ${u.v}`, sub: 'Що нового', at: u.at, go: () => onApp(u.from) });
  const days = new Map<string, Note[]>();
  for (const x of box.news) {
    // Коментар людини з доступом приймає цей пристрій, але написав його хтось інший.
    if (x.e.own && !(x.quote && x.e.by !== me()?.id)) continue;
    // «Виріб 001: додано» ділиться на назву й дію: назву видно першою.
    const i = x.text.lastIndexOf(': ');
    const did = x.text.slice(i + 2);
    const d = day(x.e.at);
    if (!days.has(d)) days.set(d, []);
    days.get(d)!.push({ key: x.e.key, kind: 'news', title: x.text.slice(0, i), by: personName(x.e.by), who: x.e.by, sub: x.quote ? `«${x.quote}»` : personName(x.e.by) ? did : did[0].toUpperCase() + did.slice(1), at: x.e.at, fresh: x.fresh, go: () => visit(x) });
  }
  const who = (d: Note[]) => [...new Set(d.map((n) => n.by).filter(Boolean))].join(', ');
  return [
    ...out.map((x) => ({ ...x, fresh: !read[x.key] })),
    ...[...days].flatMap(([d, list]): Note[] => (list.length <= LOOSE ? list : [{ key: `day:${d}`, kind: 'news', title: `${plural(list.length, 'зміна', 'зміни', 'змін')} в базі`, sub: who(list), at: list[0].at, fresh: list.some((x) => x.fresh), list }])),
  ].sort((a, b) => b.at - a.at).slice(0, MAX);
}
/** Те, що варто надіслати через браузер: нагадування й чужі зміни. Про версію застосунку досить знати всередині. */
export const piecesOf = (notes: Note[]): Piece[] => notes.filter((x) => x.kind !== 'app').map((x) => ({
  key: x.key, title: x.title, sub: [x.by, x.sub].filter(Boolean).join(', '), fresh: x.fresh, path: x.path ?? '/today',
  plain: x.kind === 'news' ? 'Зміни в базі' : x.path === '/file' ? 'Базу давно не збережено у файл' : 'Є незаповнений протокол',
}));
export const unread = (n: Note[]): number => n.filter((x) => x.fresh).length;
/** Ключі, за якими запис позначають прочитаним. */
const keys = (x: Note): string[] => x.list?.map((y) => y.key) ?? [x.key];

/** Сьогодні досить години, далі потрібен день. */
const ago = (t: number): string => (day(t) === day(Date.now()) ? clock(t) : day(t) === day(Date.now() - 24 * HOUR) ? 'Вчора' : day(t));

/** Уміст панелі на ноутбуці й сторінки на телефоні. `onGo` — закрити панель перед переходом. */
export function NoteList({ notes, onGo = () => {} }: { notes: Note[]; onGo?: () => void }) {
  const [open, setOpen] = useState('');
  const readAll = async () => {
    await readAllNews();
    await mark(notes.filter((x) => x.kind !== 'news').map((x) => x.key), true);
  };
  const to = (path: string) => () => { onGo(); go(path); };
  const row = (x: Note, inside = false) => (
    <div class="x-note" key={x.key} data-new={x.fresh ? 'yes' : undefined} data-kind={x.kind} data-in={inside ? 'yes' : undefined}>
      <button type="button" class="a-row" aria-expanded={x.list ? open === x.key : undefined} onClick={() => {
        if (x.fresh) void mark(keys(x), true);
        if (x.list) return setOpen(open === x.key ? '' : x.key);
        onGo();
        x.go?.();
      }}>{!inside && <span class="x-nk" title={ICON[x.kind][1]}><Icon d={ICON[x.kind][0]} /><span class="a-vh">{ICON[x.kind][1]}: </span></span>}<span class="a-rt"><strong>{x.title}</strong><span>{x.who ? <Who id={x.who} text={x.sub} /> : x.sub}</span></span><time>{inside ? clock(x.at) : ago(x.at)}</time>{x.list && <Icon d={ACT.fold} size={18} />}</button>
      <button type="button" class="x-rd" aria-label={`${x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'}: ${x.title}`} title={x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'} onClick={() => void mark(keys(x), x.fresh)}><i /></button>
    </div>
  );
  return (
    <>
      <div class="x-nh"><h2>Сповіщення</h2>{unread(notes) > 0 && <Link onClick={() => void readAll()}>Прочитати все</Link>}<button type="button" class="b-i" aria-label="Налаштувати сповіщення" title="Налаштувати сповіщення" onClick={to('/profile/notes')}><Icon d={ICONS.gear} size={20} /></button></div>
      <div class="x-feed">{notes.map((x) => (
        <Fragment key={x.key}>{row(x)}{x.list && open === x.key && <div class="x-nin">{x.list.slice(0, OPEN).map((y) => row(y, true))}{x.list.length > OPEN && <Link onClick={to('/file/log')}>Решта в журналі змін</Link>}</div>}</Fragment>
      ))}</div>
      {!notes.length && <Nothing art="bell" title="Сповіщень немає" text="Тут з'являються нагадування, зміни з інших пристроїв і оновлення застосунку." />}
      {!guest() && <div class="x-nb"><Link onClick={to('/file/log')}>Усі зміни в базі</Link></div>}
    </>
  );
}

/** Журнал: хто, що й коли зробив у базі. Прочитане тут не позначають, для цього є сповіщення. */
export function Journal({ box }: { box: Inbox }) {
  const [who, setWho] = useState('');
  const [max, setMax] = useState(50);
  const list = box.news.filter((x) => !who || !x.e.own);
  return (
    <>
      <div class="a-flt"><Chips label="Чиї зміни" value={who} opts={[{ v: '', name: 'Усі' }, { v: 'others', name: 'З інших пристроїв' }]} onPick={setWho} /></div>
      <div class="a-box">
        {list.slice(0, max).map((x) => <button type="button" class="a-row x-log" key={x.e.key} onClick={() => visit(x)}><Icon d={KIND_ICON[x.e.e] ?? ICONS.protos} /><span class="a-rt"><strong>{x.text}</strong>{x.quote && <span class="x-quote">«{x.quote}»</span>}</span><span><Who id={x.e.by} text={when(x.e.at)} /></span></button>)}
        {!list.length && <Empty>Змін ще немає</Empty>}
      </div>
      {(list.length > max || box.older) && <Link onClick={() => { if (list.length <= max) box.older?.(); setMax(max + 100); }}>Показати давніші</Link>}
    </>
  );
}
