import type * as preact from 'preact';
import { parseShift, setZone, showShift, wall, zone, zoneOffset } from './time.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { changePassword, MIN_PASSWORD_LENGTH, unlockVault, type KeyFile } from '../../core/src/index.ts';
import { addPhoto, CanvasBlocked, codeRule, every, guest, live, me, org, save, setLocal, setVault, syncState, theVault, useStore, type Rec } from './store.ts';
import { byOrder, clock, day, typeGroups, types, typeName, works } from './domain.ts';
import { addPart, CODE_PARTS, countsBy, nextNumber, ORG, type Coded, type CodeRule } from './model.ts';
import { checkPin, hasPin, lockAfter, PIN, pinWait, removePin, setPin } from './pin.ts';
import { explain } from './exchange.tsx';
import { Ask, BLOCKED, Btn, Chips, go, Icon, Link, Menu, Sec, Select, Text } from './ui.tsx';
import { addType, addWork, List, useActions } from './records.tsx';
import { Access, TAKEN } from './share.tsx';
import { KeyFileBox, KeyFilePick } from './keyfile.tsx';
import { passwordTaken, unsent } from './guest.ts';
import { addPerson, Avatar, badCode, CodeField, EditCode, isCode } from './person.tsx';
import { Erase } from './erase.tsx';
import { News } from './news.tsx';
import { LATE } from './today.tsx';

const setOrg = (f: Record<string, any>) => save('org', ORG, f);
/** Поле налаштувань записується після виходу з нього, а не на кожну літеру. */
function Lazy({ name, value, onSave, note, mode }: { name: string; value: string; onSave: (v: string) => void; note?: string; mode?: string }) {
  const [t, set] = useState(value);
  useEffect(() => set(value), [value]);
  return <label class="n-f"><span>{name}</span><input type="text" inputMode={mode as any} autocomplete="off" value={t} onInput={(e) => set(e.currentTarget.value)} onBlur={() => t !== value && onSave(t.trim())} />{note && <small>{note}</small>}</label>;
}

/** Довідник: люди, типи, типи робіт. */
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

/** Людину позначено лише ID; його зміна оновлює всі записи. */
function Person({ p }: { p: Rec }) {
  const a = useActions(p);
  const [on, set] = useState(false);
  const mine = p.id === me()?.id;
  const sub = [mine && 'Працює на цьому пристрої', !isCode(p.f.name) && 'Потрібен ID'].filter(Boolean).join('. ');
  return (
    <div class="x-line">
      <div class="a-row"><span class="a-rt"><strong>{p.f.name}</strong>{sub && <span>{sub}</span>}</span>
        <Menu plain label={`Дії: ${p.f.name}`} items={[{ name: on ? 'Закрити' : 'Редагувати', go: () => set(!on) }, ...a.menu.filter((m) => !['Редагувати', 'Архівувати'].includes(m.name) && !(mine && m.del))]} /></div>
      {a.notice && <div class="a-ask">{a.notice}</div>}
      {on && <div class="a-pad"><EditCode p={p} name="ID" onDone={() => set(false)} onCancel={() => set(false)} /></div>}
    </div>
  );
}
function People() {
  const list = live('person').filter((p) => !p.f.guest).sort(byOrder);
  const [t, set] = useState('');
  const bad = badCode(t);
  return (
    <Sec title="Люди"><div class="a-box">
      {list.map((p) => <Person key={p.id} p={p} />)}
      <form class="a-pad" onSubmit={(e) => { e.preventDefault(); if (!bad) void addPerson(t).then(() => set('')); }}>
        <CodeField name="Новий ID" value={t} onInput={set} note="3 символи: літери або цифри" />
        {[...t].length === 3 && bad && <p role="status" class="n-e">{bad}</p>}
        <div class="a-cs"><button type="submit" class="a-b a-b2" disabled={!!bad}>Додати</button></div>
      </form>
    </div></Sec>
  );
}

