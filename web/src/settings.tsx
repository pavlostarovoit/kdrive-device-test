import type * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { changePassword, MIN_PASSWORD_LENGTH, unlockVault } from '../../core/src/index.ts';
import { addPhoto, CanvasBlocked, codeRule, every, live, me, org, save, setLocal, setVault, syncState, theVault, useStore, wipe, type Rec } from './store.ts';
import { byOrder, initials, types, typeName, works } from './domain.ts';
import { CODE_PARTS, nextNumber, ORG, type Coded, type CodeRule } from './model.ts';
import { checkPin, hasPin, lockAfter, PIN, pinWait, removePin, setPin } from './pin.ts';
import { explain } from './exchange.tsx';
import { Ask, BLOCKED, Btn, Chips, go, Icon, Link, Menu, Sec, Text } from './ui.tsx';
import { addType, addWork, List, useActions } from './records.tsx';
import { addPerson } from './start.tsx';
import { LATE } from './today.tsx';

const setOrg = (f: Record<string, any>) => save('org', ORG, f);
/** Поле налаштувань записується після виходу з нього, а не на кожну літеру. */
function Lazy({ name, value, onSave, note, mode }: { name: string; value: string; onSave: (v: string) => void; note?: string; mode?: string }) {
  const [t, set] = useState(value);
  useEffect(() => set(value), [value]);
  return <label class="n-f"><span>{name}</span><input type="text" inputMode={mode as any} autocomplete="off" value={t} onInput={(e) => set(e.currentTarget.value)} onBlur={() => t !== value && onSave(t.trim())} />{note && <small>{note}</small>}</label>;
}

/** Довідник: люди, типи, види робіт. */
function Dict({ r, children, first, used }: { r: Rec; children?: preact.ComponentChildren; first?: string; used?: boolean }) {
  const a = useActions(r);
  const [on, set] = useState(false);
  return (
    <div class="x-line">
      <div class="a-row"><span class="a-rt"><strong>{r.f.name}</strong>{first && <span>{first}</span>}</span>
        <Menu plain label={`Дії: ${r.f.name}`} items={[{ name: on ? 'Закрити' : 'Редагувати', go: () => set(!on) }, ...a.menu.filter((m) => !['Редагувати', 'Архівувати'].includes(m.name) && !(used && m.del))]} /></div>
      {a.notice && <div class="a-ask">{a.notice}</div>}
      {on && <div class="a-pad"><Lazy name="Назва" value={r.f.name} onSave={(name) => name && void save(r.e, r.id, { name })} />{children}<Link onClick={() => set(false)}>Готово</Link></div>}
    </div>
  );
}
function Add({ label, onAdd }: { label: string; onAdd: (n: string) => void }) {
  const [t, set] = useState('');
  return <form class="a-pad x-add" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onAdd(t.trim()); set(''); }}><input class="a-find" type="text" aria-label={label} placeholder={label} value={t} onInput={(e) => set(e.currentTarget.value)} /><button type="submit" class="a-b a-b2" disabled={!t.trim()}>Додати</button></form>;
}

function People() {
  const list = live('person').sort(byOrder);
  return (
    <Sec title="Люди"><div class="a-box">
      {list.map((p) => <Dict key={p.id} r={p} first={p.id === me()?.id ? 'Працює на цьому пристрої' : ''} used={p.id === me()?.id} />)}
      <Add label="Прізвище та ініціали" onAdd={(n) => void addPerson(n)} />
    </div><p>Імена у вже поставлених підписах не змінюються.</p></Sec>
  );
}

