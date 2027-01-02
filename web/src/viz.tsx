/** Візуалізація даних: шкала меж, графік значень, стани протоколів, невеликі ілюстрації. Кожна лише доповнює текст поруч. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { every, getLocal, setLocal, type Rec } from './store.ts';
import { day, type DocSec, type Num, protoName, sections } from './domain.ts';
import { bounds, inputs, isNumber, key, num, showNum, type Body, type Field, type Fields, type Section } from './model.ts';

const DEAD = ['cancelled', 'replaced'];
const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
export const off = (x: number, [lo, hi]: [number | null, number | null]): boolean => (lo != null && x < lo - 1e-9) || (hi != null && x > hi + 1e-9);

// ---- шкала меж

/** Проміжок шкали: межі з запасом по краях. Без однієї з меж його визначають самі значення. */
function frame(lo: number | null, hi: number | null, xs: number[]): [number, number] {
  if (lo != null && hi != null && hi > lo) return [lo - (hi - lo) / 4, hi + (hi - lo) / 4];
  const b = lo ?? hi ?? 0;
  const w = Math.max(...xs.map((x) => Math.abs(x - b) * 1.15), Math.abs(b) / 2, lo != null && hi != null ? 1e-6 : 0) || 1;
  return lo != null && hi != null ? [b - w, b + w] : lo != null ? [b - w / 4, b + w] : [b - w, b + w / 4];
}
/** Де число стоїть між межами. Дрібні риски — попередні протоколи. Самі межі й оцінка названі текстом поруч. */
export function Scale({ n: { x, lo, hi }, past = [] }: { n: Num; past?: number[] }) {
  if (lo == null && hi == null) return null;
  const [a, b] = frame(lo, hi, [...(x == null ? [] : [x]), ...past]);
  const at = (v: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  const [l, r] = [lo == null ? 0 : at(lo), hi == null ? 1 : at(hi)];
  return (
    <div class="z-sc" aria-hidden="true">
      <div class="z-ln"><b style={{ left: pct(l), width: pct(Math.max(r - l, 0.01)) }} />{past.map((v, i) => <i key={i} style={{ left: pct(at(v)) }} />)}{x != null && <em data-bad={off(x, [lo, hi]) ? 'yes' : undefined} style={{ left: pct(at(x)) }} />}</div>
      <div class="z-lb">{lo != null && lo !== hi && <span style={{ left: pct(l) }}>{showNum(lo)}</span>}{hi != null && <span style={{ left: pct(r) }}>{showNum(hi)}</span>}</div>
    </div>
  );
}

// ---- графік

export interface Dot { y: number; /** Підпис точки: протокол, рядок або замір. */ at: string; x?: number; now?: boolean }
/** Значення по черзі. Точку вибирають курсором, пальцем або стрілками. */
export function Plot({ name, unit = '', dots, lo = null, hi = null }: { name: string; unit?: string; dots: Dot[]; lo?: number | null; hi?: number | null }) {
  const [on, set] = useState(-1);
  const ys = [...dots.map((d) => d.y), ...[lo, hi].filter((v): v is number => v != null)];
  let [a, b] = [Math.min(...ys), Math.max(...ys)];
  const gap = (b - a) * 0.12 || Math.abs(a) * 0.1 || 1;
  [a, b] = [a - gap, b + gap];
  const up = (v: number) => (v - a) / (b - a);
  const line = dots.every((d) => d.x != null);
  const [x0, x1] = line ? [dots[0].x!, dots.at(-1)!.x!] : [0, dots.length - 1];
  const across = (i: number) => 0.03 + 0.94 * (((line ? dots[i].x! : i) - x0) / (x1 - x0 || 1));
  const near = (e: PointerEvent & { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = (e.clientX - r.left) / r.width;
    set(dots.reduce((m, _, i) => (Math.abs(across(i) - p) < Math.abs(across(m) - p) ? i : m), 0));
  };
  const say = (i: number) => `${dots[i].at}: ${showNum(dots[i].y)}${unit && ` ${unit}`}`;
  const bad = (y: number) => off(y, [lo, hi]);
  const marks = [lo, hi].filter((v): v is number => v != null);
  const ends = marks.length ? marks : [...new Set([Math.min(...ys), Math.max(...ys)])];
  const d = dots[on];
  return (
    <figure class="z-pl">
      <figcaption><strong>{name}{unit && `, ${unit}`}</strong><span role="status">{d ? say(on) : ''}</span></figcaption>
      <div class="z-in">
        <div class="z-y" aria-hidden="true">{ends.map((v) => <span key={v} style={{ bottom: pct(up(v)) }}>{showNum(Number(v.toPrecision(6)))}</span>)}</div>
        <div class="z-ar" tabIndex={0} role="img" aria-label={`${name}, значень: ${dots.length}. ${say(0)}; ${say(dots.length - 1)}`} onPointerMove={near} onPointerDown={near} onPointerLeave={() => set(-1)} onBlur={() => set(-1)}
          onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!by) return; e.preventDefault(); set(Math.max(0, Math.min(dots.length - 1, on < 0 ? (by > 0 ? 0 : dots.length - 1) : on + by))); }}>
          {marks.length > 0 && <div class="z-bd" data-lo={lo != null ? 'yes' : undefined} data-hi={hi != null ? 'yes' : undefined} style={{ bottom: pct(lo == null ? 0 : up(lo)), top: pct(hi == null ? 0 : 1 - up(hi)) }} />}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={dots.map((p, i) => `${i ? 'L' : 'M'}${(across(i) * 100).toFixed(2)} ${((1 - up(p.y)) * 100).toFixed(2)}`).join('')} /></svg>
          {d && <div class="z-x" style={{ left: pct(across(on)) }} />}
          {dots.map((p, i) => (dots.length <= 60 || bad(p.y) || i === on) && <i key={i} data-bad={bad(p.y) ? 'yes' : undefined} data-now={p.now ? 'yes' : undefined} data-on={i === on ? 'yes' : undefined} style={{ left: pct(across(i)), bottom: pct(up(p.y)) }} />)}
        </div>
        <div class="z-e" aria-hidden="true"><span>{dots[0].at}</span><span>{dots.at(-1)!.at}</span></div>
      </div>
    </figure>
  );
}

