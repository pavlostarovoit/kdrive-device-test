/** Годинник застосунку: у бічному меню, на сторінці «Ще» й під час заповнення протоколу. */
import { useEffect, useState } from 'preact/hooks';
import { clock } from './domain.ts';
import { wall } from './time.ts';

export function Clock() {
  const [d, set] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const m = wall(d).toLocaleDateString('uk-UA', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  return <p class="a-clk"><span>{m}<i> {wall(d).getUTCFullYear()}</i></span><b>{clock(d, true)}</b></p>;
}
