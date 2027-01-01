import '@fontsource-variable/ibm-plex-sans/wght.css';
import './app.css';
import './build.css';
import './sheet.css';
import './extra.css';
import { Component, render, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { canEdit, every, find, get, getLocal, guest, isOpen, me, openStore, setLocal, syncState, useStore } from './store.ts';
import { protoName, titleOf } from './domain.ts';
import { hasPin, lockAfter } from './pin.ts';
import { drop, listen, reload as resetRuns, ringing } from './clock.ts';
import { Btn, go, Icon, ICONS, pathOf } from './ui.tsx';
import { ItemForm, ItemPage, List, LISTS, ThingForm, ThingPage } from './records.tsx';
import { Clock } from './clockface.tsx';
import type { Thing } from './model.ts';
import { ProtoForm, ProtoPage } from './proto.tsx';
import { TemplateForm, TemplatePage } from './build.tsx';
import { CmpForm, CmpPage } from './cmp.tsx';
import { Tasks, useInbox, type Inbox } from './tasks.tsx';
import { Conflict } from './conflict.tsx';
import { BasePage } from './exchange.tsx';
import { People } from './people.tsx';
import { Profile } from './profile.tsx';
import { Seek } from './seek.tsx';
import { markSeen, News, unseen } from './news.tsx';
import { Setup } from './setup.tsx';
import { AskCode, Locked, Logo, Start } from './start.tsx';
import { Avatar, needsCode } from './person.tsx';
import { useIncoming } from './incoming.ts';
import { Unlocked } from './lock.ts';

/** Адреси попередньої будови: збережені закладки й давніші посилання відкриваються на новому місці. */
const MOVED: Record<string, string> = {
  '/today/sync': '/file', '/today/todo': '/today', '/tpls': '/setup/tpls', '/settings': '/setup', '/settings/tpls': '/setup/tpls', '/settings/types': '/setup/types', '/settings/works': '/setup/types', '/settings/codes': '/setup/codes',
  '/settings/people': '/people', '/settings/access': '/people', '/settings/safety': '/file/pass', '/settings/alerts': '/today', '/settings/time': '/profile',
};
const parse = () => {
  const [asked, q] = location.hash.replace(/^#/, '').split('?');
  const path = MOVED[asked] ?? asked;
  const [page = 'today', id = '', act = ''] = path.split('/').filter(Boolean);
  return { page, id, act, query: new URLSearchParams(q ?? ''), key: location.hash };
};
const useMedia = (q: string) => {
  const [on, set] = useState(matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const l = () => set(m.matches);
    m.addEventListener('change', l);
    return () => m.removeEventListener('change', l);
  }, [q]);
  return on;
};

const NAV: Record<string, [string, string]> = {
  today: ['Завдання', ICONS.tasks], items: ['Вироби', ICONS.items], protos: ['Протоколи', ICONS.protos], draws: ['Креслення', ICONS.draws], lots: ['Матеріали', ICONS.lots], tools: ['Обладнання', ICONS.tools], cmp: ['Порівняння', ICONS.cmp], file: ['База', ICONS.base], setup: ['Шаблони й типи', ICONS.setup], people: ['Люди й доступи', ICONS.people],
};
/** Робота: що зробити, протоколи й порівняння за ними. */
const WORK = ['today', 'protos', 'cmp'];
/** Те, з чого й на чому роблять: рівні між собою розділи, жоден не головний. */
const STOCK = ['items', 'lots', 'tools', 'draws'];
/** Розділи, які на телефоні відкриваються зі сторінки «Ще». */
const UNDER = ['draws', 'lots', 'tools', 'cmp', 'file', 'setup', 'people', 'profile'];

/** Сторінка на рівень вище за будовою застосунку, а не за історією переглядів; null — розділ верхнього рівня. */
function parentPage(page: string, id: string, act: string, wide: boolean): [path: string, name: string] | null {
  if (page === 'conflict') return ['/today', NAV.today[0]];
  if (page === 'people' && id) return ['/people', NAV.people[0]];
  if (id && page in LISTS) {
    const r = find(id);
    // Чернетку зі списку відкривають одразу у формі, тож сторінки між ними немає.
    return act && r && !r.f.draft ? [pathOf(r), titleOf(r)] : [page === 'tpls' ? '/setup/tpls' : `/${page}`, LISTS[page].title];
  }
  return !wide && UNDER.includes(page) ? ['/more', 'Ще'] : null;
}

/** Помилка на одній сторінці не закриває решту застосунку: меню працює, інша сторінка відкривається. */
class Guard extends Component<{ at: string; children: ComponentChildren }, { bad: boolean }> {
  state = { bad: false };
  componentDidCatch(e: unknown) {
    console.error(e);
    this.setState({ bad: true });
  }
  componentDidUpdate(was: { at: string }) {
    if (this.state.bad && was.at !== this.props.at) this.setState({ bad: false });
  }
  render() {
    if (!this.state.bad) return this.props.children;
    return <><div class="a-hd"><div class="a-tt"><h1>Сторінку не вдалося показати</h1></div></div><p>Дані в базі не змінено. Відкрийте іншу сторінку або повторіть.</p><div class="a-cs"><Btn onClick={() => location.reload()}>Повторити</Btn></div></>;
  }
}

function Shell({ onLock, onExit }: { onLock: () => void; onExit: () => void }) {
  useStore();
  const [r, setR] = useState(parse());
  const wide = useMedia('(min-width: 760px)');
  const box = useInbox();
  const [update, setUpdate] = useState<ServiceWorker | null>(waiting);
  const [news, setNews] = useState(false);
  const [was, setWas] = useState(unseen);
  const [seek, setSeek] = useState(false);
  const install = () => {
    reload = true;
    update?.postMessage('update');
  };
  useEffect(() => {
    const l = () => {
      setR(parse());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', l);
    onWaiting = setUpdate;
    return () => removeEventListener('hashchange', l);
  }, []);
  useEffect(() => {
    // «/» або Ctrl+K відкриває пошук звідусіль, але не під час набору тексту.
    const l = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable]');
      if (document.querySelector('dialog[open]') || !((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)))) return;
      e.preventDefault();
      setSeek(true);
    };
    addEventListener('keydown', l);
    return () => removeEventListener('keydown', l);
  }, []);
  useEffect(() => {
    const n = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (box.n.todo ? n.setAppBadge?.(box.n.todo) : n.clearAppBadge?.())?.catch(() => {});
  }, [box.n.todo]);

  const { page, id, query } = r;
  // Без права редагувати замість форми відкривається сам запис.
  const act = canEdit(id) ? r.act : '';
  const shown = (k: string) => !guest() || (k === 'today' ? true : k !== 'cmp' && every(LISTS[k].e).length > 0);
  const section = page === 'tpls' ? 'setup' : page === 'conflict' ? 'today' : page;
  const badge = box.n.todo > 0 && <span class="a-n" aria-label={`Чекають на вас: ${box.n.todo}`}>{box.n.todo > 99 ? '99+' : box.n.todo}</span>;
  // Підказка з назвою потрібна лише там, де самої назви не видно.
  const hint = (t: string) => (wide && getLocal('fold', false) ? t : undefined);
  const nav = (k: string) => <button type="button" key={k} title={hint(NAV[k][0])} aria-current={section === k ? 'page' : undefined} onClick={() => go(`/${k}`)}><Icon d={NAV[k][1]} /><span>{NAV[k][0]}</span>{k === 'today' && badge}</button>;
  const name = me()?.f.name ?? '';
  const profile = <Profile onLock={onLock} onExit={onExit} />;
  const body = page === 'file' ? <BasePage tab={id} />
    : page === 'profile' || (guest() && ['setup', 'people'].includes(page)) ? profile
    : page === 'setup' ? <Setup tab={id} wide={wide} />
    : page === 'people' ? <People key={id} id={id} />
      : page === 'more' ? <More box={box} onLock={onLock} onSeek={() => setSeek(true)} />
        : page === 'conflict' ? <Conflict id={id} />
          : !(page in LISTS) ? <Tasks box={box} wide={wide} tab={id} onSeek={() => setSeek(true)} />
            : !id ? <List key={page} page={page} wide={wide} />
              : page === 'items' ? (act ? <ItemForm key={id} id={id} query={query} /> : <ItemPage key={id} id={id} />)
                : page === 'protos' ? (act ? <ProtoForm key={id} id={id} query={query} /> : <ProtoPage key={r.key} id={id} query={query} />)
                  : page === 'tpls' ? (act ? <TemplateForm key={id} id={id} query={query} /> : <TemplatePage key={id} id={id} />)
                    : page === 'cmp' ? (act ? <CmpForm key={id} id={id} /> : <CmpPage key={id} id={id} />)
                      : (act ? <ThingForm key={id} e={LISTS[page].e as Thing} id={id} query={query} /> : <ThingPage key={id} e={LISTS[page].e as Thing} id={id} />);
  const up = parentPage(page, id, act, wide);
  return (
    <div class="a"><div class="a-fr"><div class="a-mid">
      {wide && (
        <nav class="a-side" aria-label="Розділи">
          <div class="a-lg"><button type="button" class="a-home" aria-label="LIMS, на сторінку «Завдання»" onClick={() => go('/today')}><Logo /><strong>LIMS</strong></button>
            <label class="a-tg" title="Згорнути або розгорнути меню"><input type="checkbox" aria-label="Згорнути меню" checked={getLocal('fold', false)} onChange={(e) => void setLocal('fold', e.currentTarget.checked)} /><Icon d={ICONS.fold} /></label></div>
          <button type="button" class="x-find" title={hint('Знайти запис')} onClick={() => setSeek(true)}><Icon d={ICONS.find} /><span>Знайти запис</span><kbd>/</kbd></button>
          {WORK.filter(shown).map(nav)}
          {STOCK.some(shown) && <hr class="a-hr a-h2" />}{STOCK.filter(shown).map(nav)}<hr class="a-hr" />
          <button type="button" class="a-me" title={hint(`${NAV.file[0]}. ${fileNote(box)[0]}`)} aria-current={section === 'file' ? 'page' : undefined} onClick={() => go('/file')}><Icon d={NAV.file[1]} /><span class="a-who">{NAV.file[0]}<small data-t={fileNote(box)[1]}>{fileNote(box)[0]}</small></span>{fileNote(box)[1] && <i class="x-dot" data-t={fileNote(box)[1]} />}</button>
          {!guest() && <div class="a-kids" role="group" aria-label="Спільне в базі">{['setup', 'people'].map(nav)}</div>}
          <hr class="a-hr a-h2" />
          <div class="x-meb"><button type="button" class="a-me" title={hint(`${name}, профіль`)} aria-current={section === 'profile' ? 'page' : undefined} onClick={() => go('/profile')}><Avatar p={me()} /><span class="a-who">{name}<small>Профіль</small></span></button>
            {hasPin() && <button type="button" class="x-lockb" title="Заблокувати" aria-label="Заблокувати" onClick={onLock}><Icon d={ICONS.lock} /></button>}</div>
          <Clock />
        </nav>
      )}
      <div class="a-body">
        {update ? <div class="x-new"><p>Є нова версія застосунку.</p><div class="a-cs"><Btn second onClick={() => setNews(true)}>Що нового</Btn><Btn onClick={install}>Оновити</Btn></div></div>
          : was && <div class="x-new"><p>Застосунок оновлено до версії {__BUILD__}.</p><div class="a-cs"><Btn second onClick={() => setNews(true)}>Що нового</Btn><button type="button" class="a-lk" onClick={() => { setWas(null); void markSeen(); }}>Закрити</button></div></div>}
        {news && <News since={update ? __BUILD__ : was ?? undefined} fresh={!!update} onUpdate={update ? install : undefined} onClose={() => { setNews(false); if (!update) { setWas(null); void markSeen(); } }} />}
        {box.lateSync && page !== 'file' && <div class="x-new"><p>Зміни давно не зберігали у файл.</p><button type="button" class="a-lk" onClick={() => go('/file')}>Зберегти</button></div>}
        {up && <div class="a-top" style={{ borderBottom: 0, justifyContent: 'flex-start' }}><button type="button" class="a-lk" onClick={() => go(up[0])}>‹ {up[1]}</button></div>}
        <main class="a-main"><Guard at={r.key}>{body}</Guard></main>
      </div>
    </div>
      {!wide && (
        <nav class="a-tabs" aria-label="Розділи">
          {['today', 'protos', 'items'].filter(shown).map(nav)}
          <button type="button" aria-current={section === 'more' || UNDER.includes(section) ? 'page' : undefined} onClick={() => go('/more')}><Icon d={ICONS.more} /><span>Ще</span></button>
        </nav>
      )}
      {seek && <Seek onClose={() => setSeek(false)} />}
    </div></div>
  );
}

