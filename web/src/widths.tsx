/** Ширина стовпців: межу в шапці тягнуть мишею або пальцем, на клавіатурі змінюють стрілками. */
import { useRef, useState } from 'preact/hooks';
import { getLocal, setLocal } from './store.ts';

const MIN = 72;
/** Останній стовпець займає решту ширини, але не менше ніж стільки. */
const LAST = 150;
const STEP = 16;
type Widths = Record<string, number>;

/** `keys` — стовпці з даними по порядку; `tail` — ширина стовпця дій після них. */
export function useWidths(table: string, keys: string[], tail = 0) {
  const at = `w.${table}`;
  const ref = useRef<HTMLTableElement>(null);
  const drag = useRef<{ x: number; base: Widths; next: Widths } | null>(null);
  const [now, setNow] = useState<Widths | null>(null);
  const saved = getLocal<Widths>(at, {});
  const w = now ?? saved;
  const sized = keys.slice(0, -1);
  const on = sized.some((k) => w[k]);
  const wide = (k: string) => w[k] ?? 160;
  // Перша зміна бере за основу ширину, яку таблиця має на екрані.
  const measure = (): Widths => {
    const th = ref.current!.querySelectorAll('thead th');
    return { ...saved, ...Object.fromEntries(sized.map((k, i) => [k, Math.round(th[i].getBoundingClientRect().width)])) };
  };
  const keep = (x: Widths) => {
    setNow(x);
    void setLocal(at, x).then(() => setNow(null));
  };
  const grip = (k: string, name: string) => (sized.includes(k) ? (
    <span class="x-grip" role="separator" aria-orientation="vertical" tabIndex={0} aria-label={`Ширина стовпця ${name}`} aria-valuenow={w[k]} aria-valuemin={MIN} title="Потягніть, щоб змінити ширину. Подвійне натискання повертає типову"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const base = measure();
        drag.current = { x: e.clientX, base, next: base };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || (e.clientX === d.x && d.next === d.base)) return;
        d.next = { ...d.base, [k]: Math.max(MIN, Math.round(d.base[k] + e.clientX - d.x)) };
        setNow(d.next);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d && d.next !== d.base) keep(d.next);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setNow(null);
      }}
      onDblClick={reset}
      onKeyDown={(e) => {
        const n = e.key === 'ArrowRight' ? STEP : e.key === 'ArrowLeft' ? -STEP : 0;
        if (!n) return;
        e.preventDefault();
        const base = measure();
        keep({ ...base, [k]: Math.max(MIN, base[k] + n) });
      }} />
  ) : null);
  function reset() {
    setNow(null);
    void setLocal(at, {});
  }
  return {
    ref, grip, on, reset,
    style: on ? { tableLayout: 'fixed' as const, width: `max(100%, ${sized.reduce((n, k) => n + wide(k), LAST + tail)}px)` } : undefined,
    cols: on ? <colgroup>{keys.map((k, i) => <col key={k} style={i < keys.length - 1 ? { width: `${wide(k)}px` } : undefined} />)}{tail > 0 && <col style={{ width: `${tail}px` }} />}</colgroup> : null,
  };
}
