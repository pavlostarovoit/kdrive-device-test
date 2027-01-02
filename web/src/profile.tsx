/** Профіль: хто працює на цьому пристрої й налаштування, які діють лише тут. У файл бази вони не потрапляють. */
import { useEffect, useState } from 'preact/hooks';
import { unlockVault, type KeyFile } from '../../core/src/index.ts';
import { parseShift, setZone, showShift, zone, zoneOffset } from './time.ts';
import { getLocal, guest, live, me, setLocal, syncState, theVault, useStore } from './store.ts';
import { byOrder, clock, day, plural } from './domain.ts';
import { checkPin, hasPin, lockAfter, PIN, pinWait, removePin, setPin } from './pin.ts';
import { Ask, Btn, Chips, go, Icon, ICONS, Link, Modal, Sec, Select, Text } from './ui.tsx';
import { lateRule } from './tasks.tsx';
import { KeyFilePick } from './keyfile.tsx';
import { unsent } from './guest.ts';
import { Avatar, EditCode, FacePick } from './person.tsx';
import { Erase } from './erase.tsx';
import { News } from './news.tsx';
import { alerts, alertsOn, allowAlerts, blocked, canAlert, notify } from './alerts.ts';

/** Секції профілю. Ті самі пункти й у тому самому порядку є в меню людини в хедері. */
export const profileRows = (): [key: string, name: string, icon: string][] => [
  ...(guest() ? [] : [['id', 'Акаунт', ICONS.user] as [string, string, string]]),
  ['safe', 'Безпека', ICONS.lock], ['notes', 'Сповіщення', ICONS.bell], ['time', 'Дата й час', ICONS.clock],
];
/** Розділи, які тепер стоять у «Безпеці»: старі адреси відкривають її. */
const SAFE = ['pin', 'data', 'pass'];

/** Вихід з бази: спершу зберегти зміни, якщо вони є. */
export function Leave({ onExit, onClose }: { onExit: () => void; onClose: () => void }) {
  const g = guest();
  return (g ? unsent().length : syncState().unsaved)
    ? <Ask title={`Спершу збережіть ${g ? 'зміни' : 'базу'} у файл`} text="Є зміни, яких немає у файлі." yes="Зберегти у файл" onNo={onClose} onYes={() => { onClose(); go('/file'); }} />
    : <Ask title="Вийти з бази?" text={`Для входу знову знадобиться ${g ? 'ваш пароль' : 'пароль бази'}.`} yes="Вийти" onNo={onClose} onYes={() => void setLocal('locked', true).then(onExit)} />;
}

/** Сповіщення поверх інших вікон. Вимкнені, доки людина не дозволить. */
function ViaBrowser() {
  const [msg, say] = useState('');
  const a = alerts();
  const on = alertsOn();
  const test = () => void notify('test', 'LIMS', 'Сповіщення працюють.', '/profile/notes').then((ok) => say(ok ? 'Надіслано. Якщо сповіщення не з\'явилося, перевірте, чи дозволено сповіщення для браузера в налаштуваннях системи.' : 'Браузер не показав сповіщення. Перезавантажте застосунок і спробуйте ще раз.'));
  return (
    <Sec title="Сповіщення через браузер"><div class="a-box a-pad">
      {!canAlert() ? <p>Цей браузер не показує сповіщень. На iPhone спершу додайте застосунок на початковий екран.</p> : <>
        <label class="b-ck"><input type="checkbox" checked={on} onChange={(e) => { const c = e.currentTarget; say(''); void (c.checked ? allowAlerts() : setLocal('alerts', { ...alerts(), on: false })).then(() => { c.checked = alertsOn(); }); }} /><span>Надсилати сповіщення, коли відкрито інше вікно</span></label>
        {blocked() && <div class="n-note"><p>Сповіщення для цього сайту заборонено. Дозвольте їх у налаштуваннях сайту, які відкриває значок ліворуч від адреси.</p></div>}
        {on && <label class="b-ck"><input type="checkbox" checked={!!a.names} onChange={(e) => void setLocal('alerts', { ...a, names: e.currentTarget.checked })} /><span>Показувати номери й назви записів</span></label>}
        {on && <div class="a-cs"><Btn second onClick={test}>Надіслати пробне</Btn></div>}
        {msg && <p role="status">{msg}</p>}
        <p>Надходять нагадування, зміни від інших людей і сигнал таймера. Застосунок має бути відкритим, хоча б у фоновій вкладці. Без номерів і назв сторонні не побачать даних на екрані.</p></>}
    </div></Sec>
  );
}

