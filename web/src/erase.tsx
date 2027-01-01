/** Стирання даних застосунку в цьому браузері: з налаштувань і з екрана входу. */
import { useState } from 'preact/hooks';
import { guest, isOpen, syncState, wipe } from './store.ts';
import { plural } from './domain.ts';
import { unsent } from './guest.ts';
import { Btn, go, Link, Modal } from './ui.tsx';

export function Erase({ link }: { link?: boolean }) {
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  const left = !isOpen() ? 0 : guest() ? unsent().length : syncState().unsaved;
  const erase = () => void wipe().then(() => {
    sessionStorage.clear();
    location.hash = '';
    location.reload();
  }, () => setMsg('Закрийте інші вкладки застосунку й повторіть.'));
  const start = link ? <Link onClick={() => setAsk(true)}>Стерти дані браузера</Link> : <div class="a-cs"><Btn second danger onClick={() => setAsk(true)}>Стерти дані браузера</Btn></div>;
  return !ask ? start : (
    <>{start}<Modal title="Стерти дані браузера?" soft onClose={() => setAsk(false)}>
      <p>З цього браузера зникнуть база, фото, PIN-код і налаштування застосунку. {left ? `${plural(left, 'зміну', 'зміни', 'змін')} не збережено у файл, повернути це буде неможливо.` : 'Повернути дані можна буде лише зі збереженого файлу бази.'}</p>
      <div class="a-cs" data-no><Btn second danger onClick={erase}>Стерти назавжди</Btn>{left > 0 && !link && <Btn second onClick={() => go('/file')}>Спершу зберегти зміни</Btn>}<Btn second onClick={() => setAsk(false)}>Не стирати</Btn></div>
      {msg && <p role="status">{msg}</p>}
    </Modal></>
  );
}
