/** Сповіщення: що сталося. Те, що треба зробити, стоїть у «Завданнях», а повний перелік змін — у журналі бази. */
import { useEffect, useState } from 'preact/hooks';
import { getLocal, guest, readAllNews } from './store.ts';
import { clock, day, personName, titleOf, when } from './domain.ts';
import { about, mark, visit, type Inbox } from './tasks.tsx';
import { Chips, Empty, go, Icon, ICONS, KIND_ICON, Link, pathOf, PickTabs } from './ui.tsx';
import { Releases } from './news.tsx';

export interface Note { key: string; icon: string; title: string; sub: string; at: number; fresh: boolean; go: () => void }
/** `app` — версія, після якої людина ще не бачила змін; `fresh` — чи про це вже сказано. */
export interface Notes { late: Note[]; news: Note[]; app: { since: string | null; fresh: boolean } }
/** Скільки змін показано одразу; решта є в журналі. */
const MAX = 30;

export function notesOf(box: Inbox, app: Notes['app']): Notes {
  const read = getLocal<Record<string, boolean>>('read', {});
  const late: Note[] = box.over.map((p) => ({ key: `late:${p.id}:${p.f.at}`, icon: ICONS.protos, title: `${titleOf(p)} не заповнено`, sub: about(p), at: p.f.at ?? 0, fresh: true, go: () => go(pathOf(p, '/edit')) }));
  if (box.lateSync) late.unshift({ key: `late:sync:${box.oldest}`, icon: ICONS.base, title: 'Базу давно не збережено у файл', sub: 'Є зміни, яких немає у файлі', at: box.oldest, fresh: true, go: () => go('/file') });
  return {
    late: late.map((x) => ({ ...x, fresh: !read[x.key] })),
    news: box.news.filter((x) => !x.e.own).map((x) => {
      // «Виріб 001: додано» ділиться на назву й дію: назву видно першою.
      const i = x.text.lastIndexOf(': ');
      const did = x.text.slice(i + 2);
      return { key: x.e.key, icon: KIND_ICON[x.e.e] ?? ICONS.protos, title: x.text.slice(0, i), sub: [did[0].toUpperCase() + did.slice(1), personName(x.e.by)].filter(Boolean).join(', '), at: x.e.at, fresh: x.fresh, go: () => visit(x) };
    }),
    app,
  };
}
const count = (list: Note[]): number => list.filter((x) => x.fresh).length;
export const unread = (n: Notes): number => count(n.late) + count(n.news) + +n.app.fresh;

/** Дні, як їх називають: сьогодні, вчора, далі дата. */
const dayName = (t: number): string => (day(t) === day(Date.now()) ? 'Сьогодні' : day(t) === day(Date.now() - 86_400_000) ? 'Вчора' : day(t));

type Tab = 'late' | 'news' | 'app';
/** Уміст панелі на ноутбуці й сторінки на телефоні. `onGo` — закрити панель перед переходом. */
export function NoteList({ notes, onGo = () => {}, onReadApp }: { notes: Notes; onGo?: () => void; onReadApp: () => void }) {
  const tabs: [Tab, string, number][] = [['late', 'Нагадування', count(notes.late)], ...(guest() ? [] : [['news', 'Зміни в базі', count(notes.news)] as [Tab, string, number]]), ['app', 'Оновлення', +notes.app.fresh]];
  // Спершу відкрито ту вкладку, де є непрочитане.
  const [at, setAt] = useState<Tab>(() => tabs.find(([, , n]) => n)?.[0] ?? (notes.late.length || guest() ? 'late' : 'news'));
  const [since] = useState(notes.app.fresh ? notes.app.since : null);
  useEffect(() => { if (at === 'app' && notes.app.fresh) onReadApp(); }, [at]);
  const readAll = async () => {
    await readAllNews();
    await mark(notes.late.map((x) => x.key), true);
    onReadApp();
  };
  const to = (path: string) => () => { onGo(); go(path); };
  const list = at === 'late' ? notes.late : at === 'news' ? notes.news.slice(0, MAX) : [];
  const days = at === 'news' ? [...new Set(list.map((x) => dayName(x.at)))] : [''];
  return (
    <>
      <div class="x-nh"><h2>Сповіщення</h2>{unread(notes) > 0 && <Link onClick={() => void readAll()}>Прочитати все</Link>}<button type="button" class="b-i" aria-label="Налаштувати сповіщення" title="Налаштувати сповіщення" onClick={to('/profile/notes')}><Icon d={ICONS.gear} size={20} /></button></div>
      <PickTabs label="Вид сповіщень" at={at} tabs={tabs} onPick={setAt} />
      {at === 'app' ? <div class="x-nv"><Releases since={since} few /></div> : days.map((d) => (
        <section key={d} aria-label={d || undefined}>{d && <h3>{d}</h3>}{list.filter((x) => !d || dayName(x.at) === d).map((x) => (
          <div class="x-note" key={x.key} data-new={x.fresh ? 'yes' : undefined}>
            <button type="button" class="a-row" onClick={() => { if (x.fresh) void mark([x.key], true); onGo(); x.go(); }}><Icon d={x.icon} /><span class="a-rt"><strong>{x.title}</strong><span>{x.sub}</span></span><time>{d ? clock(x.at) : dayName(x.at)}</time></button>
            <button type="button" class="x-rd" aria-label={`${x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'}: ${x.title}`} title={x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'} onClick={() => void mark([x.key], x.fresh)}><i /></button>
          </div>
        ))}</section>
      ))}
      {at !== 'app' && !list.length && <p class="x-nn">{at === 'late' ? 'Нагадувань немає.' : 'Змін з інших пристроїв ще немає.'}</p>}
      {at === 'news' && <div class="x-nb"><Link onClick={to('/file/log')}>Усі зміни в базі</Link></div>}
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
        {list.slice(0, max).map((x) => <button type="button" class="a-row x-log" key={x.e.key} onClick={() => visit(x)}><Icon d={KIND_ICON[x.e.e] ?? ICONS.protos} /><span class="a-rt"><strong>{x.text}</strong></span><span>{[personName(x.e.by), when(x.e.at)].filter(Boolean).join(', ')}</span></button>)}
        {!list.length && <Empty>Змін ще немає</Empty>}
      </div>
      {(list.length > max || box.older) && <Link onClick={() => { if (list.length <= max) box.older?.(); setMax(max + 100); }}>Показати давніші</Link>}
    </>
  );
}
