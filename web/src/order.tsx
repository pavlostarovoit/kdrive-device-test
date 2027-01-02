/** Порядок стовпців: заголовок тягнуть мишею або пальцем, на клавіатурі пересувають стрілками. */
import type * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { getLocal, setLocal } from './store.ts';

const START = 5;
const EDGE = 40;

/** Збережений порядок; стовпець, якого в ньому ще немає, стає після свого звичного сусіда. */
export function arrange(keys: string[], saved: string[]): string[] {
  const out = saved.filter((k, i) => keys.includes(k) && saved.indexOf(k) === i);
  keys.forEach((k, i) => {
    if (!out.includes(k)) out.splice(i ? out.indexOf(keys[i - 1]) + 1 : 0, 0, k);
  });
  return out;
}

/** `keys` — усі стовпці, які можна пересувати, у звичному порядку; `isShown` — чи видно стовпець у таблиці. */
export function useOrder(table: string, keys: string[], isShown: (k: string) => boolean = () => true) {
  const at = `order.${table}`;
  const saved = getLocal<string[] | null>(at, null);
  const order = arrange(keys, saved ?? []);
  const shown = order.filter(isShown);
  const [drag, set] = useState<{ k: string; gap: number } | null>(null);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  /** `gap` — перед яким із видимих стовпців стане; їх кількість — у кінець. */
  const place = (k: string, gap: number) => {
    const from = shown.indexOf(k);
    if (from < 0 || gap < 0 || gap > shown.length || gap === from || gap === from + 1) return;
    const rest = order.filter((x) => x !== k);
    rest.splice(gap < shown.length ? rest.indexOf(shown[gap]) : rest.indexOf(shown[shown.length - 1]) + 1, 0, k);
    return setLocal(at, rest);
  };
  const step = (k: string, by: -1 | 1) => place(k, shown.indexOf(k) + (by < 0 ? -1 : 2));

  const down = (k: string) => (e: preact.TargetedPointerEvent<HTMLTableCellElement>) => {
    const from = e.target as Element;
    // Пальцем тягнуть лише за сам заголовок, щоб решта шапки прокручувала таблицю.
    if (e.button || !e.isPrimary || shown.length < 2 || from.closest('.x-grip') || (e.pointerType !== 'mouse' && !from.closest('.x-mv'))) return;
    stop.current();
    const head = e.currentTarget.parentElement!;
    const box = e.currentTarget.closest<HTMLElement>('.a-box')!;
    const [x0, pointer] = [e.clientX, e.pointerId];
    let x = x0;
    let now: { k: string; gap: number } | null = null;
    let frame = 0;
    const look = () => {
      if (!now) return;
      const mids = [...head.querySelectorAll('[data-col]')].map((h) => h.getBoundingClientRect()).map((r) => r.left + r.width / 2);
      const gap = mids.filter((m) => m < x).length;
      if (gap !== now.gap) set((now = { k, gap }));
    };
    const roll = () => {
      const r = box.getBoundingClientRect();
      if (x < r.left + EDGE) box.scrollLeft -= 8;
      else if (x > r.right - EDGE) box.scrollLeft += 8;
      look();
      frame = requestAnimationFrame(roll);
    };
    const go = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      x = ev.clientX;
      if (now || Math.abs(x - x0) < START) return;
      now = { k, gap: -1 };
      frame = requestAnimationFrame(roll);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      look();
      const d = now;
      stop.current();
      if (!d) return;
      // Натискання, яким закінчилося перетягування, не відкриває запис у заголовку.
      const mute = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
      addEventListener('click', mute, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', mute, { capture: true }));
      if (ev.type === 'pointerup') void place(k, d.gap);
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop.current();
    const still = (ev: Event) => ev.preventDefault();
    addEventListener('pointermove', go);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('keydown', key);
    document.addEventListener('selectstart', still);
    document.addEventListener('dragstart', still);
    stop.current = () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', go);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      removeEventListener('keydown', key);
      document.removeEventListener('selectstart', still);
      document.removeEventListener('dragstart', still);
      set(null);
      stop.current = () => {};
    };
  };

  /** Властивості клітинки шапки. */
  const head = (k: string) => {
    const i = shown.indexOf(k);
    const to = !drag || drag.gap < 0 ? undefined : drag.gap === i ? 'left' : drag.gap === shown.length && i === shown.length - 1 ? 'right' : undefined;
    return { 'data-col': k, 'data-to': to, 'data-drag': drag?.k === k ? 'yes' : undefined, onPointerDown: down(k) };
  };
  /** Частина заголовка, за яку тягнуть пальцем і яку пересувають стрілками. */
  const handle = (k: string, name: string, label: preact.ComponentChildren, sort?: { go: () => void; hint: string }) => (shown.length < 2 && !sort ? label : (
    <span class="x-mv" role="button" tabIndex={0} aria-label={`${sort ? 'Сортувати:' : 'Перемістити стовпець'} ${name}`} title={sort ? `${sort.hint}. Потягніть, щоб перемістити стовпець` : 'Потягніть, щоб перемістити стовпець'} onClick={sort?.go}
      onKeyDown={(e) => {
        if (sort && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sort.go(); return; }
        const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (!by) return;
        e.preventDefault();
        const me = e.currentTarget;
        void step(k, by)?.then(() => requestAnimationFrame(() => me.focus()));
      }}>{label}</span>
  ));
  return { order, shown, own: !!saved, head, handle, step, reset: () => setLocal(at, null) };
}
