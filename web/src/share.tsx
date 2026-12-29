/** Керування доступом: кому надано записи, що людина побачить, її файл і пароль. */
import { useState } from 'preact/hooks';
import { MIN_PASSWORD_LENGTH } from '../../core/src/index.ts';
import { find, remove, save, useStore, type Mode, type Rec } from './store.ts';
import { titleOf, when, plural } from './domain.ts';
import { addGuest, describeScope, guests, makeGuestFile, setGuestPassword, shareOf, sharesOf, type Share } from './guest.ts';
import { SaveFile } from './exchange.tsx';
import { Ask, Btn, Empty, go, Link, Menu, pathOf, RecRow, Sec, Select, Text } from './ui.tsx';
import { badCode, CodeField, EditCode } from './person.tsx';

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

/** Нова людина: ID і пароль, яким вона відкриє свій файл. */
function NewGuest({ onDone, onCancel }: { onDone: (id: string) => void; onCancel?: () => void }) {
  const [code, setCode] = useState('');
  const [pass, setPass] = useState(strong);
  const [busy, setBusy] = useState(false);
  const bad = badCode(code);
  const short = [...pass].length < MIN_PASSWORD_LENGTH;
  return (
    <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (bad || short || busy) return; setBusy(true); void addGuest(code, pass).then(onDone).finally(() => setBusy(false)); }}>
      <CodeField name="ID людини" value={code} onInput={setCode} note="3 символи: літери або цифри" />
      {[...code].length === 3 && bad && <p role="status" class="n-e">{bad}</p>}
      <Text name="Пароль людини" value={pass} onInput={setPass} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів. Запишіть зараз: потім його можна лише змінити. Передайте окремо від файлу. Пароль вашої бази людині не потрібен.`} />
      <div class="a-cs"><button type="submit" class="a-b" disabled={!!bad || short || busy}>{busy ? 'Створюю…' : 'Додати людину'}</button>{onCancel && <Btn second onClick={onCancel}>Скасувати</Btn>}</div>
    </form>
  );
}

export const GuestFile = ({ p }: { p: Rec }) => <SaveFile label={`Зберегти файл для ${p.f.name}`} make={() => makeGuestFile(p)} onSaved={() => save('person', p.id, { given: Date.now() })} />;

/** Доступ до одного запису: відкривається з меню «⋯». */
export function ShareBox({ r, onClose }: { r: Rec; onClose: () => void }) {
  const [add, setAdd] = useState(false);
  const list = guests();
  const open = list.filter((p) => shareOf(p, r.id));
  return (
    <div class="n-note a-calm x-share">
      <h3>Доступ до {titleOf(r)}</h3>
      <p>Людина побачить цей запис і те, що до нього прив'язано. Решти бази в її файлі немає.</p>
      {list.map((p) => <div class="a-row" key={p.id}><span class="a-rt"><strong>{p.f.name}</strong></span><Level p={p} r={r} /></div>)}
      {add || !list.length ? <NewGuest onDone={(id) => { setAdd(false); void setShare(find(id)!, r.id, { m: 'view' }); }} onCancel={list.length ? () => setAdd(false) : undefined} /> : <Link onClick={() => setAdd(true)}>+ Нова людина</Link>}
      {open.length > 0 && <p>Зміни доступу подіють, коли людина додасть новий файл.</p>}
      {open.map((p) => <GuestFile key={p.id} p={p} />)}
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
        {act === 'pass' && <div class="a-pad x-line x-idf"><Text name="Новий пароль людини" value={pass} onInput={setPass} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів. Діятиме для наступних файлів; раніше збережені відкриває старий.`} />
          <div class="a-cs"><Btn off={[...pass].length < MIN_PASSWORD_LENGTH} onClick={() => void setGuestPassword(p, pass).then(() => { say('Пароль змінено. Збережіть для людини новий файл.'); close(); })}>Змінити пароль</Btn><Btn second onClick={close}>Скасувати</Btn></div></div>}
        {act === 'del' && <div class="a-ask"><Ask text={`Видалити ${p.f.name}? Змін від цієї людини база більше не прийме. Файл, який вона вже має, у неї лишиться.`} yes="Видалити" onYes={() => { close(); void remove(p); }} onNo={close} /></div>}
        {own.map(({ r }) => <RecRow key={r.id} r={r} action={<Level p={p} r={r} />} />)}
        {!own.length && <Empty>Записів ще не надано, тому файла для {p.f.name} ще немає. Відкрийте запис і виберіть у меню «⋯» «Надати доступ».</Empty>}
        {see && all.filter((r) => !own.some((x) => x.r.id === r.id)).map((r) => <RecRow key={r.id} r={r} onClick={() => go(pathOf(r))} />)}
        {own.length > 0 && <div class="a-pad x-top">
          {all.length > own.length && <Link onClick={() => setSee(!see)}>{see ? 'Сховати прив\'язане' : `Людина також побачить прив'язане: ${plural(all.length - own.length, 'запис', 'записи', 'записів')}`}</Link>}
          <GuestFile p={p} />
          <p>{p.f.given ? `Останній файл: ${when(p.f.given)}. ` : ''}Після зміни записів або доступу збережіть новий.</p>
        </div>}
        {!own.length && p.f.given && <div class="a-pad x-top"><GuestFile p={p} /><p>Доступ забрано. Щоб записи зникли в людини, вона має додати цей файл.</p></div>}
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
        <p>Людина отримує власний файл зі своїм паролем. У ньому лише надані записи й те, що до них прив'язано, тому решти даних на її пристрої немає навіть у зашифрованому вигляді.</p>
        <p>Її зміни повертаються таким самим файлом: додайте його у вкладці «Обмін». База прийме правки лише до записів із доступом «Редагування».</p>
        <p>Хто знає пароль вашої бази, бачить усе. Дані, які людина вже бачила, забрати неможливо.</p>
        {(add || !list.length) && <NewGuest onDone={() => setAdd(false)} onCancel={list.length ? () => setAdd(false) : undefined} />}
      </div></Sec>
      {list.map((p) => <Guest key={p.id} p={p} />)}
    </>
  );
}
