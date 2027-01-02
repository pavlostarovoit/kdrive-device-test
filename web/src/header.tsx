/** Хедер на ноутбуці: пошук, база, сповіщення й людина. Розділи із записами стоять у бічному меню. */
import { useState } from 'preact/hooks';
import { getLocal, guest, live, me, setLocal, syncState } from './store.ts';
import { byOrder } from './domain.ts';
import { hasPin } from './pin.ts';
import { FileOut, FileState, GuestOut } from './exchange.tsx';
import { Avatar } from './person.tsx';
import { Leave, profileRows } from './profile.tsx';
import { News } from './news.tsx';
import { Logo } from './start.tsx';
import { ACT } from './icons.ts';
import { Chips, Drop, go, Icon, ICONS } from './ui.tsx';
import { NoteList, unread, type Notes } from './notices.tsx';
import type { Inbox } from './tasks.tsx';

type Row = [path: string, name: string, icon: string];
/** Будова бази. Той самий перелік стоїть у меню хедера, у бічному меню й на сторінці «База» телефона, а назва пункту є заголовком його сторінки. */
export const BASE: [title: string, rows: Row[]][] = [
  ['Збереження й обмін', [
    ['/file', 'Файл бази', ICONS.base],
    ['/file/devices', 'Пристрої', ICONS.devices],
    ['/file/log', 'Журнал змін', ICONS.history],
  ]],
  ['Шаблони й типи', [
    ['/setup/tpls', 'Шаблони', ICONS.tpls],
    ['/setup/types', 'Типи виробів', ICONS.setup],
    ['/setup/works', 'Типи робіт', ICONS.works],
    ['/setup/codes', 'Номери', ICONS.codes],
    ['/setup/a4', 'Документ А4', ICONS.print],
  ]],
  ['Доступ', [
    ['/people', 'Люди й доступи', ICONS.people],
    ['/file/pass', 'Пароль бази', ICONS.lock],
  ]],
  ['', [['/file/labs', 'Експериментальне', ICONS.labs]]],
];
const ROWS = BASE.flatMap(([, rows]) => rows);
/** Людина з доступом до окремих записів має з усього цього лише свій файл. */
export const baseRows = (): typeof BASE => (guest() ? [['', [ROWS[0]]]] : BASE);
/** Який пункт бази відкрито; порожньо, якщо сторінка до бази не належить. */
export const baseAt = (page: string, id: string): string => {
  if (page === 'tpls') return '/setup/tpls';
  if (!['file', 'setup', 'people'].includes(page)) return '';
  const p = `/${page}/${id}`;
  return ROWS.some(([x]) => x === p) ? p : page === 'setup' ? '/setup/tpls' : `/${page}`;
};
export const baseName = (at: string): string => ROWS.find(([p]) => p === at)?.[1] ?? '';

/** Стан файлу бази одним рядком: видно з будь-якої сторінки. */
export function fileNote(box: Inbox): [string, string] {
  if (box.n.sync) return [`Не збережено: ${box.n.sync}`, box.lateSync ? 'bad' : 'warn'];
  return [guest() || syncState().saved ? 'Усе збережено' : 'Ще не зберігали', ''];
}

/** База на телефоні: те саме, що в меню хедера на ноутбуці. */
export const BaseHome = () => (
  <>
    <div class="a-hd"><div class="a-tt"><h1>База</h1></div></div>
    <div class="a-box a-pad"><FileState /><FileOut primary /></div>
    {BASE.map(([title, rows]) => (
      <section class="x-idx" key={title} aria-label={title || undefined}>{title && <h2>{title}</h2>}<div class="a-box">{rows.map(([path, name, icon]) => (
        <button type="button" class="a-row x-mr" key={path} onClick={() => go(path)}><Icon d={icon} size={24} /><span class="a-rt"><strong>{name}</strong></span></button>
      ))}</div></section>
    ))}
  </>
);