// ---- попередні протоколи

const unitOf = (b: Body | undefined, id: string): string | undefined => {
  for (const st of b?.steps ?? []) for (const s of st.s) for (const f of s.f) for (const x of [...inputs(f), ...(f.f ?? [])]) if (x.id === id) return x.u;
  return undefined;
};
/** Те саме поле в інших підписаних протоколах за цим шаблоном, від давніших до новіших. */
export function usePast(f: Fields, self: string, s: Section, x: Field, scope: string, want: boolean): Dot[] {
  return useMemo(() => {
    if (!want || !f.tpl || !self) return [];
    // Складник і замір у кожному протоколі свої, тому порівнюється лише поле без них або перше таке поле.
    const own = key(scope, s, x.id);
    const tail = `.${s.id}.${x.id}`;
    return every('proto').filter((p) => p.id !== self && !p.deleted && p.f.tpl === f.tpl && !p.f.draft && !DEAD.includes(p.f.state) && unitOf(p.f.body, x.id) === x.u)
      .sort((a, b) => (a.f.at ?? 0) - (b.f.at ?? 0))
      .flatMap((p) => {
        const k = p.f[own] != null ? own : Object.keys(p.f).find((k) => k.startsWith('v.') && k.endsWith(tail) && p.f[k] != null);
        const y = k ? num(p.f[k]) : null;
        return y == null || Number.isNaN(y) ? [] : [{ y, at: protoName(p) }];
      }).slice(-12);
  }, [f.tpl, self, scope, s.id, x.id, x.u, want]);
}
/** Під числовим полем: шкала меж і, за бажанням, графік попередніх значень. Вибір «показати» діє для всіх полів. */
export function Under({ f, self, s, x, scope, children }: { f: Fields; self: string; s: Section; x: Field; scope: string; children?: ComponentChildren }) {
  const is = isNumber(s, x);
  const past = usePast(f, self, s, x, scope, is);
  if (!is) return null;
  const [lo, hi] = bounds(s, x, f, scope);
  const v = num(f[key(scope, s, x.id)]);
  const now = v == null || Number.isNaN(v) ? null : v;
  const open = getLocal('past', false);
  const name = [s.t, x.n].filter(Boolean).at(-1) ?? '';
  return (
    <>
      <Scale n={{ x: now, lo, hi }} past={past.map((p) => p.y)} />
      {children}
      {past.length > 1 && <button type="button" class="a-lk z-t" aria-expanded={open} aria-label={`${name}: попередні значення, ${past.length}`} onClick={() => void setLocal('past', !open)}>{open ? 'Сховати попередні' : `Попередні значення: ${past.length}`}</button>}
      {open && past.length > 1 && <Plot name="Попередні протоколи" unit={x.u} lo={lo} hi={hi} dots={[...past, ...(now == null ? [] : [{ y: now, at: 'Зараз', now: true }])]} />}
    </>
  );
}

