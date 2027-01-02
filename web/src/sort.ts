/** Перетягування рядка в списку, рядка на вкладку й самої вкладки. Мишею тягнуть за будь-яке місце, пальцем за ручку. */
import type * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

const START = 5;
const EDGE = 60;
/** `row` — перед яким рядком стане, `over` — на яку вкладку кинуть, `tab` — перед якою вкладкою стане вкладка. */
export interface Target { row?: number; over?: string; tab?: number }

/** Рядки позначено `data-row`, вкладки, на які можна кинути рядок, — `data-over`, вкладки, які можна пересувати, — `data-tab`. */
export function useDrag(drop: (k: string, to: Target) => void) {
  const [drag, set] = useState<{ k: string; to: Target } | null>(null);
  const stop = useRef<() => void>(() => {});
  const last = useRef(drop);
  last.current = drop;
  useEffect(() => () => stop.current(), []);

  const start = (k: string, tab = false) => (e: preact.TargetedPointerEvent<HTMLElement>) => {
    const from = e.target as Element;
    if (e.button || !e.isPrimary || from.closest('.a-mn') || (e.pointerType !== 'mouse' && !from.closest('.x-dg'))) return;
    stop.current();
    const [x0, y0, pointer] = [e.clientX, e.clientY, e.pointerId];
    let [x, y] = [x0, y0];
    let now: Target | null = null;
    let frame = 0;
    const look = () => {
      const before = (q: string, mid: (r: DOMRect) => boolean) => [...document.querySelectorAll(q)].filter((el) => mid(el.getBoundingClientRect())).length;
      const over = tab ? undefined : document.elementFromPoint(x, y)?.closest('[data-over]')?.getAttribute('data-over');
      const next: Target = tab ? { tab: before('[data-tab]', (r) => r.left + r.width / 2 < x) } : over != null ? { over } : { row: before('[data-row]', (r) => r.top + r.height / 2 < y) };
      if (JSON.stringify(next) !== JSON.stringify(now)) set({ k, to: (now = next) });
    };
    const roll = () => {
      if (!tab) scrollBy(0, y < EDGE ? -8 : y > innerHeight - EDGE ? 8 : 0);
      look();
      frame = requestAnimationFrame(roll);
    };
    const go = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      [x, y] = [ev.clientX, ev.clientY];
      if (now || Math.hypot(x - x0, y - y0) < START) return;
      roll();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (now) look();
      const to = now;
      stop.current();
      if (!to) return;
      // Натискання, яким закінчилося перетягування, нічого не відкриває.
      const mute = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
      addEventListener('click', mute, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', mute, { capture: true }));
      if (ev.type === 'pointerup') last.current(k, to);
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop.current();
    const still = (ev: Event) => ev.preventDefault();
    const on: [EventTarget, string, any][] = [[window, 'pointermove', go], [window, 'pointerup', end], [window, 'pointercancel', end], [window, 'keydown', key], [document, 'selectstart', still], [document, 'dragstart', still]];
    for (const [t, n, f] of on) t.addEventListener(n, f);
    stop.current = () => {
      cancelAnimationFrame(frame);
      for (const [t, n, f] of on) t.removeEventListener(n, f);
      set(null);
      stop.current = () => {};
    };
  };
  return { drag, start };
}