const CODED: [Coded, string][] = [['item', 'Вироби'], ['proto', 'Протоколи'], ['lot', 'Матеріали'], ['tool', 'Обладнання'], ['draw', 'Креслення']];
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
  const next = (m: string) => nextNumber(r, m, used, wall());
  return (
    <Sec title="Номери й коди"><div class="a-box">
      <div class="a-pad"><Chips label="Вид запису" value={k} opts={CODED.map(([v, name]) => ({ v, name }))} onPick={(v) => { setK(v as Coded); set(null); }} />
        <div class="a-rt"><span>Наступний номер</span><strong class="x-code">{hasCount ? next(marks[0]?.f.mark ?? '') : 'Додайте лічильник'}</strong></div></div>
      {r.parts.map((p, i) => (
        <div class="a-row" key={i}><span class="a-rt"><strong>{CODE_PARTS[p.k]}</strong>{p.k === 'text' && <input class="a-find" type="text" aria-label="Свій текст" value={p.v ?? ''} onInput={(e) => { const v = e.currentTarget.value; put((x) => { x.parts[i].v = v; }); }} />}{p.k === 'mark' && <span>{k === 'item' ? 'Позначка типу виробу' : 'Позначка типу робіт'}</span>}</span>
          <span><button type="button" class="a-ib" aria-label="Раніше" disabled={!i} onClick={() => put((x) => x.parts.splice(i - 1, 0, ...x.parts.splice(i, 1)))}>↑</button><button type="button" class="a-ib" aria-label="Пізніше" disabled={i === r.parts.length - 1} onClick={() => put((x) => x.parts.splice(i + 1, 0, ...x.parts.splice(i, 1)))}>↓</button><button type="button" class="a-ib" aria-label="Прибрати" onClick={() => put((x) => x.parts.splice(i, 1))}>✕</button></span></div>
      ))}
      <div class="a-pad x-top">
        <div class="n-f"><span>Додати частину</span><div class="a-cs">{(Object.keys(CODE_PARTS) as (keyof typeof CODE_PARTS)[]).filter((p) => p === 'text' || (!r.parts.some((x) => x.k === p) && (p !== 'mark' || marks.length))).map((p) => <button type="button" class="a-ch" key={p} onClick={() => put((x) => addPart(x, p))}>+ {CODE_PARTS[p]}</button>)}</div></div>
        <div class="n-f"><span>Розділювач</span><Chips label="Розділювач" value={r.sep} opts={[{ v: '-', name: 'Дефіс' }, { v: '/', name: 'Коса риска' }, { v: '.', name: 'Крапка' }, { v: '', name: 'Без розділювача' }]} onPick={(v) => put((x) => { x.sep = v; })} /></div>
        <div class="n-f"><span>Цифр у лічильнику</span><Chips label="Цифр у лічильнику" value={String(r.digits)} opts={['2', '3', '4', '5'].map((v) => ({ v, name: v }))} onPick={(v) => put((x) => { x.digits = +v; })} /></div>
        <div class="n-f"><span>Лічба</span><Chips label="Лічба" value={r.through ? '1' : '0'} opts={[{ v: '0', name: countsBy(r) }, { v: '1', name: 'Наскрізна' }]} onPick={(v) => put((x) => { x.through = v === '1'; })} /></div>
        <div class="a-cs"><Btn off={same || !hasCount} onClick={() => void setOrg({ [`code.${k}`]: r }).then(() => set(null))}>Зберегти правило</Btn><Btn second off={same} onClick={() => set(null)}>Скасувати зміни</Btn></div>
        <p>Правило діє для нових записів. {hasMark && marks.length > 0 && 'Позначки задають у вкладках «Типи виробів» і «Типи робіт».'}</p>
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

/** Група типу: наявну вибирають, нову вписують. */
function Group({ value, onPick }: { value: string; onPick: (g: string) => void }) {
  const [t, set] = useState<string | null>(null);
  const add = () => { if (t?.trim()) onPick(t.trim()); set(null); };
  return (
    <div class="n-f"><span>Група</span>
      <Chips label="Група" value={value} opts={[{ v: '', name: 'Без групи' }, ...typeGroups().map((v) => ({ v, name: v }))]} onPick={onPick} />
      {t === null ? <Link onClick={() => set('')}>+ Нова група</Link>
        : <div class="a-cs"><input class="a-find" type="text" aria-label="Назва нової групи" placeholder="Назва нової групи" value={t} onInput={(e) => set(e.currentTarget.value)} /><Btn second off={!t.trim()} onClick={add}>Додати групу</Btn></div>}
    </div>
  );
}
function GroupHead({ name }: { name: string }) {
  const [t, set] = useState<string | null>(null);
  const put = (g: string) => { for (const x of types().filter((y) => y.f.group === name)) void save('type', x.id, { group: g }); set(null); };
  return (
    <div class="x-grh"><h3>{name}</h3>
      {t === null ? <Link label={`Перейменувати групу ${name}`} onClick={() => set(name)}>Перейменувати</Link>
        : <div class="a-cs"><input class="a-find" type="text" aria-label="Назва групи" value={t} onInput={(e) => set(e.currentTarget.value)} /><Btn second off={!t.trim()} onClick={() => put(t.trim())}>Зберегти</Btn><Link onClick={() => set(null)}>Скасувати</Link></div>}
    </div>
  );
}

const Types = () => {
  const groups = typeGroups();
  const row = (t: Rec) => (
        <Dict key={t.id} r={t} first={[`позначка ${t.f.mark || 'немає'}`, (t.f.kids ?? []).length && `зазвичай входить: ${t.f.kids.map(typeName).join(', ')}`].filter(Boolean).join(', ')}>
          <Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('type', t.id, { mark })} />
          <Group value={t.f.group ?? ''} onPick={(group) => void save('type', t.id, { group })} />
          <div class="n-f"><span>Що зазвичай входить у такий виріб</span><div class="a-cs">{types().filter((x) => x.id !== t.id).map((x) => { const on = (t.f.kids ?? []).includes(x.id); return <button type="button" class="a-ch" key={x.id} aria-pressed={on} onClick={() => void save('type', t.id, { kids: on ? t.f.kids.filter((y: string) => y !== x.id) : [...(t.f.kids ?? []), x.id] })}>{x.f.name}</button>; })}</div></div>
        </Dict>
  );
  const loose = types().filter((t) => !t.f.group);
  return (
    <Sec title="Типи виробів"><div class="a-box">
      {/* один список: після зміни групи відкритий тип лишається відкритим */}
      {[...groups.flatMap((g) => [<GroupHead key={`g ${g}`} name={g} />, ...types().filter((t) => t.f.group === g).map(row)]),
        groups.length > 0 && loose.length > 0 && <div key="g" class="x-grh"><h3>Без групи</h3></div>, ...loose.map(row)]}
      <Add label="Назва нового типу" onAdd={(n) => void addType(n)} /></div><p>Група допомагає вибирати тип у формах і фільтрах. Щоб задати її, відкрийте «Редагувати» в меню типу.</p></Sec>
  );
};