// ---- перегляд протоколу

const LEAST = 3;
/** Числові стовпці таблиці окремими графіками. Якщо перший стовпець лише зростає, він стає віссю. */
export function TablePlots({ s }: { s: DocSec }) {
  const t = s.table;
  if (!t || s.goal || t.rows.length < LEAST) return null;
  const col = (j: number) => t.rows.map((r) => r[j]?.n?.x ?? null);
  const first = col(0);
  const axis = t.head.length > 1 && first.every((v, i) => v != null && (!i || v > first[i - 1]!)) ? first : null;
  const all = t.head.flatMap((name, j) => {
    if (axis && !j) return [];
    const dots = col(j).flatMap((y, i): Dot[] => (y == null ? [] : [{ y, x: axis?.[i] ?? undefined, at: axis ? `${t.head[0]} ${t.rows[i][0].text}` : `Рядок ${i + 1}` }]));
    const n = t.rows[0][j].n;
    return dots.length < LEAST || t.rows.some((r) => r[j].time) ? [] : [{ name, dots, lo: n?.lo, hi: n?.hi }];
  });
  return all.length ? <div class="z-g">{all.slice(0, 4).map((x) => <Plot key={x.name} {...x} />)}</div> : null;
}

interface Row { k: string; name: string; text: string; n: Num }
export const numbers = (secs: DocSec[]): Row[] => secs.flatMap((s) => [
  ...(s.cells ?? []).filter((c) => c.n?.x != null).map((c) => ({ k: c.path, name: [c.of?.name, c.of ? c.of.input : c.called || s.head || s.title].filter(Boolean).join(', '), text: c.value, n: c.n! })),
  ...(s.goal ? s.table?.rows ?? [] : []).filter((r) => r[2]?.n?.x != null).map((r) => ({ k: `${s.id}.${r[0].text}`, name: r[0].text, text: r[2].text, n: r[2].n! })),
]);
export const tailOf = (k: string): string => k.split('.').slice(-2).join('.');

/** Показники протоколу: числа з межами на шкалах, а повторені заміри — графіками. */
export function Measures({ f }: { f: Fields }) {
  const all = numbers(sections(f));
  const groups = new Map<string, Row[]>();
  for (const r of all) groups.set(tailOf(r.k), [...(groups.get(tailOf(r.k)) ?? []), r]);
  const many = (f.body as Body | undefined)?.look === 2 ? [...groups.values()].filter((g) => g.length >= LEAST) : [];
  const rest = all.filter((r) => (r.n.lo != null || r.n.hi != null) && !many.some((g) => g.includes(r)));
  if (!many.length && !rest.length) return null;
  const good = rest.filter((r) => !off(r.n.x!, [r.n.lo, r.n.hi])).length;
  // Спершу те, що поза межами: саме його шукають.
  const shown = [...rest].sort((a, b) => +off(b.n.x!, [b.n.lo, b.n.hi]) - +off(a.n.x!, [a.n.lo, a.n.hi])).slice(0, 12);
  return (
    <section class="a-sec a-prt"><div class="a-sh"><h2>Показники</h2>{rest.length > 0 && <span class="z-s">У межах: {good} з {rest.length}</span>}</div>
      <div class="a-box">
        {shown.map((r) => { const bad = off(r.n.x!, [r.n.lo, r.n.hi]); return <div class="z-r" key={r.k}><span>{r.name}</span><strong class={bad ? 'n-e' : ''}>{r.text}{bad && ' (поза межами)'}</strong><Scale n={r.n} /></div>; })}
        {many.slice(0, 4).map((g) => <Plot key={g[0].k} name={g[0].name} lo={g[0].n.lo} hi={g[0].n.hi} unit={g[0].n.u} dots={g.map((r, i) => ({ y: r.n.x!, at: `Замір ${i + 1}` }))} />)}
      </div></section>
  );
}

