/** Експериментальне: розділи, які ще доопрацьовуємо. Їх вмикають для всієї бази; збережене від цього не змінюється. */
import { all, cmpOn, guest, save } from './store.ts';
import { ORG } from './model.ts';
import { Btn, go, Sec } from './ui.tsx';

export function Labs() {
  const n = all('cmp').length;
  return (
    <div class="a-td a-one">
      <Sec title="Функції, які ще доопрацьовуємо"><div class="a-box">
        <label class="a-row x-lab"><input type="checkbox" checked={cmpOn()} onChange={(e) => void save('org', ORG, { 'lab.cmp': e.currentTarget.checked })} />
          <span class="a-rt"><strong>Порівняння</strong><span>Таблиця, у якій вироби зіставлено за останніми протоколами. Коли розділ увімкнено, він є в меню.</span>{n > 0 && <span>Збережених порівнянь: {n}. Вони залишаються в базі, навіть коли розділ вимкнено.</span>}</span></label>
      </div><p>Діє для всіх, хто працює з усією базою. На інших пристроях зміниться після обміну файлом.</p></Sec>
    </div>
  );
}

/** Адресу вимкненого розділу відкрили з посилання або закладки. */
export const Off = ({ name }: { name: string }) => (
  <>
    <div class="a-hd"><div class="a-tt"><h1>{name}</h1></div></div>
    <p>Цей розділ вимкнено. Збережені в ньому записи залишилися в базі.</p>
    {!guest() && <div class="a-cs"><Btn onClick={() => go('/file/labs')}>Відкрити експериментальні функції</Btn></div>}
  </>
);