const Works = () => (
      <Sec title="Типи робіт"><div class="a-box">{works().map((t) => <Dict key={t.id} r={t} first={`позначка ${t.f.mark || 'немає'}`}><Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('work', t.id, { mark })} /></Dict>)}
        <Add label="Назва нового типу робіт" onAdd={(n) => void addWork(n)} /></div></Sec>
);

/** Назви поясів зі зсувом; перелік той самий, доки відкрито застосунок. */
let zones: { v: string; name: string }[] | undefined;
const allZones = () => (zones ??= [{ v: '', name: 'Виберіть пояс' }, ...Intl.supportedValuesOf('timeZone').map((v) => ({ v, name: `${v.replace(/_/g, ' ').replace('Kiev', 'Kyiv')} (UTC${showShift(zoneOffset(v, Date.now()))})` }))]);

function Time() {
  const z = zone();
  const [t, set] = useState(showShift(z.min ?? 0));
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, []);
  const bad = Number.isNaN(parseShift(t));
  return (
    <Sec title="Дата й час"><div class="a-box a-pad">
      <div class="n-f"><span>Зараз у застосунку</span><strong class="x-code">{day(Date.now())}, {clock(Date.now(), true)}</strong></div>
      <div class="n-f"><span>Часовий пояс</span><Chips label="Часовий пояс" value={z.mode} opts={[{ v: '', name: 'Як у браузері' }, { v: 'zone', name: 'Вибрати пояс' }, { v: 'shift', name: 'Поправка' }]} onPick={(v) => void setZone({ ...z, mode: v as typeof z.mode })} /></div>
      {z.mode === 'zone' && <div class="n-f"><span>Пояс</span><Select label="Пояс" value={z.zone ?? ''} opts={allZones()} onPick={(v) => void setZone({ ...z, zone: v })} /><small>Літній і зимовий час враховано.</small></div>}
      {z.mode === 'shift' && <Text name="Поправка до часу браузера, год:хв" value={t} bad={bad} note={bad ? 'Введіть, наприклад, +2:00 або -1:30' : 'Після переходу на літній чи зимовий час поправку треба змінити.'} onInput={(v) => { set(v); const min = parseShift(v); if (!Number.isNaN(min)) void setZone({ ...z, min }); }} />}
      <p>Діє лише на цьому пристрої. Дата й час, уже записані в полях протоколів, не зміняться.</p>
    </div></Sec>
  );
}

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
  const [kf, setKf] = useState<KeyFile | null>(null);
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
    const known = !has || (forgot ? await unlockVault(theVault(), { password: old, keyFile: kf ?? undefined }).then(() => true, () => false) : await checkPin(old));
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
      {act && has && forgot && theVault().password.keyFile && <KeyFilePick value={kf} onPick={setKf} />}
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
  const [kept, setKept] = useState<boolean | null>(null);
  const [used, setUsed] = useState(0);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setKept);
    void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? 0));
  }, []);
  const [kf, setKf] = useState<KeyFile | null>(null);
  const need = !!theVault().password.keyFile;
  const change = async () => {
    setBusy(true);
    try {
      const next = await changePassword(theVault(), { password: a, keyFile: kf ?? undefined }, b);
      const taken = await passwordTaken(b, theVault().vaultId);
      if (!taken) {
        await setVault(next);
        setA('');
        setB('');
      }
      say(taken ? TAKEN : 'Пароль змінено. Нові файли бази відкриватимуться новим паролем, раніше збережені — старим.');
    } catch (e) {
      say(explain(e));
    }
    setBusy(false);
  };
  return (
    <>
      <PinCode />
      {guest() ? <Sec title="Ваш пароль"><div class="a-box a-pad"><p>Новий пароль задає той, хто надав вам доступ. Він почне діяти, коли ви додасте новий файл.</p></div></Sec> : <Sec title="Пароль бази"><div class="a-box a-pad"><Text name="Поточний пароль" type="password" auto="current-password" value={a} onInput={setA} />{need && <KeyFilePick value={kf} onPick={setKf} />}<Text name="Новий пароль" type="password" auto="new-password" value={b} onInput={setB} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів`} />
        <div class="a-cs"><Btn second off={busy || !a || (need && !kf) || [...b].length < MIN_PASSWORD_LENGTH} onClick={() => void change()}>{busy ? 'Змінюю…' : 'Змінити пароль'}</Btn></div>{msg && <p role="status">{msg}</p>}</div></Sec>}
      {!guest() && <KeyFileBox />}
      <Sec title="Що захищено"><div class="a-box a-pad"><p>Файл бази зашифровано: без пароля чи ключа відновлення його не прочитати.</p><p>На самому пристрої дані захищає його блокування. PIN-код і «Вийти» закривають лише екран застосунку: дані в браузері вони не шифрують.</p>
        <p>{kept ? 'Браузер обіцяє не стирати дані сам.' : 'Браузер може стерти дані, якщо на пристрої закінчиться місце. Регулярно зберігайте базу у файл.'} {used > 0 && `Зайнято ${(used / 1e6).toFixed(1).replace('.', ',')} МБ.`}</p>
        {!kept && <div class="a-cs"><Btn second onClick={() => void navigator.storage?.persist?.().then(setKept)}>Просити браузер не стирати</Btn></div>}</div></Sec>
      <Sec title="Стерти дані браузера"><div class="a-box a-pad"><p>Дані зникнуть лише з цього браузера: інші пристрої та збережені файли бази не зміняться.</p><Erase /></div></Sec>
    </>
  );
}

/** Порядок налаштування нової бази: хто працює, що виготовляють, які роботи, за якими шаблонами й номерами. */
const TABS: [string, string, (p: { wide: boolean }) => preact.JSX.Element][] = [['', 'Люди й документи', General], ['access', 'Доступи', Access], ['types', 'Типи виробів', Types], ['works', 'Типи робіт', Works],
  ['tpls', 'Шаблони', ({ wide }) => <List page="tpls" wide={wide} inner />], ['codes', 'Номери', Codes], ['time', 'Дата й час', Time], ['alerts', 'Сповіщення', Alerts], ['safety', 'Захист даних', Safety]];

export function Settings({ tab: asked, wide, onLock, onExit }: { tab: string; wide: boolean; onLock: () => void; onExit: () => void }) {
  useStore();
  const [news, setNews] = useState(false);
  const [act, setAct] = useState('');
  const [open, setOpen] = useState(false);
  const p = me();
  const unsaved = guest() ? unsent().length : syncState().unsaved;
  const tabs = guest() ? TABS.filter(([k]) => ['time', 'safety'].includes(k)) : TABS;
  const [tab, , Body] = tabs.find(([k]) => k === asked) ?? tabs[0];
  const bar = useRef<HTMLElement>(null);
  // На телефоні вкладки не вміщаються в ряд: вибрана має бути видима.
  useEffect(() => bar.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }), [tab]);
  const pick = (k: string) => {
    setAct(k);
    setOpen(false);
  };
  return (
    <>
      <div class="a-hd">
        <div class="a-tt"><h1>Налаштування</h1>
          <div class="a-mn a-pr"><button type="button" class="a-pb" aria-expanded={open} onClick={() => setOpen(!open)}><Avatar p={p} /><span class="a-rt"><strong>{p?.f.name ?? 'Людину не вибрано'}</strong></span><Icon d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z" /></button>
            {open && <div class="a-ml">{!guest() && <><button type="button" onClick={() => pick('name')}>Змінити ID</button><button type="button" onClick={() => pick('who')}>Змінити людину</button></>}<button type="button" onClick={() => { setOpen(false); if (hasPin()) onLock(); else go('/settings/safety'); }}>Заблокувати</button><button type="button" onClick={() => pick('out')}>Вийти</button></div>}</div></div>
        {act === 'name' && p && <div class="n-note a-calm"><EditCode p={p} onDone={() => setAct('')} onCancel={() => setAct('')} /></div>}
        {act === 'who' && <div class="n-note a-calm"><p>Хто працює на цьому пристрої:</p><Chips label="Люди" value={p?.id ?? ''} opts={live('person').filter((x) => !x.f.guest).sort(byOrder).map((x) => ({ v: x.id, name: x.f.name }))} onPick={(id) => void setLocal('me', id).then(() => setAct(''))} /><Link onClick={() => setAct('')}>Закрити</Link></div>}
        {act === 'out' && (unsaved ? <div class="n-note"><p>Є зміни, яких немає у файлі. Спершу збережіть {guest() ? 'їх' : 'базу'}.</p><div class="a-cs"><Btn onClick={() => go('/today/sync')}>Перейти до обміну</Btn><Btn second onClick={() => setAct('')}>Скасувати</Btn></div></div>
          : <Ask text="Для входу знову знадобиться пароль бази." yes="Вийти" onNo={() => setAct('')} onYes={() => void setLocal('locked', true).then(onExit)} />)}
        <nav class="a-tb x-many" ref={bar} aria-label="Розділи налаштувань">{tabs.map(([k, n]) => <button type="button" key={k} aria-current={tab === k} onClick={() => go(`/settings${k && `/${k}`}`)}><span>{n}</span></button>)}</nav>
      </div>
      <div class={tab === 'tpls' ? 'a-td a-one x-wide' : 'a-td a-one'}><Body key={tab} wide={wide} /></div>
      <p class="x-ver">Версія {__BUILD__} <Link onClick={() => setNews(true)}>Що нового</Link></p>
      {news && <News onClose={() => setNews(false)} />}
    </>
  );
}