const CODED: [Coded, string][] = [['item', 'Вироби'], ['proto', 'Протоколи'], ['lot', 'Матеріали'], ['tool', 'Обладнання']];
function Codes() {
  const [k, setK] = useState<Coded>('item');
  const saved = codeRule(k);
  const [own, set] = useState<CodeRule | null>(null);
  const r = own ?? saved;
  const put = (fn: (x: CodeRule) => void) => {
    const x = structuredClone(r);
    fn(x);
    set(x);
  };
  const marks = k === 'item' ? types() : k === 'proto' ? works() : [];
  const hasCount = r.parts.some((p) => p.k === 'count');
  const hasMark = r.parts.some((p) => p.k === 'mark');
  const same = JSON.stringify(r) === JSON.stringify(saved);
  // Наступний номер рахується за правилом, яке ще редагують.
  const used = every(k).map((x) => x.f.num ?? '');
  const next = (m: string) => nextNumber(r, m, used);
  return (
    <Sec title="Номери й коди"><div class="a-box">
      <div class="a-pad"><Chips label="Вид запису" value={k} opts={CODED.map(([v, name]) => ({ v, name }))} onPick={(v) => { setK(v as Coded); set(null); }} />
        <div class="a-rt"><span>Наступний номер</span><strong class="x-code">{hasCount ? next(marks[0]?.f.mark ?? '') : 'Додайте лічильник'}</strong></div></div>
      {r.parts.map((p, i) => (
        <div class="a-row" key={i}><span class="a-rt"><strong>{CODE_PARTS[p.k]}</strong>{p.k === 'text' && <input class="a-find" type="text" aria-label="Свій текст" value={p.v ?? ''} onInput={(e) => { const v = e.currentTarget.value; put((x) => { x.parts[i].v = v; }); }} />}{p.k === 'mark' && <span>{k === 'item' ? 'Позначка типу виробу' : 'Позначка виду робіт'}</span>}</span>
          <span><button type="button" class="a-ib" aria-label="Раніше" disabled={!i} onClick={() => put((x) => x.parts.splice(i - 1, 0, ...x.parts.splice(i, 1)))}>↑</button><button type="button" class="a-ib" aria-label="Пізніше" disabled={i === r.parts.length - 1} onClick={() => put((x) => x.parts.splice(i + 1, 0, ...x.parts.splice(i, 1)))}>↓</button><button type="button" class="a-ib" aria-label="Прибрати" onClick={() => put((x) => x.parts.splice(i, 1))}>✕</button></span></div>
      ))}
      <div class="a-pad x-top">
        <div class="n-f"><span>Додати частину</span><div class="a-cs">{(Object.keys(CODE_PARTS) as (keyof typeof CODE_PARTS)[]).filter((p) => p === 'text' || (!r.parts.some((x) => x.k === p) && (p !== 'mark' || marks.length))).map((p) => <button type="button" class="a-ch" key={p} onClick={() => put((x) => x.parts.push({ k: p }))}>+ {CODE_PARTS[p]}</button>)}</div></div>
        <div class="n-f"><span>Розділювач</span><Chips label="Розділювач" value={r.sep} opts={[{ v: '-', name: 'Дефіс' }, { v: '/', name: 'Коса риска' }, { v: '.', name: 'Крапка' }, { v: '', name: 'Без розділювача' }]} onPick={(v) => put((x) => { x.sep = v; })} /></div>
        <div class="n-f"><span>Цифр у лічильнику</span><Chips label="Цифр у лічильнику" value={String(r.digits)} opts={['2', '3', '4', '5'].map((v) => ({ v, name: v }))} onPick={(v) => put((x) => { x.digits = +v; })} /></div>
        <div class="n-f"><span>Лічба</span><Chips label="Лічба" value={r.through ? '1' : '0'} opts={[{ v: '0', name: 'Окремо для кожної позначки й року' }, { v: '1', name: 'Наскрізна' }]} onPick={(v) => put((x) => { x.through = v === '1'; })} /></div>
        <div class="a-cs"><Btn off={same || !hasCount} onClick={() => void setOrg({ [`code.${k}`]: r }).then(() => set(null))}>Зберегти правило</Btn><Btn second off={same} onClick={() => set(null)}>Скасувати зміни</Btn></div>
        <p>Правило діє для нових записів. {hasMark && marks.length > 0 && 'Позначки задають у вкладках «Типи виробів» і «Види робіт».'}</p>
      </div>
    </div></Sec>
  );
}

function Head() {
  const o = org();
  const [msg, say] = useState('');
  const logo = async (f?: File) => {
    if (!f) return;
    try {
      const p = await addPhoto(f);
      await setOrg({ logo: p });
      say('');
    } catch (e) {
      say(e instanceof CanvasBlocked ? BLOCKED : 'Не вдалося прочитати зображення.');
    }
  };
  return (
      <Sec title="Шапка документів"><div class="a-box a-pad"><Lazy name="Назва компанії" value={o.company ?? ''} onSave={(company) => void setOrg({ company })} note="Лише в документі A4. Зберігається в зашифрованій базі, не в коді застосунку." />
        <div class="a-cs">{o.logo && <img class="a-th" src={o.logo.t} alt="Логотип" />}<label class="a-b a-b2 a-file"><input type="file" accept="image/*" onChange={(e) => void logo(e.currentTarget.files?.[0])} />{o.logo ? 'Замінити логотип' : 'Додати логотип'}</label>{o.logo && <Link onClick={() => void setOrg({ logo: null })}>Прибрати</Link>}</div>{msg && <p class="n-e">{msg}</p>}</div></Sec>
  );
}
const General = () => <><People /><Head /></>;

