/** Керування доступом: кому надано записи, що людина побачить і яким паролем відкриє базу. */
import { useState } from 'preact/hooks';
import { MIN_PASSWORD_LENGTH } from '../../core/src/index.ts';
import { find, remove, save, useStore, type Mode, type Rec } from './store.ts';
import { titleOf, plural } from './domain.ts';
import { addGuest, describeScope, guests, passwordTaken, setGuestPassword, shareOf, sharesOf, type Share } from './guest.ts';
import { Ask, Btn, Empty, go, Link, Menu, pathOf, RecRow, Sec, Select, Text } from './ui.tsx';
import { badCode, CodeField, EditCode } from './person.tsx';

export const TAKEN = 'Цей пароль уже відкриває іншу частину бази. Задайте інший.';
const MODES = [{ v: '', name: 'Немає доступу' }, { v: 'view', name: 'Перегляд' }, { v: 'edit', name: 'Редагування' }];
const setShare = (p: Rec, id: string, s: Share | null): Promise<void> => save('person', p.id, { [`share.${id}`]: s });

/** Літери й цифри, які не плутають між собою, коли пароль диктують. */
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const strong = (): string => {
  const out: string[] = [];
  while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 16) out.push(ABC[b % 31]);
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
};

function Level({ p, r }: { p: Rec; r: Rec }) {
  const s = shareOf(p, r.id);
  const name = `${p.f.name}: доступ до ${titleOf(r)}`;
  return (
    <span class="x-lvl">
      {s && r.e !== 'proto' && <label class="b-ck"><input type="checkbox" checked={!!s.p} onChange={() => void setShare(p, r.id, { ...s, p: !s.p })} /><span>Разом із протоколами</span></label>}
      <Select label={name} value={s?.m ?? ''} opts={MODES} onPick={(m) => void setShare(p, r.id, m ? { ...s, m: m as Mode } : null)} />
    </span>
  );
}

