/** Перший запуск: нова база або база з файлу; екран входу після «Вийти». */
import { takeFiles, useIncoming } from './incoming.ts';
import { KeyFilePick, wantsKey } from './keyfile.tsx';
import { markSeen } from './news.tsx';
import { Erase } from './erase.tsx';
import type * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { CoreError, createVault, MIN_PASSWORD_LENGTH, readBackup, unlockVault, type Bytes, type KeyFile, type VaultFile } from '../../core/src/index.ts';
import { getLocal, guest, live, loadFile, me, openStore, readAllNews, setLocal, setVault, theVault } from './store.ts';
import { byOrder } from './domain.ts';
import { checkPin, hasPin, pinLength, pinWait, resetTries } from './pin.ts';
import { explain, readFile } from './exchange.tsx';
import { checkGuestFile, hasParts, isShared, openPart, takeGuestFile } from './guest.ts';
import { Btn, Chips, Link, Text } from './ui.tsx';
import { addPerson, badCode, CodeField, EditCode } from './person.tsx';

export const Logo = () => <svg class="a-logo" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.25"><circle cx="7" cy="10" r="5.75" /><circle cx="13" cy="10" r="5.75" /></svg>;
const Page = ({ title, children }: { title: string; children: preact.ComponentChildren }) => <div class="x-start"><div class="x-card"><Logo /><h1>{title}</h1>{children}</div></div>;
const keep = () => void navigator.storage?.persist?.().catch(() => false);
/** Після оновлення: ID замість імені, з яким людина працювала досі. */
export function AskCode() {
  const p = me()!;
  return (
    <Page title="Вкажіть свій ID">
      <p>Замість імен тепер використовуються ID. Ваш ID замінить «{p.f.name}» у підписах, протоколах та інших записах.</p>
      <EditCode p={p} />
    </Page>
  );
}

