/** Що змінилося у версіях застосунку. Перелік лежить окремим файлом, щоб стара версія могла показати зміни нової. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { all, getLocal, setLocal } from './store.ts';
import { Btn, Link } from './ui.tsx';

interface Release { v: string; t: string[] }

const newer = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((s) => s.split('.').map(Number));
  const i = x.findIndex((n, j) => n !== y[j]);
  return i >= 0 && x[i] > y[i];
};

/** Перелік змін за версіями. `since` — новіші за цю версію позначено; `only` — решти не показувати. `few` — спершу кілька останніх. */
export function Releases({ since, only, fresh, few }: { since?: string | null; only?: boolean; fresh?: boolean; few?: boolean }) {
  const [list, set] = useState<Release[] | null | undefined>();
  const [max, setMax] = useState(few ? 5 : Infinity);
  useEffect(() => {
    let on = true;
    // `fresh` — узяти перелік із сервера, а не зі збереженої версії.
    void fetch(fresh ? `./changes.json?at=${Date.now()}` : './changes.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((x) => on && set(x));
    return () => { on = false; };
  }, []);
  const seen = list?.filter((r) => !only || !since || newer(r.v, since));
  if (list === undefined) return <p>Завантажую…</p>;
  if (!seen?.length) return <p>{list ? 'Опису змін немає.' : 'Не вдалося завантажити опис. Перевірте мережу.'}</p>;
  return <>{seen.slice(0, max).map((r) => <section key={r.v}><h3>Версія {r.v}{!only && since && newer(r.v, since) && <b class="a-n">Нове</b>}</h3><ul>{r.t.map((x) => <li key={x}>{x}</li>)}</ul></section>)}{seen.length > max && <Link onClick={() => setMax(Infinity)}>Показати давніші версії</Link>}</>;
}

/** `past` — показати й давніші версії, позначивши нове. */
export function News({ since, fresh, past, onClose, onUpdate }: { since?: string; fresh?: boolean; past?: boolean; onClose: () => void; onUpdate?: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={box} class="x-news" aria-label="Що нового" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>Що нового</h2>
      <div class="x-news-m" tabIndex={0}><Releases since={since} only={!past} few={past} fresh={fresh} /></div>
      <div class="a-cs">{onUpdate && <Btn onClick={onUpdate}>Оновити</Btn>}<Btn second={!!onUpdate} onClick={onClose}>Закрити</Btn></div>
    </dialog>
  );
}

/** Версія, після якої людина ще не бачила змін; null — показувати нічого. */
export function unseen(): string | null {
  const was = getLocal('version', '');
  if (was === __BUILD__) return null;
  // У щойно створеній базі розповідати про зміни нема кому.
  if (was || all('type').length || all('item').length || all('proto').length) return was || '0.7.0';
  void setLocal('version', __BUILD__);
  return null;
}
export const markSeen = (): Promise<void> => setLocal('version', __BUILD__);
/** Запам'ятати оновлення для сповіщень. */
export async function told(from: string): Promise<void> {
  await setLocal('updates', [{ v: __BUILD__, from, at: Date.now() }, ...getLocal<{ v: string }[]>('updates', []).filter((x) => x.v !== __BUILD__)].slice(0, 5));
  await markSeen();
}
