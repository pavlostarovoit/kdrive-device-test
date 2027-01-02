/** Коротке повідомлення внизу з дією, яку ще можна скасувати. */
import { useEffect, useState } from 'preact/hooks';
import { useStore } from './store.ts';

interface Note { text: string; act: string; go: () => void; /** Чи дію ще можна скасувати. */ on: () => boolean }
let show: (n: Note | null) => void = () => {};
export const toast = (n: Note): void => show(n);

export function Toast() {
  useStore();
  const [n, set] = useState<Note | null>(null);
  useEffect(() => {
    show = set;
    return () => void (show = () => {});
  }, []);
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => set(null), 8000);
    return () => clearTimeout(t);
  }, [n]);
  return <div class="z-to" role="status">{n?.on() && <div key={n.text}><span>{n.text}</span><button type="button" onClick={() => { n.go(); set(null); }}>{n.act}</button></div>}</div>;
}
