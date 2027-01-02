/** Сповіщення: що сталося. Те, що треба зробити, стоїть у «Завданнях», а повний перелік змін — у журналі бази. */
import { useState } from 'preact/hooks';
import { getLocal, guest, readAllNews, setLocal } from './store.ts';
import { day, personName, titleOf, when } from './domain.ts';
import { about, mark, visit, type Inbox } from './tasks.tsx';
import { Chips, Empty, go, Icon, ICONS, KIND_ICON, Link, pathOf } from './ui.tsx';

export interface Note { key: string; icon: string; title: string; sub: string; fresh: boolean; go: () => void }
export type Notes = [title: string, list: Note[]][];
/** Скільки змін показано одразу; решта є в журналі. */
const MAX = 30;

/** `app` — повідомлення самого застосунку. */
export function notesOf(box: Inbox, app: Note[]): Notes {
  const read = getLocal<Record<string, boolean>>('read', {});
  const late: Note[] = box.over.map((p) => ({ key: `late:${p.id}:${p.f.at}`, icon: ICONS.protos, title: `${titleOf(p)} не заповнено`, sub: [about(p), `розпочато ${day(p.f.at)}`].filter(Boolean).join(', '), fresh: true, go: () => go(pathOf(p, '/edit')) }));
  if (box.lateSync) late.unshift({ key: `late:sync:${box.oldest}`, icon: ICONS.base, title: 'Базу давно не збережено у файл', sub: `Найдавніша зміна: ${when(box.oldest)}`, fresh: true, go: () => go('/file') });
  return [
    ['Нагадування', late.map((x) => ({ ...x, fresh: !read[x.key] }))],
    ['Застосунок', app],
    ['Зміни в базі', box.news.filter((x) => !x.e.own).map((x) => ({ key: x.e.key, icon: KIND_ICON[x.e.e] ?? ICONS.protos, title: x.text, sub: [personName(x.e.by), when(x.e.at)].filter(Boolean).join(', '), fresh: x.fresh, go: () => visit(x) }))],
  ];
}
export const unread = (notes: Notes): number => notes.reduce((n, [, list]) => n + list.filter((x) => x.fresh).length, 0);

/** Уміст панелі на ноутбуці й сторінки на телефоні. `onGo` — закрити панель перед переходом. */
export function NoteList({ notes, onGo = () => {}, onReadApp }: { notes: Notes; onGo?: () => void; onReadApp: () => void }) {
  const only = getLocal('unread', false);
  const shown = notes.map(([t, list]) => [t, (only ? list.filter((x) => x.fresh) : list).slice(0, MAX)] as const).filter(([, list]) => list.length);
  const readAll = async () => {
    await readAllNews();
    await mark(notes[0][1].map((x) => x.key), true);
    onReadApp();
  };
  const to = (path: string) => () => { onGo(); go(path); };
  return (
    <>
      <div class="x-nh"><h2>Сповіщення</h2><label class="b-ck"><input type="checkbox" checked={only} onChange={() => void setLocal('unread', !only)} /><span>Лише непрочитані</span></label></div>
      {unread(notes) > 0 && <div class="x-nf"><Link onClick={() => void readAll()}>Позначити все прочитаним</Link></div>}
      {shown.map(([title, list]) => (
        <section key={title} aria-label={title}><h3>{title}</h3>{list.map((x) => (
          <div class="x-note" key={x.key} data-new={x.fresh ? 'yes' : undefined}>
            <button type="button" class="a-row" onClick={() => { if (x.fresh) void mark([x.key], true); onGo(); x.go(); }}><Icon d={x.icon} /><span class="a-rt"><strong>{x.title}</strong><span>{x.sub}</span></span></button>
            {title !== 'Застосунок' && <button type="button" class="x-rd" aria-label={`${x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'}: ${x.title}`} title={x.fresh ? 'Позначити прочитаним' : 'Позначити непрочитаним'} onClick={() => void mark([x.key], x.fresh)}><i /></button>}
          </div>
        ))}</section>
      ))}
      {!shown.length && <p class="x-nn">{only ? 'Непрочитаних сповіщень немає.' : 'Сповіщень немає. Тут з\'являються нагадування й зміни з інших пристроїв.'}</p>}
      <div class="x-nf x-nb">{!guest() && <Link onClick={to('/file/log')}>Усі зміни в базі</Link>}<Link onClick={to('/profile/notes')}>Налаштувати сповіщення</Link></div>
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