/** Після якого часу нагадувати. Кожна людина вибирає для себе. */
function Notes() {
  const late = lateRule();
  const opts = [['0', 'Не нагадувати'], ['4', '4 год'], ['24', '1 доба'], ['72', '3 доби'], ['168', '7 діб']].map(([v, name]) => ({ v, name }));
  const row = (k: 'draft' | 'sync', name: string) => <div class="n-f"><span>{name}</span><Chips label={name} value={String(late[k])} opts={opts} onPick={(v) => void setLocal('late', { ...getLocal('late', {}), [k]: +v })} /></div>;
  return (
    <div class="x-two"><Sec title="Нагадування"><div class="a-box a-pad">
      {row('draft', 'Протокол не заповнено довше ніж')}
      {!guest() && row('sync', 'Базу не збережено у файл довше ніж')}
      <p>Діє лише на цьому пристрої.</p>
    </div></Sec>
    <ViaBrowser /></div>
  );
}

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
      <p>{has ? 'Застосунок просить PIN-код після кожного відкриття. Якщо його забули, увійдіть паролем бази.' : 'Закриває екран застосунку на цьому пристрої. На кожному пристрої PIN-код свій.'}</p>
      {has && <div class="n-f"><span>Коли ще блокувати</span><Chips label="Коли ще блокувати" value={String(lockAfter())} opts={LOCKS.map(([v, name]) => ({ v, name }))} onPick={(v) => void setLocal('lockAfter', +v)} /></div>}
      <div class="a-cs"><Btn second onClick={() => open('set')}>{has ? 'Змінити PIN-код' : 'Увімкнути PIN-код'}</Btn>{has && <Btn second onClick={() => open('off')}>Вимкнути</Btn>}</div>
      {!act && msg && <p role="status">{msg}</p>}
      {act && <Modal title={act === 'off' ? 'Вимкнути PIN-код' : has ? 'Новий PIN-код' : 'PIN-код для цього пристрою'} onClose={() => open('')}>
      {has && (forgot ? <Text name="Пароль бази" type="password" auto="current-password" value={old} onInput={setOld} /> : field('Поточний PIN-код', old, setOld))}
      {has && forgot && theVault().password.keyFile && <KeyFilePick value={kf} onPick={setKf} />}
      {has && <Link onClick={() => { setForgot(!forgot); setOld(''); say(''); }}>{forgot ? 'Увести поточний PIN-код' : 'Не пам\'ятаю PIN-код'}</Link>}
      {act === 'set' && <>{field('Новий PIN-код', a, setA)}{field('Новий PIN-код ще раз', b, setB)}</>}
      {(msg || why) && <p role="status">{msg || why}</p>}
      <div class="a-cs" data-no><Btn off={busy || !!why} onClick={() => void save()}>{busy ? 'Перевіряю…' : act === 'off' ? 'Вимкнути PIN-код' : 'Зберегти PIN-код'}</Btn><Btn second onClick={() => open('')}>Скасувати</Btn></div>
      </Modal>}
    </div></Sec>
  );
}


function Stored() {
  const g = guest();
  const [kept, setKept] = useState<boolean | null>(null);
  const [used, setUsed] = useState(0);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setKept);
    void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? 0));
  }, []);
  return (
    <Sec title="Дані в браузері"><div class="a-box a-pad">
      <p>{used > 0 && `Зайнято ${(used / 1e6).toFixed(1).replace('.', ',')} МБ. `}{kept ? 'Браузер обіцяє не стирати дані сам.' : 'Браузер може стерти дані, якщо на пристрої закінчиться місце. Регулярно зберігайте ' + (g ? 'зміни' : 'базу') + ' у файл.'}</p>
      <p>Тут дані захищає лише блокування самого пристрою. PIN-код і «Вийти» закривають екран застосунку, але дані не шифрують.</p>
      {!kept && <div class="a-cs"><Btn second onClick={() => void navigator.storage?.persist?.().then(setKept)}>Просити браузер не стирати</Btn></div>}
      <Erase />
    </div></Sec>
  );
}