/** Як змінювалися числа запису від протоколу до протоколу. */
export function Trends({ list }: { list: { p: Rec; secs: DocSec[] }[] }) {
  const by = new Map<string, { name: string; u: string; lo: number | null; hi: number | null; dots: Dot[] }>();
  for (const { p, secs } of [...list].filter(({ p }) => !p.f.draft && !DEAD.includes(p.f.state)).sort((a, b) => (a.p.f.at ?? 0) - (b.p.f.at ?? 0))) {
    const once = new Set<string>();
    for (const r of numbers(secs)) {
      const k = `${tailOf(r.k)} ${r.n.u ?? ''}`;
      if (once.has(k)) continue;
      once.add(k);
      const g = by.get(k) ?? { name: r.name, u: r.n.u ?? '', lo: null, hi: null, dots: [] };
      // Діють межі останнього протоколу.
      by.set(k, { ...g, lo: r.n.lo, hi: r.n.hi, dots: [...g.dots, { y: r.n.x!, at: `${protoName(p)}${p.f.at ? `, ${day(p.f.at)}` : ''}` }] });
    }
  }
  const all = [...by.entries()].filter(([, g]) => g.dots.length >= LEAST);
  if (!all.length) return null;
  return <section class="a-sec a-prt"><h2>Зміна показників</h2><div class="a-box">{all.slice(0, 6).map(([k, g]) => <Plot key={k} name={g.name} unit={g.u} lo={g.lo} hi={g.hi} dots={g.dots} />)}</div></section>;
}

// ---- протоколи за станом

export const STAGES = [['draft', 'Заповнюється', '#C98500'], ['filled', 'На перевірці', '#6FA0F5'], ['checked', 'На затвердженні', '#1D4FB8'], ['approved', 'Затверджено', '#1E9E50']] as const;
export const stageOf = (r: Rec): string => (r.f.draft ? 'draft' : r.f.state ?? '');
export function Stages({ onPick }: { onPick: (k: string) => void }) {
  const list = every('proto').filter((p) => !p.deleted && !p.f.archived);
  const all = STAGES.map(([k, name, c]) => ({ k, name, c, n: list.filter((p) => stageOf(p) === k).length }));
  if (all.reduce((m, x) => m + x.n, 0) < 2) return null;
  return (
    <section class="a-box z-st" aria-label="Протоколи за станом"><h2>Протоколи за станом</h2>
      <div class="z-sb" aria-hidden="true">{all.map((x) => x.n > 0 && <i key={x.k} style={{ flexGrow: x.n, background: x.c }} />)}</div>
      <div class="z-lg">{all.map((x) => <button type="button" key={x.k} disabled={!x.n} onClick={() => onPick(x.k)}><i style={{ background: x.c }} /><span>{x.name}</span><strong>{x.n}</strong></button>)}</div>
    </section>
  );
}

// ---- вкладки

/** Ряд вкладок: риска під вибраною переїжджає. */
export function TabStrip({ label, group, cls = '', children }: { label: string; group?: boolean; cls?: string; children: ComponentChildren }) {
  const box = useRef<HTMLElement>(null);
  const ink = useRef<HTMLElement>(null);
  const put = () => {
    const b = box.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!ink.current) return;
    ink.current.style.opacity = b ? '1' : '0';
    if (b) Object.assign(ink.current.style, { width: `${b.offsetWidth}px`, transform: `translateX(${b.offsetLeft}px)`, top: `${b.offsetTop + b.offsetHeight - 3}px` });
  };
  useLayoutEffect(put);
  useLayoutEffect(() => {
    const o = new ResizeObserver(put);
    o.observe(box.current!);
    const t = setTimeout(() => ink.current?.setAttribute('data-live', 'yes'), 60);
    return () => { o.disconnect(); clearTimeout(t); };
  }, []);
  const inner = <>{children}<i class="z-ink" ref={ink} aria-hidden="true" /></>;
  return group ? <div class={`a-tb${cls}`} role="group" aria-label={label} ref={box as never}>{inner}</div> : <nav class="a-tb" aria-label={label} ref={box as never}>{inner}</nav>;
}

// ---- ілюстрації