/** Стан файлу бази одним рядком: видно з будь-якої сторінки. */
function fileNote(box: Inbox): [string, string] {
  if (box.n.sync) return [`Не збережено: ${box.n.sync}`, box.lateSync ? 'bad' : 'warn'];
  return [guest() || syncState().saved ? 'Усе збережено' : 'Ще не зберігали', ''];
}

const MoreRow = ({ k, note, tone }: { k: string; note?: string; tone?: string }) => <button type="button" class="a-row x-mr" onClick={() => go(`/${k}`)}><Icon d={NAV[k][1]} size={24} /><span class="a-rt"><strong>{NAV[k][0]}</strong>{note && <span data-t={tone}>{note}</span>}</span></button>;
/** Решта розділів на телефоні. Профіль — окрема картка вгорі: це людина й пристрій, а не розділ бази. */
function More({ box, onLock, onSeek }: { box: Inbox; onLock: () => void; onSeek: () => void }) {
  const g = guest();
  const recs = ['lots', 'tools', 'draws'].filter((k) => !g || every(LISTS[k].e).length > 0);
  const [note, tone] = fileNote(box);
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>Ще</h1></div></div>
      <div class="x-mine"><button type="button" onClick={() => go('/profile')}><Avatar p={me()} /><span class="a-rt"><strong>{me()?.f.name ?? 'Людину не вибрано'}</strong><span>Профіль і цей пристрій</span></span></button>
        {hasPin() && <button type="button" class="x-lockb" aria-label="Заблокувати" title="Заблокувати" onClick={onLock}><Icon d={ICONS.lock} size={24} /></button>}</div>
      <button type="button" class="x-find" onClick={onSeek}><Icon d={ICONS.find} /><span>Знайти запис</span></button>
      {(recs.length > 0 || !g) && <section class="x-idx"><h2>Записи</h2><div class="a-box">{[...recs, ...(g ? [] : ['cmp'])].map((k) => <MoreRow key={k} k={k} />)}</div></section>}
      <section class="x-idx"><h2>Спільне для всіх</h2><div class="a-box"><MoreRow k="file" note={note} tone={tone} />{!g && ['setup', 'people'].map((k) => <MoreRow key={k} k={k} />)}</div></section>
      <Clock />
    </>
  );
}

