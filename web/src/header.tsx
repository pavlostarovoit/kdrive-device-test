/** Хедер на ноутбуці: пошук, стан бази з її меню й людина. Розділи із записами стоять у бічному меню. */
import { useState } from 'preact/hooks';
import { getLocal, guest, me, setLocal, syncState } from './store.ts';
import { hasPin } from './pin.ts';
import { FileOut, FileState, GuestOut } from './exchange.tsx';
import { Avatar } from './person.tsx';
import { Logo } from './start.tsx';
import { ACT } from './icons.ts';
import { go, Icon, ICONS, useAway } from './ui.tsx';
import type { Inbox } from './tasks.tsx';

/** Стан файлу бази одним рядком: видно з будь-якої сторінки. */
export function fileNote(box: Inbox): [string, string] {
  if (box.n.sync) return [`Не збережено: ${box.n.sync}`, box.lateSync ? 'bad' : 'warn'];
  return [guest() || syncState().saved ? 'Усе збережено' : 'Ще не зберігали', ''];
}

type Row = [path: string, name: string, icon: string, what: string];
const OWNER: [string, Row[]][] = [
  ['Файл бази', [
    ['/file', 'Файл', ICONS.base, 'Незбережені зміни й файли з інших пристроїв'],
    ['/file/devices', 'Пристрої', ICONS.devices, 'З ким уже обмінювалися файлами'],
    ['/file/pass', 'Пароль', ICONS.lock, 'Пароль бази, файл-ключ, ключ відновлення'],
  ]],
  ['Налаштування бази', [
    ['/setup', 'Шаблони й типи', ICONS.setup, 'Також номери й документ А4'],
    ['/people', 'Люди й доступи', ICONS.people, 'Хто працює з базою і що бачить'],
    ['/file/labs', 'Експериментальне', ICONS.labs, 'Функції, які ще доопрацьовуємо'],
  ]],
];
const GUEST: [string, Row[]][] = [['', [['/file', 'Файл', ICONS.base, 'Ваші зміни й нові дані']]]];

/** Меню бази: зберегти файл можна, не покидаючи сторінки; нижче все, що діє для всіх, хто працює з базою. */
function BaseMenu({ box, at }: { box: Inbox; at: string }) {
  const [open, set] = useState(false);
  const ref = useAway(open, () => set(false));
  const [note, tone] = fileNote(box);
  const groups = guest() ? GUEST : OWNER;
  return (
    <div class="x-bm" ref={ref}>
      <button type="button" class="x-hb" aria-expanded={open} aria-controls="base-menu" aria-current={groups.some(([, rows]) => rows.some(([p]) => p === at)) || undefined} onClick={() => set(!open)}>
        <Icon d={ICONS.base} /><span>База</span><small data-t={tone}>{note}</small><Icon d={ACT.fold} size={18} /></button>
      {open && (
        <div class="x-pan" id="base-menu">
          <div class="x-pan-s">{guest() ? <GuestOut /> : <><FileState /><FileOut primary /></>}</div>
          {groups.map(([title, rows]) => (
            <section key={title} aria-label={title || undefined}>{title && <h2>{title}</h2>}{rows.map(([path, name, icon, what]) => (
              <button type="button" key={path} aria-current={path === at ? 'page' : undefined} onClick={() => { set(false); go(path); }}><Icon d={icon} /><span><strong>{name}</strong><span>{what}</span></span></button>
            ))}</section>
          ))}
        </div>
      )}
    </div>
  );
}

/** `at` — адреса відкритої сторінки, за якою видно, чи вона належить базі або профілю. */
export function Header({ box, at, onSeek, onLock }: { box: Inbox; at: string; onSeek: () => void; onLock: () => void }) {
  const fold = getLocal('fold', false);
  return (
    <header class="x-hdr">
      <div><button type="button" class="x-hi x-fo" aria-label={fold ? 'Розгорнути меню' : 'Згорнути меню'} title={fold ? 'Розгорнути меню' : 'Згорнути меню'} aria-expanded={!fold} onClick={() => void setLocal('fold', !fold)}><Icon d={ICONS.fold} /></button>
        <button type="button" class="a-home" aria-label="LIMS, на сторінку «Завдання»" onClick={() => go('/today')}><Logo /><strong>LIMS</strong></button></div>
      <button type="button" class="x-find" onClick={onSeek}><Icon d={ICONS.find} /><span>Знайти запис у всій базі</span><kbd>/</kbd></button>
      <div><BaseMenu box={box} at={at} />
        <button type="button" class="x-hb" title="Профіль" aria-current={at === '/profile' ? 'page' : undefined} onClick={() => go('/profile')}><Avatar p={me()} /><span>{me()?.f.name ?? 'Профіль'}</span></button>
        {hasPin() && <button type="button" class="x-hi" aria-label="Заблокувати" title="Заблокувати" onClick={onLock}><Icon d={ICONS.lock} /></button>}</div>
    </header>
  );
}