const Mark = ({ x = 84, y = 60, r = 20 }: { x?: number; y?: number; r?: number }) => <><circle cx={x} cy={y} r={r} fill="#D6F0DC" stroke="#1E8E4A" /><path class="z-dr" pathLength="1" d={`M${x - r * 0.42} ${y + r * 0.04}l${r * 0.3} ${r * 0.32}l${r * 0.56} ${-r * 0.64}`} stroke="#1E8E4A" stroke-width="2.5" /></>;
const ART: Record<string, ComponentChildren> = {
  box: <><path d="M22 96H146M22 52H146M34 96V108M134 96V108" /><path d="M32 52V34H56V52M112 52V38H134V52" stroke="#CDCDCD" /><g class="z-mv"><path d="M84 54L106 64V86L84 96L62 86V64Z" fill="#DCE8FF" /><path d="M62 64L84 74L106 64M84 74V96" /></g></>,
  doc: <><path d="M20 108H148" stroke="#CDCDCD" /><rect x="52" y="16" width="60" height="84" rx="4" fill="#fff" /><path d="M64 34H100M64 48H100M64 62H84" stroke="#CDCDCD" /><g class="z-mv"><path d="M88 80L122 46L132 56L98 90L85 93Z" fill="#FFE9A8" /><path d="M115 53L125 63" /></g></>,
  bell: <><path d="M20 108H148" stroke="#CDCDCD" /><g class="z-bl"><path d="M58 84H110C104 78 103 72 103 58C103 44 95 34 84 34S65 44 65 58C65 72 64 78 58 84Z" fill="#E6DFFA" /><path d="M84 34V27M76 90C77 95 80 98 84 98S91 95 92 90" /></g><path d="M42 50C39 56 39 64 42 70M126 50C129 56 129 64 126 70" stroke="#CDCDCD" /></>,
  find: <><path d="M24 32H144M24 54H144M24 76H144M24 98H144" stroke="#DFDFDF" /><g class="z-mv"><circle cx="78" cy="56" r="25" fill="#CFEDEB" /><path d="M96 74L118 96" stroke-width="4" /><path d="M68 56H88" /></g></>,
  done: <><path d="M20 108H148" stroke="#CDCDCD" /><rect x="52" y="20" width="60" height="84" rx="4" fill="#fff" /><path d="M72 20V14H96V20" fill="#fff" /><path d="M64 40H100M64 54H92M64 68H84" stroke="#CDCDCD" /><Mark x={106} y={86} r={17} /></>,
};
export const Art = ({ k }: { k: string }) => <svg class="z-art" width="168" height="120" viewBox="0 0 168 120" fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ART[k]}</svg>;
/** Порожня сторінка: ілюстрація, що тут буде й наступна дія. */
export const Nothing = ({ art, title, text, children }: { art: string; title: string; text?: string; children?: ComponentChildren }) => (
  <div class="z-no"><Art k={art} /><strong>{title}</strong>{text && <p>{text}</p>}{children}</div>
);

/** Записи лягають у базу, щойно її збережено у файл. */
export const SaveArt = ({ left, saved }: { left: number; saved: boolean }) => (
  <svg class="z-sv" data-in={left ? undefined : 'yes'} width="148" height="100" viewBox="36 0 148 142" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path d="M66 62V120C66 129 86 136 110 136S154 129 154 120V62" fill="#fff" /><path d="M66 82C66 91 86 98 110 98S154 91 154 82M66 101C66 110 86 117 110 117S154 110 154 101" stroke="#CDCDCD" /><ellipse cx="110" cy="62" rx="44" ry="15" fill={!left && saved ? '#D6F0DC' : '#EFEFEF'} />
    {[62, 98, 134].slice(0, Math.max(1, Math.min(3, left || 3))).map((x, i) => <g key={i} style={{ '--to': `${98 - x}px`, '--i': i }}><rect x={x} y="8" width="24" height="30" rx="3" fill="#FFE9A8" /><path d={`M${x + 6} 18H${x + 18}M${x + 6} 24H${x + 18}`} /></g>)}
    {!left && saved && <Mark x={154} y={116} r={17} />}
  </svg>
);
/** Зелена галочка виконаного. */
export const Done = () => <svg class="z-ok" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#D6F0DC" /><path class="z-dr" pathLength="1" d="M7 12.5L10.5 16L17 8.5" stroke="#1E8E4A" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" /></svg>;