const Types = () => (
      <Sec title="Типи виробів"><div class="a-box">{types().map((t) => (
        <Dict key={t.id} r={t} first={[`позначка ${t.f.mark || 'немає'}`, (t.f.kids ?? []).length && `типові складники: ${t.f.kids.map(typeName).join(', ')}`].filter(Boolean).join(', ')}>
          <Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('type', t.id, { mark })} />
          <div class="n-f"><span>Типові складники</span><div class="a-cs">{types().filter((x) => x.id !== t.id).map((x) => { const on = (t.f.kids ?? []).includes(x.id); return <button type="button" class="a-ch" key={x.id} aria-pressed={on} onClick={() => void save('type', t.id, { kids: on ? t.f.kids.filter((y: string) => y !== x.id) : [...(t.f.kids ?? []), x.id] })}>{x.f.name}</button>; })}</div></div>
        </Dict>))}<Add label="Назва нового типу" onAdd={(n) => void addType(n)} /></div></Sec>
);

const Works = () => (
      <Sec title="Види робіт"><div class="a-box">{works().map((t) => <Dict key={t.id} r={t} first={`позначка ${t.f.mark || 'немає'}`}><Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('work', t.id, { mark })} /></Dict>)}
        <Add label="Назва нового виду робіт" onAdd={(n) => void addWork(n)} /></div></Sec>
);

function Alerts() {
  const late = { ...LATE, ...(org().late ?? {}) };
  const put = (k: 'draft' | 'sync', v: string) => void setOrg({ late: { ...late, [k]: +v } });
  const o = [['4', '4 год'], ['24', '1 доба'], ['72', '3 доби'], ['168', '7 діб']].map(([v, name]) => ({ v, name }));
  return (
    <Sec title="Коли нагадувати"><div class="a-box a-pad">
      <div class="n-f"><span>Протокол не заповнено довше ніж</span><Chips label="Незаповнений протокол" value={String(late.draft)} opts={o} onPick={(v) => put('draft', v)} /></div>
      <div class="n-f"><span>Базу не збережено у файл довше ніж</span><Chips label="Незбережена база" value={String(late.sync)} opts={o} onPick={(v) => put('sync', v)} /></div>
      <p>Нагадування видно в застосунку, коли він відкритий. Системні сповіщення в цій версії не надходять: для них потрібен сервер.</p>
    </div></Sec>
  );
}

const LOCKS: [string, string][] = [['0', 'Одразу після згортання'], ['60', 'Через 1 хвилину'], ['300', 'Через 5 хвилин'], ['-1', 'Лише після закриття']];

