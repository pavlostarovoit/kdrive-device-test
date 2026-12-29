/** Файл-ключ: другий секрет адмінів поруч із паролем бази. */
import { useState } from 'preact/hooks';
import {
  CoreError, MIN_PASSWORD_LENGTH, newKeyFile, parseKeyFile, rotateVault, unlockVault,
  type KeyFile, type Secret, type VaultFile, type VaultKeys,
} from '../../core/src/index.ts';
import { adopt, theVault } from './store.ts';
import { explain } from './explain.ts';
import { passwordTaken } from './guest.ts';
import { TAKEN } from './share.tsx';
import { wall } from './time.ts';
import { Btn, go, Link, Sec, Text } from './ui.tsx';

/** Вибір файлу-ключа. Файл читається одразу й ніде не зберігається. */
export function KeyFilePick({ value, onPick, note, label = 'Вибрати файл-ключ' }: { value: KeyFile | null; onPick: (k: KeyFile | null) => void; note?: string; label?: string }) {
  const [name, setName] = useState('');
  const [bad, setBad] = useState('');
  const pick = async (f?: File) => {
    if (!f) return;
    setBad('');
    try {
      // Файл-ключ має кілька рядків: великий файл вибрали помилково.
      onPick(parseKeyFile(f.size < 10_000 ? await f.text() : ''));
      setName(f.name);
    } catch (e) {
      onPick(null);
      setBad(explain(e));
    }
  };
  return (
    <div class="n-f x-kf"><span>Файл-ключ</span>
      <label class="a-b a-b2 a-file"><input type="file" data-role="key" onChange={(e) => { const t = e.currentTarget; void pick(t.files?.[0]).then(() => (t.value = '')); }} />{value ? 'Вибрати інший' : label}</label>
      {bad ? <small class="n-e" role="status">{bad}</small> : value ? <small>{name}</small> : note && <small>{note}</small>}
    </div>
  );
}

/** На іншому пристрої замінили ключ бази: щоб читати нові файли, його треба прийняти й тут. */
export function NewKey({ vault, onDone, onCancel }: { vault: VaultFile; onDone: () => void; onCancel: () => void }) {
  const [p, set] = useState('');
  const [key, setKey] = useState<KeyFile | null>(null);
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const need = !!vault.password.keyFile && !rec;
  const enter = async () => {
    setBusy(true);
    say('');
    try {
      await adopt(await unlockVault(vault, rec ? { recoveryKey: p } : { password: p, keyFile: key ?? undefined }), vault);
      onDone();
    } catch (e) {
      say(explain(e));
      setBusy(false);
    }
  };
  return (
    <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (p && (!need || key) && !busy) void enter(); }}>
      <p>На іншому пристрої замінили ключ бази. Відкрийте файл один раз, далі цей пристрій працюватиме з новим ключем. Ваші зміни не зникнуть.</p>
      <Text name={rec ? 'Ключ відновлення' : 'Пароль бази'} type={rec ? 'text' : 'password'} auto={rec ? 'off' : 'current-password'} value={p} onInput={set} />
      {need && <KeyFilePick value={key} onPick={setKey} />}
      <Link onClick={() => { setRec(!rec); set(''); say(''); }}>{rec ? 'Увести пароль' : 'Увести ключ відновлення'}</Link>
      {msg && <p role="status" class="n-e">{msg}</p>}
      <div class="a-cs"><button type="submit" class="a-b" disabled={!p || (need && !key) || busy}>{busy ? 'Відкриваю…' : 'Прийняти новий ключ'}</button><Btn second onClick={onCancel}>Скасувати</Btn></div>
    </form>
  );
}

