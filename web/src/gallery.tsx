/** Перегляд фото на весь екран: гортання пальцем, стрілками й мініатюрами. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Photo } from './model.ts';
import { Full, Icon } from './ui.tsx';

const LEFT = 'M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z';
const RIGHT = 'M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z';
const CLOSE = 'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z';

function Gallery({ photos, from, onClose }: { photos: Photo[]; from: number; onClose: () => void }) {
  const [at, setAt] = useState(from);
  const box = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const many = photos.length > 1;
  const show = (i: number, smooth = true) => {
    const s = strip.current!;
    if (i < 0 || i >= photos.length) return;
    s.scrollTo({ left: i * s.clientWidth, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  };
  const now = useRef(at);
  now.current = at;
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    show(from, false);
    // Після повороту екрана ширина інша, а фото має лишитися тим самим.
    const turn = () => show(now.current, false);
    addEventListener('resize', turn);
    return () => {
      removeEventListener('resize', turn);
      d.close();
    };
  }, []);
  useEffect(() => box.current?.querySelector('.x-gal-t [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), [at]);
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: photos.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(to);
  };
  return (
    <dialog ref={box} class="x-gal" aria-label="Перегляд фото" onKeyDown={keys} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div class="x-gal-h"><span role="status">{many ? `Фото ${at + 1} з ${photos.length}` : 'Фото'}</span><button type="button" aria-label="Закрити перегляд" onClick={onClose}><Icon d={CLOSE} size={24} /></button></div>
      <div class="x-gal-m">
        <div class="x-gal-s" ref={strip} onScroll={(e) => { const s = e.currentTarget; if (s.clientWidth) setAt(Math.round(s.scrollLeft / s.clientWidth)); }}>
          {photos.map((p, i) => (
            <div key={p.n} onClick={(e) => e.target === e.currentTarget && onClose()}>{Math.abs(i - at) < 2 || i === from ? <Full p={p} alt={`Фото ${i + 1}`} /> : null}</div>
          ))}
        </div>
        {many && <><button type="button" class="x-gal-l" aria-label="Попереднє фото" disabled={!at} onClick={() => show(at - 1)}><Icon d={LEFT} size={32} /></button>
          <button type="button" class="x-gal-r" aria-label="Наступне фото" disabled={at === photos.length - 1} onClick={() => show(at + 1)}><Icon d={RIGHT} size={32} /></button></>}
      </div>
      {many && <div class="x-gal-t">{photos.map((p, i) => <button type="button" key={p.n} aria-label={`Показати фото ${i + 1}`} aria-current={i === at} onClick={() => show(i)}><img src={p.t} alt="" /></button>)}</div>}
    </dialog>
  );
}

/** Фото, яке натисканням відкриває всю добірку. */
export function PhotoButton({ photos, i, children }: { photos: Photo[]; i: number; children: ComponentChildren }) {
  const [open, set] = useState(false);
  return (
    <>
      <button type="button" class="a-phb" aria-label={`Відкрити фото ${i + 1}`} onClick={() => set(true)}>{children}</button>
      {open && <Gallery photos={photos} from={i} onClose={() => set(false)} />}
    </>
  );
}