/** Нова людина: ID і пароль, яким вона відкриє базу. */
function NewGuest({ onDone, onCancel }: { onDone: (id: string) => void; onCancel?: () => void }) {
  const [code, setCode] = useState('');
  const [pass, setPass] = useState(strong);
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const bad = badCode(code);
  const short = [...pass].length < MIN_PASSWORD_LENGTH;
  return (
    <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (bad || short || busy) return; setBusy(true); void passwordTaken(pass).then((no) => (no ? say(TAKEN) : addGuest(code, pass).then(onDone))).finally(() => setBusy(false)); }}>
      <CodeField name="ID людини" value={code} onInput={setCode} note="3 символи: літери або цифри" />
      {[...code].length === 3 && bad && <p role="status" class="n-e">{bad}</p>}
      <Text name="Пароль людини" value={pass} onInput={(v) => { setPass(v); say(''); }} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів. Запишіть зараз: потім його можна лише змінити. Передайте окремо від файлу. Пароль бази людині не потрібен і відкрив би їй усе.`} />
      {msg && <p role="status" class="n-e">{msg}</p>}
      <div class="a-cs"><button type="submit" class="a-b" disabled={!!bad || short || busy}>{busy ? 'Створюю…' : 'Додати людину'}</button>{onCancel && <Btn second onClick={onCancel}>Скасувати</Btn>}</div>
    </form>
  );
}

/** Доступ до одного запису: відкривається з меню «⋯». */
export function ShareBox({ r, onClose }: { r: Rec; onClose: () => void }) {
  const [add, setAdd] = useState(false);
  const list = guests();
  const open = list.filter((p) => shareOf(p, r.id));
  return (
    <div class="n-note a-calm x-share">
      <h3>Доступ до {titleOf(r)}</h3>
      <p>Людина побачить цей запис і те, що до нього прив'язано. Решту її пароль не відкриває.</p>
      {list.map((p) => <div class="a-row" key={p.id}><span class="a-rt"><strong>{p.f.name}</strong></span><Level p={p} r={r} /></div>)}
      {add || !list.length ? <NewGuest onDone={(id) => { setAdd(false); void setShare(find(id)!, r.id, { m: 'view' }); }} onCancel={list.length ? () => setAdd(false) : undefined} /> : <Link onClick={() => setAdd(true)}>+ Нова людина</Link>}
      {open.length > 0 && <><p>Доступ подіє, коли ви збережете базу у файл, а людина його додасть.</p><Link onClick={() => go('/today/sync')}>Перейти до збереження</Link></>}
      <div class="a-cs"><Btn second onClick={onClose}>Готово</Btn></div>
    </div>
  );
}

function Guest({ p }: { p: Rec }) {
  const [act, setAct] = useState<'' | 'id' | 'pass' | 'del'>('');
  const [see, setSee] = useState(false);
  const [pass, setPass] = useState('');
  const [msg, say] = useState('');
  const own = sharesOf(p);
  const all = describeScope(p);
  const close = () => setAct('');
  return (
    <Sec title={p.f.name} action={<Menu plain label={`Дії: ${p.f.name}`} items={[{ name: 'Змінити ID', go: () => setAct('id') }, { name: 'Змінити пароль', go: () => { setPass(strong()); setAct('pass'); } }, { name: 'Видалити', go: () => setAct('del'), del: true }]} />}>
      <div class="a-box">
        {act === 'id' && <div class="a-pad x-line"><EditCode p={p} name="ID" onDone={close} onCancel={close} /></div>}
        {act === 'pass' && <div class="a-pad x-line x-idf"><Text name="Новий пароль людини" value={pass} onInput={setPass} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів. Діятиме для наступних файлів бази; раніше збережені відкриває старий.`} />
          <div class="a-cs"><Btn off={[...pass].length < MIN_PASSWORD_LENGTH} onClick={() => void passwordTaken(pass, p.id).then(async (no) => { if (no) return say(TAKEN); await setGuestPassword(p, pass); say('Пароль змінено. Збережіть базу у файл і передайте його людині.'); close(); })}>Змінити пароль</Btn><Btn second onClick={close}>Скасувати</Btn></div></div>}
        {act === 'del' && <div class="a-ask"><Ask text={`Видалити ${p.f.name}? Змін від цієї людини база більше не прийме. Файл, який вона вже має, у неї лишиться.`} yes="Видалити" onYes={() => { close(); void remove(p); }} onNo={close} /></div>}
        {own.map(({ r }) => <RecRow key={r.id} r={r} action={<Level p={p} r={r} />} />)}
        {!own.length && <Empty>Записів ще не надано. Відкрийте запис і виберіть у меню «⋯» «Надати доступ».</Empty>}
        {see && all.filter((r) => !own.some((x) => x.r.id === r.id)).map((r) => <RecRow key={r.id} r={r} onClick={() => go(pathOf(r))} />)}
        {all.length > own.length && <div class="a-pad x-top">
          <Link onClick={() => setSee(!see)}>{see ? 'Сховати прив\'язане' : `Людина також побачить прив'язане: ${plural(all.length - own.length, 'запис', 'записи', 'записів')}`}</Link>
        </div>}
      </div>
      {msg && <p role="status">{msg}</p>}
    </Sec>
  );
}

export function Access() {
  useStore();
  const [add, setAdd] = useState(false);
  const list = guests();
  return (
    <>
      <Sec title="Доступ до окремих записів" action={list.length > 0 && !add && <Link onClick={() => setAdd(true)}>+ Нова людина</Link>}><div class="a-box a-pad">
        <p>Файл бази один для всіх. Людина відкриває його своїм паролем і бачить лише надані записи й те, що до них прив'язано. Решта бази в її браузер не потрапляє.</p>
        <p>Після зміни доступів <Link onClick={() => go('/today/sync')}>збережіть базу у файл</Link> і передайте його людині.</p>
        <p>Її зміни повертаються окремим файлом: додайте його у вкладці «Обмін». База прийме правки лише до записів із доступом «Редагування».</p>
        <p>Хто знає пароль бази, бачить усе. У файлі, який отримує людина, є вся база, зашифрована цим паролем, тому він має бути довгим і відомим лише адмінам. Дані, які людина вже бачила, забрати неможливо.</p>
        {(add || !list.length) && <NewGuest onDone={() => setAdd(false)} onCancel={list.length ? () => setAdd(false) : undefined} />}
      </div></Sec>
      {list.map((p) => <Guest key={p.id} p={p} />)}
    </>
  );
}
