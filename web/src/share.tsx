/** Доступ до запису: кому його надано й на якому рівні. */
import { useState } from 'preact/hooks';
import { MIN_PASSWORD_LENGTH } from '../../core/src/index.ts';
import { find, isUnsaved, save, type Mode, type Rec } from './store.ts';
import { titleOf } from './domain.ts';
import { addGuest, guests, passwordTaken, shareOf, type Share } from './guest.ts';
import { Btn, go, Link, Select, Text, Modal } from './ui.tsx';
import { badCode, CodeField } from './person.tsx';

export const TAKEN = 'Цей пароль уже відкриває іншу частину бази. Задайте інший.';
const MODES = [{ v: '', name: 'Немає доступу' }, { v: 'view', name: 'Перегляд' }, { v: 'edit', name: 'Редагування' }];
export const setShare = (p: Rec, id: string, s: Share | null): Promise<void> => save('person', p.id, { [`share.${id}`]: s });

/** Літери й цифри, які не плутають між собою, коли пароль диктують. */
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const strong = (): string => {
  const out: string[] = [];
  while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 16) out.push(ABC[b % 31]);
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
};

/** Чи відкриває доступ до виробу, матеріалу чи обладнання також протоколи про нього. */
export function WithProtos({ p, r }: { p: Rec; r: Rec }) {
  const s = shareOf(p, r.id);
  return s && r.e !== 'proto' ? <label class="b-ck"><input type="checkbox" checked={!!s.p} onChange={() => void setShare(p, r.id, { ...s, p: !s.p })} /><span>Разом із протоколами</span></label> : null;
}
export function Level({ p, r }: { p: Rec; r: Rec }) {
  const s = shareOf(p, r.id);
  const name = `${p.f.name}: доступ до ${titleOf(r)}`;
  return (
    <span class="x-lvl">
      <Select label={name} value={s?.m ?? ''} opts={MODES} onPick={(m) => void setShare(p, r.id, m ? { ...s, m: m as Mode } : null)} />
    </span>
  );
}

/** Нова людина: ID і пароль, яким вона відкриє базу. */
export function NewGuest({ onDone, onCancel }: { onDone: (id: string) => void; onCancel?: () => void }) {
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
    <Modal title={`Доступ до ${titleOf(r)}`} onClose={onClose}><div class="x-share">
      <p>Людина побачить цей запис із коментарями й те, що до нього прив'язано. Решту її пароль не відкриває.</p>
      {list.map((p) => <div class="a-row" key={p.id}><span class="a-rt"><strong>{p.f.name}</strong><WithProtos p={p} r={r} /></span><Level p={p} r={r} /></div>)}
      {add || !list.length ? <NewGuest onDone={(id) => { setAdd(false); void setShare(find(id)!, r.id, { m: 'view' }); }} onCancel={list.length ? () => setAdd(false) : undefined} /> : <Link onClick={() => setAdd(true)}>+ Нова людина</Link>}
      {open.some(isUnsaved) && <p>Доступ подіє, коли ви збережете базу у файл, а людина його додасть.</p>}
      <div class="a-cs"><Btn second onClick={onClose}>Готово</Btn>{open.some(isUnsaved) && <Btn second onClick={() => go('/file')}>Зберегти базу у файл</Btn>}</div>
    </div></Modal>
  );
}
