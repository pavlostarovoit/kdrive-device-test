/** Що змінилося у версіях застосунку. Перелік лежить окремим файлом, щоб стара версія могла показати зміни нової. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { all, getLocal, setLocal } from './store.ts';
import { Btn } from './ui.tsx';

interface Release { v: string; t: string[] }

const newer = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((s) => s.split('.').map(Number));
  const i = x.findIndex((n, j) => n !== y[j]);
  return i >= 0 && x[i] > y[i];
};

/** `since` — показати лише новіші версії. `fresh` — узяти перелік із сервера, а не зі збереженої версії. */
export function News({ since, fresh, onClose, onUpdate }: { since?: string; fresh?: boolean; onClose: () => void; onUpdate?: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [list, set] = useState<Release[] | null | undefined>();
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    let on = true;
    void fetch(fresh ? `./changes.json?at=${Date.now()}` : './changes.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((x) => on && set(x));
    return () => {
      on = false;
      d.close();
    };
  }, []);
  const seen = list?.filter((r) => !since || newer(r.v, since));
  return (
    <dialog ref={box} class="x-news" aria-label="Що нового" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>Що нового</h2>
      <div class="x-news-m" tabIndex={0}>
        {list === undefined ? <p>Завантажую…</p> : !seen?.length ? <p>{list ? 'Опису змін немає.' : 'Не вдалося завантажити опис. Перевірте мережу.'}</p>
          : seen.map((r) => <section key={r.v}><h3>Версія {r.v}</h3><ul>{r.t.map((x) => <li key={x}>{x}</li>)}</ul></section>)}
      </div>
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