interface Made {
  vault: VaultFile;
  keys: VaultKeys;
  recoveryKey: string;
  /** Щойно створений файл-ключ; без нього файл-ключ вимикають. */
  file: { id: string; text: string } | null;
}
const download = ({ id, text }: { id: string; text: string }) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = `lims-kliuch-${wall(Date.now()).toISOString().slice(0, 10)}-${id.slice(0, 4)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};

/** Вмикання, заміна й вимикання. Нічого не змінюється, доки файл і ключ відновлення не збережено. */
export function KeyFileBox() {
  const has = !!theVault().password.keyFile;
  const [act, setAct] = useState<'' | 'on' | 'off'>('');
  const [p, set] = useState('');
  const [key, setKey] = useState<KeyFile | null>(null);
  const [lost, setLost] = useState(false);
  const [recovery, setRecovery] = useState('');
  const [made, setMade] = useState<Made | null>(null);
  const [again, setAgain] = useState<KeyFile | null>(null);
  const [kept, setKept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
  const [done, setDone] = useState('');
  const open = (a: typeof act) => {
    setAct(a);
    set('');
    setKey(null);
    setLost(false);
    setRecovery('');
    setMade(null);
    setAgain(null);
    setKept(false);
    say('');
    setDone('');
  };
  const secret = (): Secret => (lost ? { recoveryKey: recovery } : { password: p, keyFile: key ?? undefined });
  const prepare = async () => {
    setBusy(true);
    say('');
    try {
      const file = act === 'on' ? newKeyFile() : null;
      const next = await rotateVault(theVault(), secret(), { password: p, keyFile: file?.keyFile });
      // З ключем відновлення пароль задають новий, і він не має збігатися з паролем людини.
      if (lost && (await passwordTaken(p, theVault().vaultId))) say(TAKEN);
      else setMade({ ...next, file: file && { id: file.keyFile.id, text: file.text } });
    } catch (e) {
      say(explain(e));
    }
    setBusy(false);
  };
  const finish = async () => {
    setBusy(true);
    try {
      await adopt(made!.keys, made!.vault);
      const text = act === 'on' ? 'Файл-ключ діє.' : 'Файл-ключ вимкнено.';
      open('');
      setDone(text);
    } catch {
      say('Не вдалося зберегти. Нічого не змінено, повторіть.');
    }
    setBusy(false);
  };
  const wrong = !!made?.file && !!again && again.id !== made.file.id;
  const ready = [...p].length >= MIN_PASSWORD_LENGTH && (lost ? !!recovery : !has || !!key);
  return (
    <Sec title="Файл-ключ"><div class="a-box a-pad">
      {!act && <p>{has ? 'Файл бази відкривають пароль і файл-ключ разом. Людям із доступом до окремих записів файл-ключ не потрібен.'
        : 'Другий секрет для адмінів: крім пароля, щоб відкрити файл бази, знадобиться ще цей файл. Без нього підбирати пароль марно. Людям із доступом до окремих записів він не потрібен.'}</p>}
      {!act && <div class="a-cs"><Btn second onClick={() => open('on')}>{has ? 'Замінити файл-ключ' : 'Додати файл-ключ'}</Btn>{has && <Btn second onClick={() => open('off')}>Вимкнути</Btn>}</div>}
      {done && <div role="status"><p>{done} Тепер <Link onClick={() => go('/today/sync')}>збережіть базу у файл</Link> і передайте його на інші пристрої. Старі файли бази видаліть: вони відкриваються по-старому.</p></div>}
      {act && !made && (
        <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void prepare(); }}>
          <p>{act === 'on' ? 'Буде створено новий файл-ключ, новий ключ шифрування й новий ключ відновлення.' : 'Базу відкриватиме лише пароль. Буде створено новий ключ шифрування й новий ключ відновлення.'}</p>
          {lost && <Text name="Ключ відновлення" auto="off" value={recovery} onInput={setRecovery} />}
          <Text name={lost ? 'Новий пароль бази' : 'Пароль бази'} type={lost ? 'text' : 'password'} auto={lost ? 'off' : 'current-password'} value={p} onInput={set} note={lost ? `Щонайменше ${MIN_PASSWORD_LENGTH} символів` : undefined} />
          {has && !lost && <KeyFilePick value={key} onPick={setKey} label="Вибрати поточний файл-ключ" />}
          {has && <Link onClick={() => { setLost(!lost); set(''); say(''); }}>{lost ? 'Файл-ключ є' : 'Файл-ключ загублено'}</Link>}
          {msg && <p role="status" class="n-e">{msg}</p>}
          <div class="a-cs"><button type="submit" class="a-b" disabled={!ready || busy}>{busy ? 'Готую…' : 'Далі'}</button><Btn second onClick={() => open('')}>Скасувати</Btn></div>
        </form>
      )}
      {made && (
        <div class="x-idf">
          {made.file && <>
            <p>Збережіть файл-ключ окремо від файлу бази, наприклад на двох флешках. Не надсилайте його разом із базою.</p>
            <div class="a-cs"><Btn second onClick={() => download(made.file!)}>Зберегти файл-ключ</Btn></div>
            <KeyFilePick value={again} onPick={setAgain} label="Перевірити збережений файл" note="Виберіть щойно збережений файл, щоб переконатися, що він записався." />
            {wrong && <p role="status" class="n-e">Це інший файл-ключ. Виберіть щойно збережений.</p>}
          </>}
          <p>Новий ключ відновлення. Він відкриває базу без пароля й файлу-ключа, тому запишіть його й зберігайте окремо. Старий до нових файлів не підійде.</p>
          <div class="n-key">{made.recoveryKey}</div>
          <label class="b-ck"><input type="checkbox" checked={kept} onChange={() => setKept(!kept)} /><span>Ключ відновлення записано</span></label>
          {msg && <p role="status" class="n-e">{msg}</p>}
          <div class="a-cs"><Btn off={busy || !kept || (!!made.file && (!again || wrong))} onClick={() => void finish()}>{act === 'on' ? 'Увімкнути файл-ключ' : 'Вимкнути файл-ключ'}</Btn><Btn second onClick={() => open('')}>Скасувати</Btn></div>
        </div>
      )}
    </div></Sec>
  );
}
export const wantsKey = (e: unknown): boolean => e instanceof CoreError && e.code === 'key-file-needed';
