/** Сповіщення через браузер. Їх надсилає сам застосунок, тому він має бути відкритим, хоча б у фоновій вкладці. */
import { useEffect, useState } from 'preact/hooks';
import { getLocal, setLocal } from './store.ts';

/** `names` — чи писати номери записів: сповіщення видно поверх інших вікон і на заблокованому екрані. */
export interface Alerts { on?: boolean; names?: boolean }
export const alerts = (): Alerts => getLocal<Alerts>('alerts', {});
export const canAlert = (): boolean => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
export const blocked = (): boolean => canAlert() && Notification.permission === 'denied';
export const alertsOn = (): boolean => !!alerts().on && canAlert() && Notification.permission === 'granted';

/** Питати дозвіл можна лише після натискання. Повертає, чи його дано. */
export async function allowAlerts(): Promise<boolean> {
  const ok = canAlert() && (await Notification.requestPermission()) === 'granted';
  await setLocal('alerts', { ...alerts(), on: ok });
  return ok;
}

/** Показати сповіщення. `tag` замінює попереднє з тим самим тегом, `path` відкривається після натискання. */
export async function notify(tag: string, title: string, body: string, path = '/today'): Promise<boolean> {
  if (!alertsOn()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg!.showNotification(title, { tag, body, icon: './icon-192.png', lang: 'uk', data: { path } });
    return true;
  } catch {
    return false;
  }
}

/** Таймер протоколу завершився, а людина дивиться в інше вікно. */
export const timeUp = (name: string, path: string): void => {
  if (!document.hasFocus()) void notify(`timer:${path}`, 'Час вийшов', alerts().names ? name : 'Таймер у протоколі завершив відлік.', path);
};

export interface Piece { key: string; title: string; sub: string; /** Те саме без номерів і назв. */ plain: string; path: string; fresh: boolean }
/** Понад стільки нових сповіщень одразу стають одним. */
const LOOSE = 3;
const KEEP = 300;

/** Стежить за переліком сповіщень. Побачене у відкритому вікні повторно не надсилається. */
export function useAlerts(list: Piece[], locked: boolean): void {
  const on = alertsOn();
  const [, tick] = useState(0);
  // Нагадування залежать від часу, а не від змін у базі.
  useEffect(() => {
    if (!on) return;
    const i = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(i);
  }, [on]);
  const fresh = on ? list.filter((x) => x.fresh) : [];
  const keys = fresh.map((x) => x.key).join('\n');
  useEffect(() => {
    if (!keys) return;
    const told = getLocal<string[]>('alerted', []);
    const next = fresh.filter((x) => !told.includes(x.key));
    if (!next.length) return;
    void setLocal('alerted', [...told, ...next.map((x) => x.key)].slice(-KEEP));
    if (document.hasFocus() && !locked) return;
    const open = alerts().names && !locked;
    if (next.length > LOOSE) void notify('many', `Нових сповіщень: ${next.length}`, 'Відкрийте LIMS, щоб переглянути їх.');
    else for (const x of next) void notify(x.key, open ? x.title : x.plain, open ? x.sub : 'Відкрийте LIMS, щоб переглянути.', x.path);
  }, [keys]);
}
