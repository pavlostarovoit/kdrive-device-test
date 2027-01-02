/** Зовнішні посилання й файли протоколу: те, чого немає в самій базі, наприклад протокол іншої лабораторії. */
import { useState } from 'preact/hooks';
import { sid, type Attached, type Fields } from './model.ts';
import { shownFiles } from './pages.tsx';
import { Btn, Files, Link, Sec, Text } from './ui.tsx';

interface Url { id: string; n: string; u: string }
const urls = (f: Fields): Url[] => f.urls ?? [];
const files = (f: Fields): Attached[] => f.files ?? [];
export const extOf = (f: Fields): (Url | Attached)[] => [...urls(f), ...files(f)];

/** Адресу без «https://» доповнюємо; інші схеми, наприклад javascript:, не приймаємо. */
export function webUrl(text: string): string {
  const t = String(text ?? '').trim();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname === 'localhost') ? u.href : '';
  } catch {
    return '';
  }
}
const label = (x: Url): string => {
  if (x.n) return x.n;
  try {
    const u = new URL(webUrl(x.u));
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : decodeURI(u.pathname)}`;
  } catch {
    // Знак % в адресі не завжди є кодом символу: тоді показуємо адресу як є.
    return x.u;
  }
};
const Out = ({ x, cls }: { x: Url; cls?: string }) => {
  const u = webUrl(x.u);
  return u ? <a class={cls} href={u} target="_blank" rel="noopener noreferrer">{label(x)}</a> : <>{x.n || x.u}</>;
};

/** Перелік для аркуша A4. Файл, який можна показати, стоїть далі додатком, решту лише названо. */
export const ExtList = ({ f, annex }: { f: Fields; annex?: boolean }) => (
  <div class="d-x"><table><tbody>
    {urls(f).map((x) => <tr key={x.id}><td><Out x={x} /></td><td>Посилання</td></tr>)}
    {files(f).map((x) => <tr key={x.n}><td>{x.name}</td><td>{annex && shownFiles(f).includes(x) ? `Додаток ${shownFiles(f).indexOf(x) + 1}` : 'Файл у базі'}</td></tr>)}
  </tbody></table></div>
);

export function External({ f, set }: { f: Fields; set?: (k: string, v: any) => void }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState('');
  const [u, setU] = useState('');
  if (!set && !extOf(f).length) return null;
  const ok = webUrl(u);
  const add = () => {
    set!('urls', [...urls(f), { id: sid(), n: n.trim(), u: ok }]);
    setN('');
    setU('');
    setOpen(false);
  };
  return (
    <Sec title="Зовнішні посилання й файли" action={set && !open && <Link onClick={() => setOpen(true)}>+ Посилання</Link>}>
      {urls(f).length > 0 && <div class="a-box">{urls(f).map((x) => <div class="a-row" key={x.id}><span class="a-rt"><strong class="x-fn"><Out x={x} cls="a-lk" /></strong>{x.n && <span class="x-fn">{x.u}</span>}</span>{set && <span class="a-act"><Link label={`Прибрати посилання ${label(x)}`} onClick={() => set('urls', urls(f).filter((y) => y.id !== x.id))}>Прибрати</Link></span>}</div>)}</div>}
      {open && <div class="a-box a-pad">
        <Text name="Адреса" type="url" mode="url" value={u} onInput={setU} placeholder="https://" note={u.trim() && !ok ? 'Вставте адресу сторінки або документа, наприклад https://…' : undefined} bad={!!u.trim() && !ok} />
        <Text name="Назва посилання" opt value={n} onInput={setN} />
        <div class="a-cs"><Btn second off={!ok} onClick={add}>Додати посилання</Btn><Link onClick={() => setOpen(false)}>Скасувати</Link></div>
      </div>}
      {(set || files(f).length > 0) && <Files value={files(f)} onChange={set && ((x) => set('files', x))} />}
    </Sec>
  );
}