function PinCode() {
  const has = hasPin();
  const [act, setAct] = useState<'' | 'set' | 'off'>('');
  const [old, setOld] = useState('');
  // Забутий PIN-код замінює пароль бази.
  const [forgot, setForgot] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const open = (x: typeof act) => {
    setAct(x);
    setForgot(false);
    setOld('');
    setA('');
    setB('');
    say('');
  };
  const save = async () => {
    setBusy(true);
    const known = !has || (forgot ? await unlockVault(theVault(), { password: old }).then(() => true, () => false) : await checkPin(old));
    if (!known) say(forgot ? 'Пароль не підходить.' : pinWait() ? `Забагато спроб. Повторіть через ${pinWait()} с.` : 'Поточний PIN-код не підходить.');
    else {
      const done = act === 'off' ? 'PIN-код вимкнено.' : 'PIN-код збережено.';
      await (act === 'off' ? removePin() : setPin(a));
      open('');
      say(done);
    }
    setBusy(false);
  };
  const why = has && !old ? (forgot ? 'Введіть пароль бази.' : 'Введіть поточний PIN-код.') : act === 'off' ? '' : !PIN.test(a) ? 'PIN-код: від 4 до 8 цифр.' : a !== b ? 'PIN-коди не збігаються.' : '';
  const field = (name: string, v: string, set: (v: string) => void) => <Text name={name} type="password" mode="numeric" value={v} onInput={(x) => set(x.replace(/\D/g, '').slice(0, 8))} />;
  return (
    <Sec title="PIN-код"><div class="a-box a-pad">
      {!act && <p>{has ? 'Застосунок просить PIN-код після кожного відкриття. Якщо його забули, увійдіть паролем бази.' : 'Закриває екран застосунку на цьому пристрої. На кожному пристрої PIN-код свій.'}</p>}
      {has && !act && <div class="n-f"><span>Коли ще блокувати</span><Chips label="Коли ще блокувати" value={String(lockAfter())} opts={LOCKS.map(([v, name]) => ({ v, name }))} onPick={(v) => void setLocal('lockAfter', +v)} /></div>}
      {act && has && (forgot ? <Text name="Пароль бази" type="password" auto="current-password" value={old} onInput={setOld} /> : field('Поточний PIN-код', old, setOld))}
      {act && has && <Link onClick={() => { setForgot(!forgot); setOld(''); say(''); }}>{forgot ? 'Увести поточний PIN-код' : 'Не пам\'ятаю PIN-код'}</Link>}
      {act === 'set' && <>{field('Новий PIN-код', a, setA)}{field('Новий PIN-код ще раз', b, setB)}</>}
      <div class="a-cs">{act ? <><Btn second off={busy || !!why} onClick={() => void save()}>{busy ? 'Перевіряю…' : act === 'off' ? 'Вимкнути PIN-код' : 'Зберегти PIN-код'}</Btn><Btn second onClick={() => open('')}>Скасувати</Btn></>
        : <><Btn second onClick={() => open('set')}>{has ? 'Змінити PIN-код' : 'Увімкнути PIN-код'}</Btn>{has && <Btn second onClick={() => open('off')}>Вимкнути</Btn>}</>}</div>
      {(msg || (act && why)) && <p role="status">{msg || why}</p>}
    </div></Sec>
  );
}