/** Меню бази: зберегти файл можна, не покидаючи сторінки; нижче все, що діє для всіх, хто працює з базою. */
function BaseMenu({ box, at }: { box: Inbox; at: string }) {
  const [note, tone] = fileNote(box);
  return (
    <Drop id="base-menu" kind="x-hb" on={!!at} face={<><Icon d={ICONS.base} /><span>База</span><small data-t={tone}>{note}</small><Icon d={ACT.fold} size={18} /></>}>
      {(close) => (
        <>
          <div class="x-pan-s">{guest() ? <GuestOut /> : <><FileState /><FileOut primary /></>}</div>
          {baseRows().map(([title, rows]) => (
            <section key={title} aria-label={title || undefined}>{title && <h2>{title}</h2>}{rows.map(([path, name, icon]) => (
              <button type="button" key={path} aria-current={path === at ? 'page' : undefined} onClick={() => { close(); go(path); }}><Icon d={icon} />{name}</button>
            ))}</section>
          ))}
        </>
      )}
    </Drop>
  );
}

function Bell({ notes, onReadApp }: { notes: Notes; onReadApp: () => void }) {
  const n = unread(notes);
  return (
    <Drop id="notes" kind="x-hi" pan="x-notes" label={n ? `Сповіщення, непрочитаних: ${n}` : 'Сповіщення'} hint="Сповіщення" face={<><Icon d={ICONS.bell} />{n > 0 && <b class="a-n">{n > 99 ? '99+' : n}</b>}</>}>
      {(close) => <NoteList notes={notes} onGo={close} onReadApp={onReadApp} />}
    </Drop>
  );
}

/** Меню людини: пункти ті самі й у тому самому порядку, що й секції на сторінці профілю. */
function Mine({ at, onLock, onExit }: { at: string; onLock: () => void; onExit: () => void }) {
  const [act, setAct] = useState<'' | 'out' | 'news'>('');
  const p = me();
  const people = guest() ? [] : live('person').filter((x) => !x.f.guest).sort(byOrder);
  return (
    <>
      <Drop id="my-menu" kind="x-hb" hint="Профіль" on={at === 'profile'} pan="x-my" face={<><Avatar p={p} /><span>{p?.f.name ?? 'Профіль'}</span><Icon d={ACT.fold} size={18} /></>}>
        {(close) => {
          const row = (name: string, icon: string, run: () => void) => <button type="button" key={name} onClick={() => { close(); run(); }}><Icon d={icon} />{name}</button>;
          return (
            <>
              <div class="x-pan-s"><div class="x-who"><Avatar p={p} /><div class="a-rt"><strong>{p?.f.name ?? 'Людину не вибрано'}</strong><span>Працює на цьому пристрої</span></div></div>
                {people.length > 1 && <Chips label="Хто зараз працює" value={p?.id ?? ''} opts={people.map((x) => ({ v: x.id, name: x.f.name }))} onPick={(id) => void setLocal('me', id)} />}</div>
              <section aria-label="Профіль">{profileRows().map(([k, name, icon]) => row(name, icon, () => go(`/profile/${k}`)))}</section>
              <section>{row('Що нового', ICONS.fresh, () => setAct('news'))}{hasPin() && row('Заблокувати', ICONS.lock, onLock)}{row('Вийти', ICONS.out, () => setAct('out'))}</section>
            </>
          );
        }}
      </Drop>
      {act === 'out' && <Leave onExit={onExit} onClose={() => setAct('')} />}
      {act === 'news' && <News onClose={() => setAct('')} />}
    </>
  );
}

/** `at` — відкритий пункт бази або «profile», якщо відкрито профіль. */
export function Header({ box, notes, at, onSeek, onLock, onExit, onReadApp }: { box: Inbox; notes: Notes; at: string; onSeek: () => void; onLock: () => void; onExit: () => void; onReadApp: () => void }) {
  const fold = getLocal('fold', false);
  return (
    <header class="x-hdr">
      <div><button type="button" class="x-hi x-fo" aria-label={fold ? 'Розгорнути меню' : 'Згорнути меню'} title={fold ? 'Розгорнути меню' : 'Згорнути меню'} aria-expanded={!fold} onClick={() => void setLocal('fold', !fold)}><Icon d={ICONS.fold} /></button>
        <button type="button" class="a-home" aria-label="LIMS, на сторінку «Завдання»" onClick={() => go('/today')}><Logo /><strong>LIMS</strong></button></div>
      <button type="button" class="x-find" onClick={onSeek}><Icon d={ICONS.find} /><span>Знайти запис у всій базі</span><kbd>/</kbd></button>
      <div><BaseMenu box={box} at={at === 'profile' ? '' : at} /><Bell notes={notes} onReadApp={onReadApp} /><Mine at={at} onLock={onLock} onExit={onExit} /></div>
    </header>
  );
}