/** Час таймера вийшов: видно на будь-якій сторінці, а на екрані блокування — без назви поля. */
function Alarm({ locked }: { locked?: boolean }) {
  const [, draw] = useState(0);
  useEffect(() => listen(() => draw((n) => n + 1)), []);
  const list = ringing();
  if (!list.length) return null;
  return (
    <div class="a"><div class="x-alarm" role="alert">{list.map((r) => {
      const p = get('proto', r.rec);
      return (
        <div key={r.rec + r.k}><p>Час вийшов{!locked && `: ${r.name}${p ? `, ${protoName(p)}` : ''}`}</p>
          <div class="a-cs"><Btn onClick={() => drop(r)}>Вимкнути сигнал</Btn>{!locked && p && !location.hash.includes(p.id) && <Btn second onClick={() => { drop(r); go(pathOf(p)); }}>Відкрити протокол</Btn>}</div></div>
      );
    })}</div></div>
  );
}

function App() {
  useStore();
  const [state, set] = useState<'wait' | 'start' | 'who' | 'locked' | 'open' | 'fail'>('wait');
  // Екран блокування лежить поверх застосунку: відкрита форма й фото з камери не губляться.
  const [locked, setLocked] = useState(false);
  // Відкрите вікно (галерея, обрізання фото) блокувало б і екран PIN-коду, тому на час блокування його закрито.
  useLayoutEffect(() => {
    if (!locked) return;
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
    open.forEach((d) => d.close());
    return () => open.forEach((d) => d.isConnected && d.showModal());
  }, [locked]);
  const enter = () => {
    resetRuns();
    set(!isOpen() ? 'start' : getLocal('locked', false) ? 'locked' : 'open');
    setLocked(false);
  };
  useEffect(() => void openStore().then(() => {
    enter();
    setLocked(isOpen() && hasPin());
  }, () => set('fail')), []);
  useEffect(() => {
    let since = 0;
    let timer = 0;
    const lock = () => hasPin() && setLocked(true);
    const l = () => {
      const after = lockAfter();
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') {
        since = Date.now();
        // Таймер у фоні може не спрацювати, тому час перевіряється ще раз після повернення.
        if (after === 0) lock();
        else if (after > 0) timer = window.setTimeout(lock, after * 1000);
      } else if (since && after >= 0 && Date.now() - since >= after * 1000) lock();
    };
    document.addEventListener('visibilitychange', l);
    return () => document.removeEventListener('visibilitychange', l);
  }, []);
  const files = useIncoming();
  useEffect(() => {
    if (files && state === 'open' && !locked) go('/file');
  }, [files, state, locked]);
  if (state === 'wait') return null;
  if (state === 'fail') return <div class="a"><div class="x-start"><div class="x-card"><h1>База не відкрилася</h1><p>Браузер не дав доступу до сховища. Закрийте приватний режим і відкрийте застосунок знову.</p></div></div></div>;
  if (state === 'start') return <div class="a"><Start onDone={enter} /></div>;
  if (state === 'locked') return <><div class="a"><Locked onDone={enter} /></div><Alarm locked /></>;
  // Бази, створені до появи ID, зберігали ім'я: його замінює сама людина.
  if (needsCode() && !guest() && !locked) return <div class="a"><AskCode /></div>;
  return (
    <>
      <Unlocked.Provider value={!locked}><div hidden={locked}><Shell onLock={() => setLocked(true)} onExit={enter} /></div></Unlocked.Provider>
      {locked && <div class="a"><Locked onDone={() => setLocked(false)} /></div>}
      <Alarm locked={locked} />
    </>
  );
}

// Нова версія чекає, доки її ввімкне людина: сторінка не перезавантажується посеред заповнення.
let waiting: ServiceWorker | null = null;
let onWaiting: (w: ServiceWorker) => void = () => {};
let reload = false;
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    const ready = (w: ServiceWorker | null) => {
      if (w && navigator.serviceWorker.controller) onWaiting((waiting = w));
    };
    ready(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => w.state === 'installed' && ready(w));
    });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => {}));
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => reload && location.reload());
}

render(<App />, document.getElementById('app')!);