function Safety() {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const [ask, setAsk] = useState(false);
  const [kept, setKept] = useState<boolean | null>(null);
  const [used, setUsed] = useState(0);
  const { unsaved } = syncState();
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setKept);
    void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? 0));
  }, []);
  const change = async () => {
    setBusy(true);
    try {
      await setVault(await changePassword(theVault(), { password: a }, b));
      setA('');
      setB('');
      say('Пароль змінено. Нові файли бази відкриватимуться новим паролем, раніше збережені — старим.');
    } catch (e) {
      say(explain(e));
    }
    setBusy(false);
  };
  return (
    <>
      <PinCode />
      <Sec title="Пароль бази"><div class="a-box a-pad"><Text name="Поточний пароль" type="password" auto="current-password" value={a} onInput={setA} /><Text name="Новий пароль" type="password" auto="new-password" value={b} onInput={setB} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів`} />
        <div class="a-cs"><Btn second off={busy || !a || [...b].length < MIN_PASSWORD_LENGTH} onClick={() => void change()}>{busy ? 'Змінюю…' : 'Змінити пароль'}</Btn></div>{msg && <p role="status">{msg}</p>}</div></Sec>
      <Sec title="Що захищено"><div class="a-box a-pad"><p>Файл бази зашифровано: без пароля чи ключа відновлення його не прочитати.</p><p>На самому пристрої дані захищає його блокування. PIN-код і «Вийти» закривають лише екран застосунку: дані в браузері вони не шифрують.</p>
        <p>{kept ? 'Браузер обіцяє не стирати дані сам.' : 'Браузер може стерти дані, якщо на пристрої закінчиться місце. Регулярно зберігайте базу у файл.'} {used > 0 && `Зайнято ${(used / 1e6).toFixed(1).replace('.', ',')} МБ.`}</p>
        {!kept && <div class="a-cs"><Btn second onClick={() => void navigator.storage?.persist?.().then(setKept)}>Просити браузер не стирати</Btn></div>}</div></Sec>
      <Sec title="Видалити базу з цього пристрою"><div class="a-box a-pad"><p>{unsaved ? 'Є зміни, яких немає в жодному файлі. Спершу збережіть базу у файл у «Сьогодні», вкладка «Обмін».' : 'Дані зникнуть лише з цього пристрою. Повернути їх можна зі збереженого файлу бази.'}</p>
        {ask ? <Ask text="Видалити всі дані застосунку на цьому пристрої?" yes="Видалити базу" no="Не видаляти" onNo={() => setAsk(false)} onYes={() => void wipe().then(() => { location.hash = ''; location.reload(); }, () => say('Закрийте інші вкладки застосунку й повторіть.'))} />
          : <div class="a-cs"><Btn second danger off={unsaved > 0} onClick={() => setAsk(true)}>Видалити базу</Btn></div>}</div></Sec>
    </>
  );
}

/** Порядок налаштування нової бази: хто працює, що виготовляють, які роботи, за якими шаблонами й номерами. */
const TABS: [string, string, (p: { wide: boolean }) => preact.JSX.Element][] = [['', 'Люди й документи', General], ['types', 'Типи виробів', Types], ['works', 'Види робіт', Works],
  ['tpls', 'Шаблони протоколів', ({ wide }) => <List page="tpls" wide={wide} inner />], ['codes', 'Номери', Codes], ['alerts', 'Сповіщення', Alerts], ['safety', 'Захист даних', Safety]];

export function Settings({ tab: asked, wide, onLock, onExit }: { tab: string; wide: boolean; onLock: () => void; onExit: () => void }) {
  useStore();
  const [act, setAct] = useState('');
  const [open, setOpen] = useState(false);
  const p = me();
  const [t, set] = useState('');
  const { unsaved } = syncState();
  const [tab, , Body] = TABS.find(([k]) => k === asked) ?? TABS[0];
  const bar = useRef<HTMLElement>(null);
  // На телефоні вкладки не вміщаються в ряд: вибрана має бути видима.
  useEffect(() => bar.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }), [tab]);
  const pick = (k: string) => {
    setAct(k);
    setOpen(false);
    set(p?.f.name ?? '');
  };
  return (
    <>
      <div class="a-hd">
        <div class="a-tt"><h1>Налаштування</h1>
          <div class="a-mn a-pr"><button type="button" class="a-pb" aria-expanded={open} onClick={() => setOpen(!open)}><i class="a-av" aria-hidden="true">{initials(p?.f.name ?? '')}</i><span class="a-rt"><strong>{p?.f.name ?? 'Людину не вибрано'}</strong></span><Icon d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z" /></button>
            {open && <div class="a-ml"><button type="button" onClick={() => pick('name')}>Редагувати профіль</button><button type="button" onClick={() => pick('who')}>Змінити людину</button><button type="button" onClick={() => { setOpen(false); if (hasPin()) onLock(); else go('/settings/safety'); }}>Заблокувати</button><button type="button" onClick={() => pick('out')}>Вийти</button></div>}</div></div>
        {act === 'name' && p && <div class="n-note a-calm"><Text name="Прізвище та ініціали" value={t} onInput={set} note="Діятиме для наступних підписів" /><div class="a-cs"><Btn off={!t.trim()} onClick={() => void save('person', p.id, { name: t.trim() }).then(() => setAct(''))}>Зберегти</Btn><Btn second onClick={() => setAct('')}>Скасувати</Btn></div></div>}
        {act === 'who' && <div class="n-note a-calm"><p>Хто працює на цьому пристрої:</p><Chips label="Люди" value={p?.id ?? ''} opts={live('person').sort(byOrder).map((x) => ({ v: x.id, name: x.f.name }))} onPick={(id) => void setLocal('me', id).then(() => setAct(''))} /><Link onClick={() => setAct('')}>Закрити</Link></div>}
        {act === 'out' && (unsaved ? <div class="n-note"><p>Є зміни, яких немає у файлі. Спершу збережіть базу.</p><div class="a-cs"><Btn onClick={() => go('/today/sync')}>Перейти до обміну</Btn><Btn second onClick={() => setAct('')}>Скасувати</Btn></div></div>
          : <Ask text="Для входу знову знадобиться пароль бази." yes="Вийти" onNo={() => setAct('')} onYes={() => void setLocal('locked', true).then(onExit)} />)}
        <nav class="a-tb x-many" ref={bar} aria-label="Розділи налаштувань">{TABS.map(([k, n]) => <button type="button" key={k} aria-current={tab === k} onClick={() => go(`/settings${k && `/${k}`}`)}><span>{n}</span></button>)}</nav>
      </div>
      <div class={tab === 'tpls' ? 'a-td a-one x-wide' : 'a-td a-one'}><Body key={tab} wide={wide} /></div>
      <p class="x-ver">Версія {__BUILD__}</p>
    </>
  );
}
