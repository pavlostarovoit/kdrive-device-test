/** Таймери й секундоміри протоколів. Працюють і тоді, коли відкрито іншу сторінку; після перезапуску застосунку відлік триває від збереженого початку. */
import { timeUp } from './alerts.ts';
import { get, getLocal, setLocal, save } from './store.ts';

export interface Run {
  /** Протокол; порожньо в перегляді шаблону. */
  rec: string;
  /** Ключ значення в протоколі. */
  k: string;
  name: string;
  /** Початок поточного відрізка, мс; null на паузі. */
  from: number | null;
  /** Набрано до паузи, мс. */
  acc: number;
  /** Скільки відраховує таймер, с; у секундоміра немає. */
  dur?: number;
  /** Час вийшов, сигнал ще не вимкнено. */
  rings?: boolean;
}

let runs: Run[] | null = null;
const hear = new Set<() => void>();
/** Відкриті поля записують результат самі, щоб форма одразу його показала. */
const fields = new Map<string, (sec: number) => void>();
const sounds = new Map<string, { osc: OscillatorNode; at: number }>();
let audio: AudioContext | null = null;
let ticker = 0;
let awake: { release(): Promise<void> } | null = null;

const id = (r: { rec: string; k: string }): string => `${r.rec}|${r.k}`;
const all = (): Run[] => (runs ??= getLocal<Run[]>('timers', []));
export const runOf = (rec: string, k: string): Run | undefined => all().find((r) => r.rec === rec && r.k === k);
export const runsOf = (rec: string): Run[] => all().filter((r) => r.rec === rec && !r.rings);
export const ringing = (): Run[] => all().filter((r) => r.rings);
export const elapsed = (r: Run): number => (r.acc + (r.from == null ? 0 : Math.max(0, Date.now() - r.from))) / 1000;

export function listen(fn: () => void): () => void {
  hear.add(fn);
  wake();
  return () => void hear.delete(fn);
}
export function bind(rec: string, k: string, fn: (sec: number) => void): () => void {
  const key = id({ rec, k });
  fields.set(key, fn);
  return () => {
    if (fields.get(key) === fn) fields.delete(key);
  };
}

const BEEPS = 60;
/** Сигнал планується наперед: звуковий годинник не сповільнюється, коли вкладка у фоні. */
function sound(r: Run, after: number): void {
  hush(r);
  if (!audio) return;
  const osc = audio.createOscillator();
  const vol = audio.createGain();
  const at = audio.currentTime + Math.max(0, after);
  osc.frequency.value = 880;
  vol.gain.value = 0;
  for (let s = 0; s < BEEPS; s++) {
    for (const d of [0, 0.2, 0.4]) {
      vol.gain.setValueAtTime(0.4, at + s + d);
      vol.gain.setValueAtTime(0, at + s + d + 0.12);
    }
  }
  osc.connect(vol).connect(audio.destination);
  osc.start(at);
  osc.stop(at + BEEPS);
  sounds.set(id(r), { osc, at });
}
function hush(r: Run): void {
  sounds.get(id(r))?.osc.disconnect();
  sounds.delete(id(r));
}
/** Браузер дозволяє звук лише після натискання. */
function unlock(): void {
  const session = (navigator as any).audioSession;
  if (session) session.type = 'playback';
  audio ??= new AudioContext();
  if (audio.state !== 'running') void audio.resume();
}

function changed(): void {
  void setLocal('timers', all().filter((r) => r.rec));
  wake();
  hear.forEach((fn) => fn());
}

/** Поки йде відлік, екран телефона не гасне. */
async function screen(on: boolean): Promise<void> {
  try {
    if (on && !awake && document.visibilityState === 'visible') {
      const lock = await (navigator as any).wakeLock?.request('screen');
      if (!lock) return;
      awake = lock;
      lock.addEventListener('release', () => { awake = null; });
    } else if (!on && awake) await awake.release();
  } catch { /* економія заряду може заборонити це */ }
}

function wake(): void {
  const busy = all().some((r) => r.from != null);
  void screen(busy);
  if (busy && !ticker) ticker = window.setInterval(tick, 200);
  else if (!busy && ticker) {
    clearInterval(ticker);
    ticker = 0;
  }
}

function put(r: Run, sec: number): void {
  const own = fields.get(id(r));
  if (own) own(sec);
  else if (r.rec && get('proto', r.rec)?.f.draft) void save('proto', r.rec, { [r.k]: sec });
}

function tick(): void {
  let ended = false;
  for (const r of all()) {
    if (r.from == null || r.dur == null || elapsed(r) < r.dur) continue;
    r.from = null;
    r.rings = true;
    ended = true;
    put(r, r.dur);
    // Якщо комп'ютер спав, запланований сигнал запізнюється.
    const s = sounds.get(id(r));
    if (!s || !audio || s.at > audio.currentTime + 0.5) sound(r, 0);
    navigator.vibrate?.([400, 200, 400, 200, 400]);
    timeUp(r.name, r.rec ? `/protos/${r.rec}/edit` : '/today');
  }
  if (ended) changed();
  else hear.forEach((fn) => fn());
}

export function start(rec: string, k: string, name: string, dur?: number): void {
  unlock();
  const old = runOf(rec, k);
  if (old) hush(old);
  const r: Run = { rec, k, name, from: Date.now(), acc: 0, dur };
  runs = [...all().filter((x) => x !== old), r];
  if (dur != null) sound(r, dur);
  changed();
}
export function pause(r: Run): void {
  if (r.from == null) {
    unlock();
    r.from = Date.now();
    if (r.dur != null) sound(r, r.dur - r.acc / 1000);
  } else {
    r.acc = elapsed(r) * 1000;
    r.from = null;
    hush(r);
  }
  changed();
}
/** Записує набраний час: таймер — цілі секунди, секундомір — десяті. */
export function stop(r: Run): void {
  const sec = elapsed(r);
  drop(r);
  put(r, r.dur == null ? Math.round(sec * 10) / 10 : Math.min(r.dur, Math.round(sec)));
}
/** Вимикає сигнал або забуває відлік без запису. */
export function drop(r: Run): void {
  hush(r);
  runs = all().filter((x) => x !== r);
  changed();
}

/** Інша база або вихід: список треба прочитати знову. */
export function reload(): void {
  all().forEach(hush);
  runs = null;
  wake();
  hear.forEach((fn) => fn());
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && runs) wake();
});
// Після перезапуску звук дозволено лише з першого натискання.
document.addEventListener('pointerdown', () => {
  if (!all().length) return;
  unlock();
  for (const r of all()) if (!sounds.has(id(r)) && r.dur != null) {
    if (r.rings) sound(r, 0);
    else if (r.from != null) sound(r, r.dur - elapsed(r));
  }
}, true);