function Version() {
  const [news, setNews] = useState(false);
  return <><p class="x-ver">Версія {__BUILD__} <Link onClick={() => setNews(true)}>Що нового</Link></p>{news && <News onClose={() => setNews(false)} />}</>;
}

/** Кожен розділ — окрема сторінка. Без розділу ноутбук відкриває перший, а телефон показує перелік. */
export const profileAt = (id: string): string => profileRows().find(([k]) => k === (SAFE.includes(id) ? 'safe' : id))?.[0] ?? '';
export function Profile({ at: id, wide, onLock, onExit }: { at: string; wide: boolean; onLock: () => void; onExit: () => void }) {
  useStore();
  const [act, setAct] = useState<'' | 'name' | 'face' | 'out'>('');
  const p = me();
  const g = guest();
  const rows = profileRows();
  const at = profileAt(id) || (wide ? rows[0][0] : '');
  const people = live('person').filter((x) => !x.f.guest).sort(byOrder);
  const first = !at || at === rows[0][0];
  const quit = <div class="a-cs">{hasPin() && <Btn second onClick={onLock}>Заблокувати</Btn>}<Btn second onClick={() => setAct('out')}>Вийти</Btn></div>;
  return (
    <>
      <div class="a-hd">
        <div class="a-tt">{at ? <h1>{rows.find(([k]) => k === at)![1]}</h1>
          : <div class="x-who"><Avatar p={p} /><div><h1>{p?.f.name ?? 'Людину не вибрано'}</h1><p>{g ? `Вам відкрито: ${plural(Object.keys(g.rights).length, 'запис', 'записи', 'записів')}` : 'Працює на цьому пристрої'}</p></div></div>}
          {(wide ? first : !at) && quit}</div>
        {act === 'out' && <Leave onExit={onExit} onClose={() => setAct('')} />}
        {act === 'face' && p && <FacePick p={p} onClose={() => setAct('')} />}
        {act === 'name' && p && <Modal title="Змінити ID" onClose={() => setAct('')}><EditCode p={p} onDone={() => setAct('')} onCancel={() => setAct('')} /></Modal>}
      </div>
      {!at ? <div class="a-box">{rows.map(([k, name, icon]) => <button type="button" class="a-row x-mr" key={k} onClick={() => go(`/profile/${k}`)}><Icon d={icon} size={24} /><span class="a-rt"><strong>{name}</strong></span></button>)}</div>
        : <div class={at === 'safe' ? 'a-td a-one' : 'a-td a-one x-one'}>
          {at === 'id' && p && <Sec title="Акаунт"><div class="a-box a-pad">
            <div class="n-f"><span>Іконка</span><div class="x-pick"><Avatar p={p} /><Link onClick={() => setAct('face')}>Змінити іконку</Link></div><small>Її видно всім користувачам бази: у переліку користувачів і біля коментарів.</small></div>
            <div class="n-f"><span>Ваш ID</span><div class="x-pick"><strong>{p.f.name}</strong><Link onClick={() => setAct('name')}>Змінити ID</Link></div><small>Ним підписано ваші протоколи. Зміна оновить усі записи.</small></div>
            {people.length > 1 && <div class="n-f"><span>Хто зараз працює на цьому пристрої</span><Chips label="Люди" value={p.id} opts={people.map((x) => ({ v: x.id, name: x.f.name }))} onPick={(x) => void setLocal('me', x)} /></div>}
          </div></Sec>}
          {at === 'safe' && g && <Sec title="Ваш пароль"><div class="a-box a-pad"><p>Новий пароль задає той, хто надав вам доступ. Він почне діяти, коли ви додасте новий файл.</p></div></Sec>}
          {at === 'safe' ? <><PinCode /><Stored /></> : at === 'notes' ? <Notes /> : at === 'time' ? <Time /> : null}
        </div>}
      {(!at || (wide && first)) && <Version />}
    </>
  );
}
