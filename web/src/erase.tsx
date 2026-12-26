/** Стирання даних застосунку в цьому браузері: з налаштувань і з екрана входу. */
import { useState } from 'preact/hooks';
import { isOpen, syncState, wipe } from './store.ts';
import { plural } from './domain.ts';
import { Btn, go, Link } from './ui.tsx';

export function Erase({ link }: { link?: boolean }) {
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  const left = isOpen() ? syncState().unsaved : 0;
  const erase = () => void wipe().then(() => {
    sessionStorage.clear();
    location.hash = '';
    location.reload();
  }, () => setMsg('Закрийте інші вкладки застосунку й повторіть.'));
  if (!ask) return link ? <Link onClick={() => setAsk(true)}>Стерти дані браузера</Link> : <div class="a-cs"><Btn second danger onClick={() => setAsk(true)}>Стерти дані браузера</Btn></div>;
  return (
    <div class="n-note" role="alert">
      <p>Стерти базу, фото, PIN-код і налаштування застосунку в цьому браузері? {left ? `${plural(left, 'зміну', 'зміни', 'змін')} не збережено у файл бази, повернути це буде неможливо.` : 'Повернути дані можна буде лише зі збереженого файлу бази.'}</p>
      <div class="a-cs"><Btn second danger onClick={erase}>Стерти назавжди</Btn>{left > 0 && !link && <Btn second onClick={() => go('/today/sync')}>Спершу зберегти базу</Btn>}<Btn second onClick={() => setAsk(false)}>Не стирати</Btn></div>
      {msg && <p>{msg}</p>}
    </div>
  );
}
