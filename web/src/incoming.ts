/**
 * Файли бази, з якими застосунок відкрила сама система: подвійним натисканням на комп'ютері (File Handling API)
 * або через «Поділитися» на Android (Web Share Target, файл приймає sw.js).
 */
import { useEffect, useState } from 'preact/hooks';

const BOX = 'lims-inbox';
let waiting: File[] = [];
const listeners = new Set<() => void>();
const add = (files: File[]) => {
  if (!files.length) return;
  waiting = [...waiting, ...files];
  for (const l of listeners) l();
};

/** Забирає файли: кожен читають один раз. */
export function takeFiles(): File[] {
  const out = waiting;
  waiting = [];
  if (out.length) for (const l of listeners) l();
  return out;
}
export function useIncoming(): number {
  const [, set] = useState(0);
  useEffect(() => {
    const l = () => set((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return waiting.length;
}

interface Launch {
  files?: { getFile(): Promise<File> }[];
}
const queue = (window as { launchQueue?: { setConsumer(f: (p: Launch) => void): void } }).launchQueue;
queue?.setConsumer((p) => void Promise.all((p.files ?? []).map((f) => f.getFile())).then(add, () => {}));

async function shared(): Promise<void> {
  if (!('caches' in window)) return;
  const asked = new URLSearchParams(location.search).has('open');
  if (asked) {
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
    const box = await caches.open(BOX);
    const files: File[] = [];
    for (const k of await box.keys()) {
      const r = await box.match(k);
      if (r) files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') ?? '')));
    }
    add(files);
  }
  await caches.delete(BOX);
}
void shared().catch(() => {});
