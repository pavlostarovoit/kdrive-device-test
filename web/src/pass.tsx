/** Пароль бази, файл-ключ і ключ відновлення: чим відкривають файл бази. */
import { useState } from 'preact/hooks';
import { changePassword, MIN_PASSWORD_LENGTH, type KeyFile } from '../../core/src/index.ts';
import { setVault, theVault } from './store.ts';
import { explain } from './explain.ts';
import { Btn, Sec, Text } from './ui.tsx';
import { TAKEN } from './share.tsx';
import { passwordTaken } from './guest.ts';
import { KeyFileBox, KeyFilePick } from './keyfile.tsx';

export function Safety() {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState('');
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
    <div class="a-two"><div class="a-g">
      <Sec title="Змінити пароль"><div class="a-box a-pad"><Text name="Поточний пароль" type="password" auto="current-password" value={a} onInput={setA} />{need && <KeyFilePick value={kf} onPick={setKf} />}<Text name="Новий пароль" type="password" auto="new-password" value={b} onInput={setB} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів`} />
        <div class="a-cs"><Btn second off={busy || !a || (need && !kf) || [...b].length < MIN_PASSWORD_LENGTH} onClick={() => void change()}>{busy ? 'Змінюю…' : 'Змінити пароль'}</Btn></div>{msg && <p role="status">{msg}</p>}</div></Sec>
      <Sec title="Що захищено"><div class="a-box a-pad"><p>Файл бази зашифровано: без пароля чи ключа відновлення його не прочитати.</p><p>Хто знає пароль бази, бачить усе, навіть якщо отримав файл для окремих записів. Пароль має бути довгим і відомим лише адмінам.</p></div></Sec>
    </div><div class="a-g"><KeyFileBox /></div></div>
  );
}
