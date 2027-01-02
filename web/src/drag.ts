/** Перетягування секцій і полів шаблону: у межах кроку або на назву іншого кроку. Працює мишею й дотиком. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface Drag {
  id: string;
  kind: 'sec' | 'fld';
  /** Секція, у яку переносять поле. */
  sec: string;
  /** Перед якою секцією чи полем стане; довжина списку — у кінець. */
  gap: number;
  /** Крок, на назву якого наведено, або -1. */
  step: number;
}

const START = 5;
const EDGE = 56;

const find = (root: HTMLElement | null, id: string) => root?.querySelector(`[data-sec="${id}"],[data-fld="${id}"]`)?.getBoundingClientRect().top;

/** `at` — номер відкритого кроку. */
export function useDrag(at: number, onDrop: (d: Drag) => void) {
  const [drag, set] = useState<Drag | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const stop = useRef<() => void>(() => {});
  /** Натискання, яким закінчилося перетягування, не відкриває вибір кроку. */
  const moved = useRef(false);
  const seen = useRef({ at, onDrop });
  seen.current = { at, onDrop };
  const top = useRef(0);
  useEffect(() => () => stop.current(), []);

  // На час перетягування секції або відкрите поле згорнуто; те, що тягнуть, лишається під курсором.
  useLayoutEffect(() => {
    if (drag) scrollBy(0, (find(root.current, drag.id) ?? top.current) - top.current);
  }, [drag?.id]);

  const down = (id: string, kind: Drag['kind'] = 'sec') => (e: PointerEvent) => {
    if (e.button || !e.isPrimary) return;
    stop.current();
    moved.current = false;
    let [x, y] = [e.clientX, e.clientY];
    const [x0, y0, pointer] = [x, y, e.pointerId];
    let now: Drag | null = null;
    let frame = 0;

    const look = () => {
      const box = root.current;
      if (!now || !box) return;
      const strip = [...box.querySelectorAll<HTMLElement>('.x-steps button')];
      const step = strip.findIndex((b) => {
        const r = b.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top - 6 && y <= r.bottom + 6;
      });
      const secs = [...box.querySelectorAll<HTMLElement>('[data-sec]')];
      const into = kind === 'fld' ? secs.filter((s) => s.getBoundingClientRect().top <= y).at(-1) ?? secs[0] : null;
      const list = into ? [...into.querySelectorAll('[data-fld]')] : secs;
      const mids = list.map((s) => s.getBoundingClientRect()).map((r) => r.top + r.height / 2);
      const next: Drag = { id, kind, sec: into?.dataset.sec ?? '', step: step === seen.current.at ? -1 : step, gap: mids.filter((m) => m < y).length };
      if (next.step !== now.step || next.gap !== now.gap || next.sec !== now.sec) set(next);
      now = next;
      if (ghost.current) ghost.current.style.transform = `translate(${x + 12}px,${y + 12}px)`;
    };
    const roll = () => {
      const card = root.current?.querySelector('.b-step')?.getBoundingClientRect();
      const row = root.current?.querySelector('.x-steps');
      const top = document.querySelector('.x-hdr')?.getBoundingClientRect().bottom ?? 0;
      const [up, low] = [Math.max(top, card?.bottom ?? 0), innerHeight - 64];
      if (row && card && y > card.top && y < card.bottom) {
        const r = row.getBoundingClientRect();
        if (x < r.left + 32) row.scrollLeft -= 6;
        else if (x > r.right - 32) row.scrollLeft += 6;
      } else if (y >= up && y < up + EDGE) scrollBy(0, -8);
      else if (y > low - EDGE) scrollBy(0, 8);
      look();
      frame = requestAnimationFrame(roll);
    };
    const go = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      [x, y] = [ev.clientX, ev.clientY];
      if (now || Math.hypot(x - x0, y - y0) < START) return;
      moved.current = true;
      top.current = find(root.current, id) ?? 0;
      now = { id, kind, sec: '', gap: -1, step: -1 };
      set(now);
      frame = requestAnimationFrame(roll);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      look();
      const d = now;
      stop.current();
      if (d && ev.type === 'pointerup') seen.current.onDrop(d);
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop.current();
    const still = (ev: Event) => ev.preventDefault();
    addEventListener('pointermove', go);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('keydown', key);
    document.addEventListener('selectstart', still);
    stop.current = () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', go);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      removeEventListener('keydown', key);
      document.removeEventListener('selectstart', still);
      now = null;
      set(null);
      stop.current = () => {};
    };
  };
  return { drag, root, ghost, down, moved };
}
