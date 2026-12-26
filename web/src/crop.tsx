/** Вибір області фото: рамка мишею, дотиком або стрілками. Спершу виділено все фото. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { WHOLE, type Area } from './store.ts';
import { Btn } from './ui.tsx';

const MIN = 0.04;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const whole = (a: Area) => a.w > 0.995 && a.h > 0.995;
/** Сторони рамки, які тягне ручка: північ, південь, захід, схід. */
const HANDLES = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

/** Зсуває вказані сторони, не виходячи за фото й не роблячи рамку надто малою. */
function pull(a: Area, sides: string, dx: number, dy: number): Area {
  let [l, t, r, b] = [a.x, a.y, a.x + a.w, a.y + a.h];
  if (sides.includes('w')) l = clamp(l + dx, 0, r - MIN);
  if (sides.includes('e')) r = clamp(r + dx, l + MIN, 1);
  if (sides.includes('n')) t = clamp(t + dy, 0, b - MIN);
  if (sides.includes('s')) b = clamp(b + dy, t + MIN, 1);
  return { x: l, y: t, w: r - l, h: b - t };
}
const shift = (a: Area, dx: number, dy: number): Area => ({ ...a, x: clamp(a.x + dx, 0, 1 - a.w), y: clamp(a.y + dy, 0, 1 - a.h) });

export function Crop({ note, file, title, action, rest, onDone, onRest, onCancel, onBad }: {
  note?: string; file: Blob; title: string; action: string; rest: number;
  onDone: (a: Area) => void; onRest: () => void; onCancel: () => void; onBad: () => void;
}) {
  const [a, set] = useState<Area>(WHOLE);
  const [src, setSrc] = useState('');
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; from: Area; sides: string } | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    return () => d.close();
  }, []);

  const at = (e: PointerEvent) => {
    const r = pic.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const down = (e: PointerEvent) => {
    if (drag.current || e.button) return;
    const p = at(e);
    const sides = (e.target as HTMLElement).dataset.side ?? '';
    const inside = p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
    // Повз рамку або по цілому фото малюється нова рамка, усередині рамки вона пересувається.
    const mode = sides || (inside && !whole(a) ? 'move' : 'new');
    drag.current = { id: e.pointerId, x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), from: a, sides: mode };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const p = at(e);
    if (d.sides === 'move') set(shift(d.from, p.x - d.x, p.y - d.y));
    else if (d.sides === 'new') {
      const [x, y] = [clamp(p.x, 0, 1), clamp(p.y, 0, 1)];
      const n = { x: Math.min(x, d.x), y: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) };
      // Випадковий дотик рамку не змінює.
      set(n.w >= MIN && n.h >= MIN ? n : d.from);
    } else set(pull(d.from, d.sides, p.x - d.x, p.y - d.y));
  };
  const up = (e: PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const keys = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
    const s = step[e.key];
    if (!s) return;
    e.preventDefault();
    set((o) => (e.shiftKey ? pull(o, 'se', ...s) : shift(o, ...s)));
  };
  const pos = { left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` };
  return (
    <dialog ref={box} class="x-crop" aria-label={title} onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <div class="x-crop-h"><strong>{title}</strong><span>{whole(a) ? 'Проведіть по фото, щоб виділити область, або додайте його цілим.' : 'Рамку можна пересувати й тягнути за краї.'}</span></div>
      <div class="x-crop-s" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div class="x-crop-p" ref={pic}>
          {src && <img src={src} alt="" draggable={false} onLoad={() => setReady(true)} onError={onBad} />}
          {ready && <><div class="x-crop-c"><i style={pos} /></div>
            <div class="x-crop-f" style={pos} tabIndex={0} role="group" aria-label="Область фото. Стрілки пересувають, Shift зі стрілками змінює розмір" onKeyDown={keys}>{HANDLES.map((h) => <b key={h} data-side={h} />)}</div></>}
        </div>
      </div>
      {note && <p class="x-crop-n n-e" role="alert">{note}</p>}
      <div class="x-crop-b">
        <Btn off={!ready} onClick={() => onDone(a)}>{action}</Btn>
        {/* Кнопка є завжди: якби вона з'являлася, фото зсувалося б під пальцем. */}
        <Btn second off={whole(a)} onClick={() => set(WHOLE)}>Усе фото</Btn>
        {rest > 0 && <Btn second onClick={onRest}>{`Додати всі ${rest + 1} цілими`}</Btn>}
        <Btn second onClick={onCancel}>{rest > 0 ? 'Пропустити' : 'Скасувати'}</Btn>
      </div>
    </dialog>
  );
}
