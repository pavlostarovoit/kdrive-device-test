/** Додатки до документа A4: вкладені зображення й сторінки PDF. Інші файли лише названо в переліку. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Attached, type Fields } from './model.ts';
import { blobUrl, rawBlob } from './store.ts';
import { plural } from './domain.ts';

const PDF = 'application/pdf';
export const isPic = (x: Attached): boolean => /^image\/(png|jpeg|webp|gif|avif|bmp|svg\+xml)$/.test(x.type);
/** Файли, які можна показати на аркуші. Місце в переліку є номером додатка. */
export const shownFiles = (f: Fields): Attached[] => ((f.files ?? []) as Attached[]).filter((x) => isPic(x) || x.type === PDF);
/** Сторінки довгого PDF займають багато пам'яті, тому показуємо не більше стільки з одного файлу. */
const MAX = 30;
const GONE = 'Файл ще не отримано з іншого пристрою.';
const BROKEN = 'Файл не вдалося показати. Сам файл залишається в базі.';

type Pdf = { numPages: number; getPage(n: number): Promise<any> };
/** Розбір PDF завантажується лише тоді, коли є що показувати. */
async function openPdf(bytes: Uint8Array): Promise<{ doc: Pdf; close: () => void }> {
  const [lib, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  // Бібліотека забирає дані собі, тому отримує копію. Wasm заборонено правилами сторінки.
  const task = lib.getDocument({ data: bytes.slice(), useWasm: false, wasmUrl: new URL('./pdf/', document.baseURI).href, enableXfa: false });
  return { doc: await task.promise, close: () => void task.destroy() };
}

function PdfPage({ doc, n, width, onDone }: { doc: Pdf; n: number; width: number; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let job: { cancel(): void; promise: Promise<void> } | undefined;
    let on = true;
    void (async () => {
      try {
        const page = await doc.getPage(n);
        const view = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
        const c = ref.current;
        if (!on || !c) return;
        [c.width, c.height] = [Math.round(view.width), Math.round(view.height)];
        job = page.render({ canvas: c, viewport: view, intent: 'print' });
        await job!.promise;
      } catch {
        if (on) setBad(true);
      }
      if (on) onDone();
    })();
    return () => {
      on = false;
      job?.cancel();
    };
  }, [doc, n]);
  return bad ? <p>{`Сторінку ${n} не вдалося показати.`}</p> : <canvas ref={ref} />;
}

function PdfFile({ x, no, width, onDone }: { x: Attached; no: number; width: number; onDone: () => void }) {
  const [doc, setDoc] = useState<Pdf | string | null>(null);
  const left = useRef(0);
  useEffect(() => {
    let on = true;
    let close = () => {};
    void (async () => {
      let out: Pdf | string = GONE;
      try {
        const bytes = await rawBlob(x.n);
        if (bytes) {
          const o = await openPdf(bytes);
          [out, close] = [o.doc, o.close];
        }
      } catch {
        out = BROKEN;
      }
      if (!on) return close();
      left.current = typeof out === 'string' ? 0 : Math.min(MAX, out.numPages);
      setDoc(out);
      if (!left.current) onDone();
    })();
    return () => {
      on = false;
      close();
    };
  }, [x.n]);
  if (!doc || typeof doc === 'string') return <Leaf no={no} x={x}><p>{doc ?? 'Готую сторінки…'}</p></Leaf>;
  const n = Math.min(MAX, doc.numPages);
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Leaf key={i} no={no} x={x} part={doc.numPages > 1 ? `сторінка ${i + 1} з ${doc.numPages}` : ''}>
          <PdfPage doc={doc} n={i + 1} width={width} onDone={() => { if (!--left.current) onDone(); }} />
          {i === n - 1 && n < doc.numPages && <p>{`Ще ${plural(doc.numPages - n, 'сторінка', 'сторінки', 'сторінок')} не показано. Повний файл залишається в базі.`}</p>}
        </Leaf>
      ))}
    </>
  );
}

function PicFile({ x, no, onDone }: { x: Attached; no: number; onDone: () => void }) {
  const [src, set] = useState<string | null | undefined>();
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let on = true;
    void blobUrl(x.n, x.type).then((u) => {
      if (!on) return;
      set(u);
      if (!u) onDone();
    });
    return () => {
      on = false;
    };
  }, [x.n]);
  return <Leaf no={no} x={x}>{src === null ? <p>{GONE}</p> : bad ? <p>{BROKEN}</p> : src && <img src={src} alt={x.name} onLoad={onDone} onError={() => { setBad(true); onDone(); }} />}</Leaf>;
}

const Leaf = ({ no, x, part, children }: { no: number; x: Attached; part?: string; children: any }) => (
  <section class="d-ap"><p><b>Додаток {no}</b> <span>{[x.name, part].filter(Boolean).join(', ')}</span></p>{children}</section>
);

/** `width` — ширина сторінки PDF у точках: для друку більша. `onReady` спрацьовує, коли все намальовано. */
export function Annexes({ f, width = 900, onReady }: { f: Fields; width?: number; onReady?: () => void }) {
  const list = shownFiles(f);
  const left = useRef(list.length);
  const done = () => { if (!--left.current) onReady?.(); };
  return <>{list.map((x, i) => (isPic(x) ? <PicFile key={x.n} x={x} no={i + 1} onDone={done} /> : <PdfFile key={x.n} x={x} no={i + 1} width={width} onDone={done} />))}</>;
}