export function Start({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'' | 'new' | 'file' | 'key' | 'who'>('');
  const [name, setName] = useState('');
  const [p1, set1] = useState('');
  const [p2, set2] = useState('');
  const [key, setKey] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const [file, setFile] = useState<{ name: string; bytes: Bytes; vault: VaultFile; shared: boolean; parts: boolean } | null>(null);
  const [rec, setRec] = useState(false);
  const [kf, setKf] = useState<KeyFile | null>(null);

  const create = async () => {
    setBusy(true);
    say('');
    try {
      const { vault, keys, recoveryKey } = await createVault(p1);
      await openStore(keys);
      await setVault(vault);
      await addPerson(name, true);
      keep();
      setKey(recoveryKey);
      setMode('key');
    } catch {
      say('Не вдалося створити базу. Можливо, браузер у приватному режимі або на пристрої немає місця.');
    }
    setBusy(false);
  };
  const choose = async (f?: File) => {
    if (!f) return;
    try {
      const bytes = await readFile(f);
      setFile({ name: f.name, bytes, vault: readBackup(bytes).vault, shared: isShared(bytes), parts: hasParts(bytes) });
      say('');
    } catch (e) {
      setFile(null);
      say(explain(e));
    }
  };
  // Застосунок відкрили самим файлом: лишається ввести пароль.
  const came = useIncoming();
  useEffect(() => {
    if (!came || (mode !== '' && mode !== 'file')) return;
    setMode('file');
    void choose(takeFiles().at(-1));
  }, [came, mode]);
  const open = async () => {
    setBusy(true);
    say('');
    try {
      let part = file!.shared ? file!.bytes : null;
      const keys = await unlockVault(file!.vault, rec ? { recoveryKey: p1 } : { password: p1, keyFile: kf ?? undefined }).catch(async (e) => {
        // Пароль не від усієї бази: можливо, він від частини, яку надали цій людині.
        const own = !rec && e instanceof CoreError && ['wrong-secret', 'key-file-needed', 'wrong-key-file'].includes(e.code) ? await openPart(file!.bytes, p1) : null;
        if (!own) throw e;
        part = own.bytes;
        return own.keys;
      });
      if (part) {
        await checkGuestFile(keys, part);
        await openStore(keys);
        await takeGuestFile(keys, part);
        await markSeen();
        keep();
        return onDone();
      }
      await openStore(keys);
      await setVault(file!.vault);
      const bad = (await loadFile(file!.bytes)).find((r) => !r.ok);
      await readAllNews();
      await markSeen();
      keep();
      if (bad && !bad.ok) say('Частину файлу пошкоджено. Попросіть зберегти його ще раз і додайте його в розділі «База».');
      setMode('who');
    } catch (e) {
      if (wantsKey(e) && file!.parts) say('Пароль не підходить. Якщо це пароль бази, додайте ще файл-ключ.');
      else say(!file!.shared && !file!.parts && !rec && e instanceof CoreError && e.code === 'wrong-secret'
        ? 'Пароль не підходить. У цьому файлі немає доступів для окремих людей: якщо вам надали доступ, попросіть новий файл бази.' : explain(e));
    }
    setBusy(false);
  };

  if (mode === 'key') {
    return (
      <Page title="Ключ відновлення">
        <p>Відкриє базу, якщо пароль забудуть. Запишіть або надрукуйте його й зберігайте окремо від пристрою. Більше його не буде показано.</p>
        <div class="n-key">{key}</div>
        <Link onClick={() => void navigator.clipboard?.writeText(key).then(() => say('Скопійовано.'), () => say('Скопіюйте вручну.'))}>Скопіювати</Link>
        <label class="b-ck"><input type="checkbox" checked={ok} onChange={() => setOk(!ok)} /><span>Ключ збережено</span></label>
        <Btn off={!ok} onClick={onDone}>Перейти до застосунку</Btn>
        {msg && <p role="status">{msg}</p>}
      </Page>
    );
  }
  if (mode === 'who') {
    const people = live('person').filter((p) => !p.f.guest).sort(byOrder);
    return (
      <Page title="Хто працює на цьому пристрої">
        <p>Від цього імені буде підписано протоколи.</p>
        <Chips label="Люди" value="" opts={people.map((p) => ({ v: p.id, name: p.f.name }))} onPick={(id) => void setLocal('me', id).then(onDone)} />
        <CodeField name="Або новий ID" value={name} onInput={setName} note="3 символи: літери або цифри" />
        {[...name].length === 3 && badCode(name) && <p role="status" class="n-e">{badCode(name)}</p>}
        <Btn off={!!badCode(name)} onClick={() => void addPerson(name, true).then(onDone)}>Додати й продовжити</Btn>
        {msg && <p role="status" class="n-e">{msg}</p>}
      </Page>
    );
  }
  if (mode === 'new') {
    const short = [...p1].length < MIN_PASSWORD_LENGTH;
    const why = [...name].length < 3 ? 'Вкажіть ID: 3 символи.' : short ? `Пароль: щонайменше ${MIN_PASSWORD_LENGTH} символів.` : p1 !== p2 ? 'Паролі не збігаються.' : '';
    return (
      <Page title="Нова база">
        <form onSubmit={(e) => { e.preventDefault(); if (!why && !busy) void create(); }}>
          <CodeField value={name} onInput={setName} note="3 символи: літери або цифри. Ним підписують протоколи." />
          <Text name="Пароль бази" type="password" auto="new-password" value={p1} onInput={set1} note="Ним шифрується файл бази. Він потрібен, щоб відкрити її на іншому пристрої." />
          <Text name="Пароль ще раз" type="password" auto="new-password" value={p2} onInput={set2} />
          <div class="a-cs"><button type="submit" class="a-b" disabled={!!why || busy}>{busy ? 'Створюю…' : 'Створити базу'}</button><Btn second onClick={() => setMode('')}>Назад</Btn></div>
          {(msg || why) && <p role="status" class={msg ? 'n-e' : ''}>{msg || why}</p>}
        </form>
      </Page>
    );
  }
  if (mode === 'file') {
    return (
      <Page title="База з файлу">
        <form onSubmit={(e) => { e.preventDefault(); if (file && p1 && !busy) void open(); }}>
          <p>Виберіть файл .prtb, збережений на іншому пристрої.</p>
          <label class="a-b a-b2 a-file"><input type="file" data-role="open" onChange={(e) => void choose(e.currentTarget.files?.[0])} />{file ? 'Вибрати інший файл' : 'Вибрати файл'}</label>
          {file && <p>{file.name}</p>}
          {file && <Text name={rec ? 'Ключ відновлення' : file.shared || file.parts ? 'Ваш пароль' : 'Пароль бази'} type={rec ? 'text' : 'password'} auto={rec ? 'off' : 'current-password'} value={p1} onInput={set1} />}
          {file?.vault.password.keyFile && !rec && <KeyFilePick value={kf} onPick={setKf} note={file.parts ? 'Лише для адмінів, разом із паролем бази' : undefined} />}
          {file && !file.shared && <Link onClick={() => { setRec(!rec); set1(''); }}>{rec ? 'Увести пароль' : 'Увести ключ відновлення'}</Link>}
          <div class="a-cs"><button type="submit" class="a-b" disabled={!file || !p1 || busy}>{busy ? 'Відкриваю…' : 'Відкрити'}</button><Btn second onClick={() => { setMode(''); say(''); }}>Назад</Btn></div>
          {msg && <p role="status" class="n-e">{msg}</p>}
        </form>
      </Page>
    );
  }
  const ios = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  return (
    <Page title="LIMS">
      <p>Дані зберігаються на цьому пристрої й працюють без інтернету. Між пристроями їх передають одним зашифрованим файлом.</p>
      {ios && <div class="n-note"><p>Спершу додайте застосунок на екран «Домівка»: «Поділитися», потім «На початковий екран». Відкрийте його звідти й лише тоді створюйте базу: у Safari вона була б окремою.</p></div>}
      <Btn onClick={() => { set1(''); setMode('new'); }}>Створити нову базу</Btn>
      <Btn second onClick={() => { set1(''); setMode('file'); }}>Відкрити базу з файлу</Btn>
    </Page>
  );
}

export function Locked({ onDone }: { onDone: () => void }) {
  // Після «Вийти» потрібен пароль, після блокування досить PIN-коду.
  const [mode, setMode] = useState<'pin' | 'password' | 'key'>(hasPin() && !getLocal('locked', false) ? 'pin' : 'password');
  const canPin = hasPin() && !getLocal('locked', false);
  const [p, set] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const [wait, setWait] = useState(pinWait());
  const input = useRef<HTMLFormElement>(null);
  const [kf, setKf] = useState<KeyFile | null>(null);
  const need = mode === 'password' && !!theVault().password.keyFile;
  useEffect(() => {
    const t = setInterval(() => setWait(pinWait()), 500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => input.current?.querySelector('input')?.focus(), [mode, busy, wait > 0]);
  const pick = (m: typeof mode) => {
    setMode(m);
    set('');
    say('');
  };
  const enter = async (v = p) => {
    setBusy(true);
    say('');
    try {
      if (mode === 'pin') {
        if (!(await checkPin(v))) {
          set('');
          setWait(pinWait());
          say('PIN-код не підходить.');
          setBusy(false);
          return;
        }
      } else {
        await unlockVault(theVault(), mode === 'key' ? { recoveryKey: v } : { password: v, keyFile: kf ?? undefined });
        await resetTries();
      }
      await setLocal('locked', false);
      onDone();
    } catch (e) {
      say(explain(e));
      setBusy(false);
    }
  };
  const type = (v: string) => {
    if (mode !== 'pin') return set(v);
    const d = v.replace(/\D/g, '').slice(0, pinLength());
    set(d);
    if (d.length === pinLength()) void enter(d);
  };
  const off = !p || busy || (need && !kf) || (mode === 'pin' && wait > 0);
  return (
    <div class="x-start"><form ref={input} class="x-card" onSubmit={(e) => { e.preventDefault(); if (!off) void enter(); }}>
      <h1>LIMS</h1>
      {mode === 'pin'
        ? <label class="n-f x-pin"><span>PIN-код</span><input type="password" inputMode="numeric" autocomplete="off" disabled={busy || wait > 0} value={p} onInput={(e) => { type(e.currentTarget.value); }} /></label>
        : <Text name={mode === 'key' ? 'Ключ відновлення' : guest() ? 'Ваш пароль' : 'Пароль бази'} type={mode === 'key' ? 'text' : 'password'} auto="current-password" value={p} onInput={type} />}
      {need && <KeyFilePick value={kf} onPick={setKf} />}
      {(wait > 0 && mode === 'pin' || msg) && <p role="status" class="n-e">{wait > 0 && mode === 'pin' ? `Забагато спроб. Повторіть через ${wait} с або введіть пароль бази.` : msg}</p>}
      <button type="submit" class="a-b" disabled={off}>{busy ? 'Перевіряю…' : 'Увійти'}</button>
      {mode === 'pin' ? <Link onClick={() => pick('password')}>{guest() ? 'Увійти паролем' : 'Увійти паролем бази'}</Link>
        : !guest() && <Link onClick={() => pick(mode === 'key' ? 'password' : 'key')}>{mode === 'key' ? 'Увести пароль' : 'Увести ключ відновлення'}</Link>}
      {mode !== 'pin' && canPin && <Link onClick={() => pick('pin')}>Увести PIN-код</Link>}
      <Erase link />
    </form></div>
  );
}
