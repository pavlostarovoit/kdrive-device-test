import type { ComponentChildren } from 'preact';
import { ACT } from './icons.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Crop } from './crop.tsx';
import { PhotoButton } from './gallery.tsx';
import { addFile, addPhoto, CanvasBlocked, MAX_FILE, blobUrl, find, get, guest, getBlob, live, me, save, versions, type Area, type Rec } from './store.ts';
import { card, linkedFrom, links, deepParts, parentsOf, partsOf, protosOf, protosWith, titleOf, typeName, matches, THING, usesOf, type Card, type State } from './domain.ts';
import { THINGS, type Attached, type Entity, type Fields, type Photo, type Thing } from './model.ts';

// ---- адреси сторінок

export const go = (path: string): void => {
  location.hash = path;
};
export const back = (or = '/today'): void => {
  if (history.length > 1) history.back();
  else go(or);
};
const HOME: Partial<Record<Entity, string>> = { item: 'items', proto: 'protos', draw: 'draws', lot: 'lots', tool: 'tools', tpl: 'tpls', cmp: 'cmp' };
/** Чи має запис власну сторінку. */
export const hasPage = (r: { e: Entity }): boolean => !!HOME[r.e];
export const pathOf = (r: { e: Entity; id: string }, tail = ''): string => `/${HOME[r.e]}/${r.id}${tail}`;
/** Повна адреса запису. У ній лише випадковий код: дані видно тільки тому, хто має базу. */
export const linkOf = (r: { e: Entity; id: string }): string => `${location.origin}${location.pathname}#${pathOf(r)}`;
/** Посилання на запис. «?a4» потрібне для PDF: без нього браузер вважав би адресу місцем у самому PDF. */
export const To = ({ id, children }: { id?: string; children: ComponentChildren }) => {
  const r = id ? find(id) : null;
  return r ? <a href={linkOf(r).replace('#', '?a4#')} onClick={(e) => { e.preventDefault(); go(pathOf(r)); }}>{children}</a> : <>{children}</>;
};
export const newPath = (e: Entity, query = ''): string => `/${HOME[e]}/${crypto.randomUUID()}/edit${query}`;

// ---- дрібні частини

export const ICONS = {
  today: 'M19 3H18V1H16V3H8V1H6V3H5C3.89 3 3 3.9 3 5V19C3 20.11 3.9 21 5 21H19C20.11 21 21 20.11 21 19V5C21 3.9 20.11 3 19 3M19 19H5V9H19V19M19 7H5V5H19V7Z',
  items: 'M21,16.5C21,16.88 20.79,17.21 20.47,17.38L12.57,21.82C12.41,21.94 12.21,22 12,22C11.79,22 11.59,21.94 11.43,21.82L3.53,17.38C3.21,17.21 3,16.88 3,16.5V7.5C3,7.12 3.21,6.79 3.53,6.62L11.43,2.18C11.59,2.06 11.79,2 12,2C12.21,2 12.41,2.06 12.57,2.18L20.47,6.62C20.79,6.79 21,7.12 21,7.5V16.5M12,4.15L6.04,7.5L12,10.85L17.96,7.5L12,4.15M5,15.91L11,19.29V12.58L5,9.21V15.91M19,15.91V9.21L13,12.58V19.29L19,15.91Z',
  protos: 'M6,2A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2H6M6,4H13V9H18V20H6V4M8,12V14H16V12H8M8,16V18H13V16H8Z',
  lock: 'M12,17C10.89,17 10,16.1 10,15C10,13.89 10.89,13 12,13A2,2 0 0,1 14,15A2,2 0 0,1 12,17M18,20V10H6V20H18M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V10C4,8.89 4.89,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z',
  more: 'M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z',
  cmp: 'M22,21H2V3H4V19H6V10H10V19H12V6H16V19H18V14H22V21Z',
  draws: 'M3,3V21H21L3,3M5,7.83L16.17,19H5V7.83M7,12.66V17H11.34L7,12.66Z',
  gear: 'M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z',
  lots: 'M20 21H4V10H6V19H18V10H20V21M3 3H21V9H3V3M9.5 11H14.5C14.78 11 15 11.22 15 11.5V13H9V11.5C9 11.22 9.22 11 9.5 11M5 5V7H19V5H5Z',
  tools: 'M1.39,18.36L3.16,16.6L4.58,18L5.64,16.95L4.22,15.54L5.64,14.12L8.11,16.6L9.17,15.54L6.7,13.06L8.11,11.65L9.53,13.06L10.59,12L9.17,10.59L10.59,9.17L13.06,11.65L14.12,10.59L11.65,8.11L13.06,6.7L14.47,8.11L15.54,7.05L14.12,5.64L15.54,4.22L18,6.7L19.07,5.64L16.6,3.16L18.36,1.39L22.61,5.64L5.64,22.61L1.39,18.36Z',
  dots: 'M16,12A2,2 0 0,1 18,10A2,2 0 0,1 20,12A2,2 0 0,1 18,14A2,2 0 0,1 16,12M10,12A2,2 0 0,1 12,10A2,2 0 0,1 14,12A2,2 0 0,1 12,14A2,2 0 0,1 10,12M4,12A2,2 0 0,1 6,10A2,2 0 0,1 8,12A2,2 0 0,1 6,14A2,2 0 0,1 4,12Z',
  sync: 'M21,9L17,5V8H10V10H17V13M7,11L3,15L7,19V16H14V14H7V11Z',
  fold: 'M18.41,7.41L17,6L11,12L17,18L18.41,16.59L13.83,12L18.41,7.41M12.41,7.41L11,6L5,12L11,18L12.41,16.59L7.83,12L12.41,7.41Z',
};
/** Вид запису має ту саму іконку, що й розділ у меню. */
export const REC_ICON: Record<Thing | 'item', string> = { item: ICONS.items, lot: ICONS.lots, tool: ICONS.tools, draw: ICONS.draws };
const MENU_ICON: Record<string, string> = {
  'Створити копію': ACT.copy, 'Надати доступ': ACT.share, 'Змінити пароль': ICONS.lock, 'Відновити': ACT.back, 'Повернути з архіву': ACT.back, 'Архівувати': ACT.archive, 'Видалити': ACT.del, 'Переглянути': ICONS.protos, 'Скопіювати посилання': ACT.link, 'Повернути на доопрацювання': ACT.back, 'Позначити перевіреним': ACT.ok, 'Затвердити': ACT.ok, 'Скасувати протокол': ACT.cancel, 'Закрити': ACT.close,
};
export const Icon = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>
);
export const Chip = ({ s }: { s: State | null | undefined }) => (s?.text ? <span class="a-c" data-t={s.tone || 'info'}>{s.text}</span> : null);
export const Thumb = ({ c }: { c: Card }) => (c.pic ? <img class="a-th" src={c.pic} alt="" /> : c.hasPic ? <span class="a-th a-th0" /> : null);

export const Link = ({ onClick, children, label }: { onClick: () => void; children: ComponentChildren; label?: string }) => (
  <button type="button" class="a-lk" aria-label={label} onClick={onClick}>{children}</button>
);
export const Btn = ({ onClick, children, second, off, danger }: { onClick: () => void; children: ComponentChildren; second?: boolean; off?: boolean; danger?: boolean }) => (
  <button type="button" class={`a-b${second ? ' a-b2' : ''}${danger ? ' a-del' : ''}`} disabled={off} onClick={onClick}>{children}</button>
);

export interface Opt {
  /** Група, під назвою якої стоїть варіант. */
  group?: string;
  icon?: string;
  v: string;
  name: string;
}
/** Вибір одного варіанта кнопками. Повторне натискання знімає вибір, якщо `clear`. */
/** Варіанти за групами; варіанти без групи стоять першими. */
const byGroup = (opts: Opt[]): [string, Opt[]][] => [...new Set(opts.map((o) => o.group ?? ''))].sort((a, b) => +!!a - +!!b).map((g) => [g, opts.filter((o) => (o.group ?? '') === g)]);
export const Chips = ({ opts, value, onPick, label, clear }: { opts: Opt[]; value: string; onPick: (v: string) => void; label?: string; clear?: boolean }) => {
  const chip = (o: Opt) => <button type="button" class="a-ch" key={o.v} aria-pressed={o.v === value} onClick={() => onPick(clear && o.v === value ? '' : o.v)}>{o.icon && <Icon d={o.icon} size={16} />}{o.name}</button>;
  if (!opts.some((o) => o.group)) return <div class="a-cs" role="group" aria-label={label}>{opts.map(chip)}</div>;
  return <div class="b-ty" role="group" aria-label={label}>{byGroup(opts).map(([g, a]) => <div key={g} role={g ? 'group' : undefined} aria-label={g || undefined}>{g && <span>{g}</span>}<div class="a-cs">{a.map(chip)}</div></div>)}</div>;
};
/** Приглушена позначка біля назви поля, яке можна не заповнювати. */
export const Optional = () => <small class="x-opt"> (необов'язково)</small>;
export const Text = ({ name, opt, value, onInput, note, bad, area, type = 'text', mode, placeholder, auto }: {
  name: string; opt?: boolean; value: string; onInput: (v: string) => void; note?: ComponentChildren; bad?: boolean; area?: boolean; type?: string; mode?: string; placeholder?: string; auto?: string;
}) => (
  <label class="n-f">
    <span>{name}{opt && <Optional />}</span>
    {area
      ? <textarea rows={2} value={value} onInput={(e) => onInput(e.currentTarget.value)} />
      : <input type={type as any} inputMode={mode as any} autocomplete={(auto ?? 'off') as any} placeholder={placeholder} value={value} onInput={(e) => onInput(e.currentTarget.value)} />}
    {note && <small class={bad ? 'n-e' : ''}>{note}</small>}
  </label>
);
export const Select = ({ label, value, opts, onPick }: { label: string; value: string; opts: Opt[]; onPick: (v: string) => void }) => (
  <select class="x-sel" aria-label={label} value={value} onChange={(e) => onPick(e.currentTarget.value)}>
    {byGroup(opts).map(([g, a]) => { const x = a.map((o) => <option key={o.v} value={o.v}>{o.name}</option>); return g ? <optgroup key={g} label={g}>{x}</optgroup> : x; })}
  </select>
);
export const Sec = ({ title, action, children, hit, id }: { title: ComponentChildren; action?: ComponentChildren; children: ComponentChildren; hit?: boolean; id?: string }) => (
  <section class="a-sec a-prt" id={id} data-hit={hit ? 'yes' : undefined}>
    {action ? <div class="a-sh"><h2>{title}</h2>{action}</div> : <h2>{title}</h2>}
    {children}
  </section>
);
export const Empty = ({ children }: { children: ComponentChildren }) => <div class="a-row"><span class="a-rt"><span>{children}</span></span></div>;
/** Порожніх полів на сторінках перегляду не показуємо. */
export const Kv = ({ rows }: { rows: [string, ComponentChildren][] }) => (
  <div class="a-box">{!rows.some(([, b]) => b) && <Empty>Ще нічого не заповнено</Empty>}{rows.filter(([, b]) => b).map(([a, b]) => <div class="a-kv" key={a}><span>{a}</span><strong>{b}</strong></div>)}</div>
);
/** Довгий текст у таблиці: перші три рядки, решта — за натисканням. */
export function Long({ children: text }: { children: string }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open || !box.current) return;
    const el = box.current;
    // Чи є що розгортати, залежить від ширини стовпця.
    const o = new ResizeObserver(() => el.dataset.open || setMore(el.scrollHeight > el.clientHeight + 1));
    o.observe(el);
    return () => o.disconnect();
  }, [open, text]);
  return (
    <>
      <div ref={box} class="x-long" data-open={open ? 'yes' : undefined}>{text}</div>
      {more && <button type="button" class="a-lk" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Згорнути' : 'Розгорнути'}</button>}
    </>
  );
}
export const CardText = ({ c, extra }: { c: Card; extra?: ComponentChildren }) => (
  <span class="a-rt"><strong>{c.title}</strong>{c.l1 && <span>{c.l1}</span>}{c.l2 && <span>{c.l2}</span>}{extra}</span>
);
export const RecRow = ({ r, onClick, action, extra }: { r: Rec; onClick?: () => void; action?: ComponentChildren; extra?: ComponentChildren }) => {
  const c = card(r);
  const inner = <><Thumb c={c} /><CardText c={c} extra={extra} /><Chip s={c.state} />{action}</>;
  return onClick ? <button type="button" class="a-row" onClick={onClick}>{inner}</button> : <div class="a-row">{inner}</div>;
};

/** Дія меню; повернений текст меню покаже біля себе. */
export interface MenuItem { name: string; go: () => void | Promise<string>; del?: boolean }
/** Меню «⋯»; закривається натисканням будь-де або Esc. */
export function Menu({ label, items, plain }: { label: string; items: MenuItem[]; plain?: boolean }) {
  const [open, set] = useState(false);
  const [msg, say] = useSaid();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) set(false);
    };
    addEventListener('pointerdown', off);
    addEventListener('keydown', off);
    return () => {
      removeEventListener('pointerdown', off);
      removeEventListener('keydown', off);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <div class="a-mn" ref={box}><span role="status" class="x-said">{msg}</span>
      <button type="button" class={plain ? 'a-dt' : 'a-b a-b2'} aria-label={label} title="Дії" aria-expanded={open} onClick={() => set(!open)}><Icon d={ICONS.dots} size={24} /></button>
      {open && <div class="a-ml">{items.map((i) => <button type="button" key={i.name} class={i.del ? 'a-del' : ''} onClick={() => { set(false); void i.go()?.then(say); }}><Icon d={MENU_ICON[i.name] ?? ACT.edit} size={18} />{i.name}</button>)}</div>}
    </div>
  );
}

/** Підтвердження в сторінці замість системного вікна. `why` — потрібне пояснення. */
export function Ask({ text, yes, no = 'Скасувати', why, onYes, onNo }: { text: ComponentChildren; yes: string; no?: string; why?: string; onYes: (why: string) => void; onNo: () => void }) {
  const [t, set] = useState('');
  return (
    <div class="n-note">
      <p>{text}</p>
      {why && <Text name={why} value={t} onInput={set} area />}
      <div class="a-cs"><Btn off={!!why && !t.trim()} onClick={() => onYes(t.trim())}>{yes}</Btn><Btn second onClick={onNo}>{no}</Btn></div>
    </div>
  );
}

/** Вибір запису зі списку з фото, даними, станом і пошуком. */
export function Picker({ from, onPick, empty = 'Нічого не знайдено.', label }: { from: Rec[]; onPick: (r: Rec) => void; empty?: string; label: string }) {
  const [q, set] = useState('');
  const found = from.map((r) => ({ r, c: card(r) })).filter((x) => !q.trim() || matches(x.c, q.trim()));
  return (
    <>
      {from.length > 4 && <input class="a-find" type="search" aria-label={`${label}: пошук`} placeholder="Номер, назва, опис або стан" value={q} onInput={(e) => set(e.currentTarget.value)} />}
      {found.length > 0 && (
        <div class="a-pk" role="group" aria-label={label}>
          {found.slice(0, 50).map(({ r, c }) => (
            <button type="button" class="a-row" key={r.id} onClick={() => onPick(r)}><Thumb c={c} /><CardText c={c} /><Chip s={c.state} /></button>
          ))}
        </div>
      )}
      {!found.length && <p>{empty}</p>}
      {found.length > 50 && <p>Показано перші 50. Уточніть пошук.</p>}
    </>
  );
}

const listed = (x: string[]): string => x.map((n) => n.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' або $1');
/** Прив'язаний виріб у формі виробу: позначка каже, чи він є частиною. */
const Inside = ({ r, into, on, why, onToggle, onDrop }: { r: Rec; /** Номер запису, який редагують. */ into: string; on?: boolean; why?: string; onToggle: () => void; onDrop: () => void }) => (
  <div class="x-in">
    <RecRow r={r} action={<Link label={`Прибрати ${titleOf(r)}`} onClick={onDrop}>Прибрати</Link>} />
    <label class="b-ck"><input type="checkbox" checked={!!on} disabled={!!why} onChange={onToggle} /><span><b>{titleOf(r)}</b> входить у <b>{into}</b>{why && `. ${why}`}</span></label>
  </div>
);
/** Прив'язані записи: однаково у виробі, протоколі, шаблоні й на сторінці креслення. */
export function LinkBox({ f, set, id: self = '', fixed, note, canNew, items, tree, kinds = tree === 'tool' ? ['tool', 'draw'] : tree ? ['item', ...THINGS] : items ? [...THINGS, 'item'] : THINGS }: { f: Fields; set: (k: string, v: any) => void; fixed?: boolean; note?: string; canNew?: boolean; /** Можна прив'язувати й вироби. */ items?: boolean; /** Сторінка виробу або обладнання: прив'язаний запис того самого виду може входити в нього. */ tree?: 'item' | 'tool'; kinds?: (Thing | 'item')[]; /** Запис, для якого показати й записи, прив'язані з їхнього боку. */ id?: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Thing | 'item'>(kinds[0]);
  const only = kinds.length === 1;
  // Виріб, що входить у цей, записано як частину, решту — як прив'язку; у формі це один список.
  const parts = tree ? partsOf(f) : [];
  const [slot, setSlot] = useState('');
  const name = f.num || f.name || 'цей запис';
  const up = tree && self ? parentsOf(self) : [];
  const all = (fixed ? usesOf(f) : links(f)).filter((id) => !only || (find(id)?.e ?? f[`link.${id}`]) === kinds[0] && !parts.some((p) => p.item === id));
  const own = tree && !fixed ? all.filter((id) => f[`link.${id}`] !== tree) : all;
  const beside = tree && !fixed ? all.filter((id) => f[`link.${id}`] === tree) : [];
  /** Чому виріб не може входити в цей. */
  const stuck = (r: Rec): string => (deepParts(r.f).some((p) => p.id === self) ? `Навпаки: ${name} уже входить у ${titleOf(r)}` : '');
  const inside = (r: Rec) => {
    const free = parts.find((p) => p.slot === slot) ?? parts.find((p) => !p.item && p.type === r.f.type);
    set(`part.${free?.slot ?? crypto.randomUUID()}`, { t: free?.type || (r.f.type ?? ''), i: r.id });
    setSlot('');
  };
  const add = (r: Rec) => (tree && r.e === tree && !stuck(r) ? inside(r) : set(`link.${r.id}`, r.e));
  const want = parts.find((p) => p.slot === slot)?.type;
  const far = self ? linkedFrom(self).filter((r) => !own.includes(r.id)) : [];
  return (
    <Sec title={only ? 'Креслення' : kinds.includes('item') ? 'Прив\'язані записи' : kinds.length === 2 ? 'Обладнання й креслення' : 'Матеріали, обладнання й креслення'} action={!fixed && <Link label={`${open ? 'Готово' : '+ Прив\'язати'}: ${listed(kinds.map((k) => THING[k].one))}`} onClick={() => { setOpen(!open); setSlot(''); }}>{open ? 'Готово' : '+ Прив\'язати'}</Link>}>
      <div class="a-box">
        {open && !fixed && (
          <div class="a-pad x-line">
            {!only && <Chips label="Що прив'язати" opts={kinds.map((v) => ({ v, name: THING[v].one, icon: REC_ICON[v] }))} value={kind} onPick={(v) => setKind(v as Thing)} />}
            <Picker key={kind} label="Знайдені записи" from={live(kind).filter((r) => !f[`link.${r.id}`] && r.id !== f.item && r.id !== self && !far.includes(r) && !parts.some((p) => p.item === r.id) && (!want || kind !== tree || r.f.type === want) && (!slot || !stuck(r)))} onPick={add} empty={kind === 'item' ? 'Виробів для вибору немає.' : THING[kind].none} />
            {canNew && !guest() && kind !== 'item' && <Link onClick={() => go(newPath(kind))}>+ {THING[kind].add}</Link>}
          </div>
        )}
        {fixed && parts.length > 0 && <h3 class="x-gh">Входить у {name}</h3>}
        {parts.map((p) => {
          const r = p.item ? find(p.item) : null;
          const k = `part.${p.slot}`;
          if (r) return fixed ? <RecRow key={p.slot} r={r} onClick={() => go(pathOf(r))} extra={!guest() && tree === 'item' && !protosOf(r.id).length && !protosWith(r.id).length && <span data-bad="bad">Встановлено без протоколу</span>} />
            : <Inside key={p.slot} r={r} into={name} on onToggle={() => { set(k, null); set(`link.${r.id}`, tree); }} onDrop={() => set(k, null)} />;
          return <div class="a-row" key={p.slot}><span class="a-rt"><strong>{typeName(p.type) || 'Без типу'}</strong><span>{p.item ? 'Запис ще не отримано з іншого пристрою' : 'Ще не вибрано'}</span></span>{!fixed && <span class="a-act">{!p.item && <Link label={`${typeName(p.type)}: вибрати`} onClick={() => { setKind('item'); setSlot(p.slot); setOpen(true); }}>Вибрати</Link>}<Link onClick={() => set(k, null)}>Прибрати</Link></span>}</div>;
        })}
        {beside.map((id) => {
          const r = find(id);
          return r && <Inside key={id} r={r} into={name} why={stuck(r)} onToggle={() => { set(`link.${id}`, null); inside(r); }} onDrop={() => set(`link.${id}`, null)} />;
        })}
        {fixed && up.length > 0 && <><h3 class="x-gh">{name} входить у</h3>{up.map((r) => <RecRow key={r.id} r={r} onClick={() => go(pathOf(r))} />)}</>}
        {fixed && (parts.length > 0 || up.length > 0) && own.length + far.length > 0 && <h3 class="x-gh">Інші прив'язки</h3>}
        {own.map((id) => {
          const r = find(id);
          const drop = !fixed && <Link label="Прибрати прив'язку" onClick={() => set(`link.${id}`, null)}>Прибрати</Link>;
          return r ? <RecRow key={id} r={r} onClick={fixed ? () => go(pathOf(r)) : undefined} action={drop} extra={r.deleted && <span data-bad="bad">Запис видалено</span>} />
            : <div class="a-row" key={id}><span class="a-rt"><span>Запис ще не отримано з іншого пристрою</span></span>{drop}</div>;
        })}
        {far.map((r) => <RecRow key={r.id} r={r} onClick={fixed ? () => go(pathOf(r)) : undefined} extra={!fixed && <span>Прив'язано на сторінці цього запису</span>} />)}
        {!own.length && !far.length && !parts.length && !beside.length && !up.length && <Empty>Ще нічого не прив'язано</Empty>}
      </div>
      {note && <p>{note}</p>}
    </Sec>
  );
}

// ---- файли

const VIEW = /^(application\/pdf|image\/(png|jpeg|webp|gif))$/;
const sizeOf = (n: number): string => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1048576).toFixed(1).replace('.', ',')} МБ`);

function FileRow({ x, onDrop }: { x: Attached; onDrop?: () => void }) {
  const [url, set] = useState<string | null | undefined>();
  // У браузері відкриваються лише PDF і зображення; решту можна тільки зберегти.
  const view = VIEW.test(x.type);
  useEffect(() => {
    let on = true;
    void blobUrl(x.n, view ? x.type : 'application/octet-stream').then((u) => on && set(u));
    return () => {
      on = false;
    };
  }, [x.n]);
  return (
    <div class="a-row"><span class="a-rt"><strong class="x-fn">{x.name}</strong><span>{url === null ? 'Файл ще не отримано з іншого пристрою' : sizeOf(x.size)}</span></span>
      <span class="a-act">{url && view && <a class="a-lk" href={url} target="_blank" rel="noopener" aria-label={`Відкрити ${x.name}`}>Відкрити</a>}{url && <a class="a-lk" href={url} download={x.name} aria-label={`Зберегти ${x.name}`}>Зберегти</a>}
        {onDrop && <Link label={`Прибрати файл ${x.name}`} onClick={onDrop}>Прибрати</Link>}</span></div>
  );
}

/** Файли креслення. Без `onChange` — лише перегляд. */
export function Files({ value, onChange }: { value: Attached[]; onChange?: (v: Attached[]) => void }) {
  const [msg, say] = useState('');
  const add = async (files: File[]) => {
    const big = files.filter((f) => f.size > MAX_FILE * 1048576);
    const bad: string[] = [];
    let next = value;
    say('Додаю файли…');
    for (const f of files) {
      if (big.includes(f)) continue;
      try {
        const x = await addFile(f);
        next = [...next.filter((y) => y.n !== x.n), x];
      } catch {
        bad.push(f.name);
      }
    }
    if (next !== value) onChange!(next);
    say([big.length && `Більші за ${MAX_FILE} МБ, не додано: ${big.map((f) => f.name).join(', ')}.`, bad.length && `Не вдалося прочитати: ${bad.join(', ')}.`].filter(Boolean).join(' '));
  };
  return (
    <div class="a-box">
      {value.map((x) => <FileRow key={x.n} x={x} onDrop={onChange && (() => onChange(value.filter((y) => y !== x)))} />)}
      {!value.length && <Empty>Файлів ще немає</Empty>}
      {onChange && <div class="a-pad x-top"><div class="a-cs"><label class="a-b a-b2 a-file"><input type="file" multiple onChange={(e) => { const t = e.currentTarget; void add([...(t.files ?? [])]); t.value = ''; }} />Додати файл</label></div><p>PDF, зображення або файл САПР, до {MAX_FILE} МБ. Файли збільшують файл бази.</p></div>}
      {msg && <p class="a-pad" role="status">{msg}</p>}
    </div>
  );
}

// ---- фото

export function Full({ p, alt = 'Фото' }: { p: Photo; alt?: string }) {
  const [src, set] = useState<string | null | undefined>();
  useEffect(() => {
    let on = true;
    void blobUrl(p.n).then((u) => on && set(u));
    return () => {
      on = false;
    };
  }, [p.n]);
  return <img class="x-full" src={src ?? p.t} alt={src === null ? `${alt}, повний розмір ще не отримано` : alt} />;
}

/** Вибір, знімання й вставлення фото. `main` — чи показувати вибір фото для списку. */
const NO_PIC = 'У буфері немає зображення. Скопіюйте саме фото, а не посилання.';
const KEYS = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V';
export const BLOCKED = 'Браузер спотворює фото, щоб захистити від стеження, тому його не збережено. Натисніть значок зображення ліворуч в адресному рядку, дозвольте доступ до canvas для цього сайту й повторіть.';

export function Photos({ value, onChange, main }: { value: Photo[]; onChange: (v: Photo[]) => void; main?: boolean }) {
  const [msg, say] = useState('');
  const now = useRef(value);
  now.current = value;
  /** Фото, які чекають на вибір області; `old` — уже додане фото, яке обрізають. */
  const [queue, setQueue] = useState<{ files: Blob[]; total: number; old?: Photo } | null>(null);
  const failed = useRef(0);
  const [note, setNote] = useState('');
  /** Користувач натиснув «Вставити скопійоване» саме тут і ще нічого не вставив. */
  const armed = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  busy.current = !!queue;
  // Подія вставлення не потребує дозволу на буфер, тому працює і в LibreWolf.
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      const mine = armed.current || (![...document.querySelectorAll<HTMLElement>('[data-armed]')].length && document.querySelectorAll('.x-phr').length === 1);
      if (!mine || busy.current || (!files.length && !armed.current)) return;
      if (!files.length) return say(NO_PIC);
      e.preventDefault();
      arm(false);
      add(files);
    };
    document.addEventListener('paste', on);
    return () => document.removeEventListener('paste', on);
  }, []);
  const arm = (on: boolean) => {
    if (on) document.querySelectorAll('[data-armed]').forEach((x) => x.dispatchEvent(new Event('disarm')));
    armed.current = on;
    root.current?.toggleAttribute('data-armed', on);
  };
  useEffect(() => {
    const el = root.current!;
    const off = () => { arm(false); say(''); };
    el.addEventListener('disarm', off);
    return () => el.removeEventListener('disarm', off);
  }, []);
  const add = (files: Blob[]) => {
    const pics = files.filter((f) => f.type.startsWith('image/'));
    if (!pics.length) return say('Серед вибраного немає зображень.');
    failed.current = 0;
    say('');
    setQueue({ files: pics, total: pics.length });
  };
  const put = async (f: Blob, area?: Area, old?: Photo) => {
    try {
      const p = await addPhoto(f, area);
      const list = now.current.filter((x) => x.n !== p.n || x.n === old?.n);
      onChange((now.current = old ? list.map((x) => (x.n === old.n ? p : x)) : [...list, p]));
      return true;
    } catch (e) {
      if (e instanceof CanvasBlocked) return false;
      failed.current += 1;
      return true;
    }
  };
  const next = (n = 1) => {
    setNote('');
    const files = queue!.files.slice(n);
    setQueue(files.length ? { ...queue!, files } : null);
    say(failed.current ? `Не вдалося прочитати: ${failed.current}. Підійдуть JPEG, PNG або WebP.` : '');
  };
  const take = async (area: Area) => {
    const [f] = queue!.files;
    say('Зберігаю фото…');
    if (queue!.old && area.w > 0.995 && area.h > 0.995) return next();
    if (await put(f, area, queue!.old)) return next();
    say('');
    setNote(BLOCKED);
  };
  const takeAll = async () => {
    const { files } = queue!;
    say('Зберігаю фото…');
    for (const [i, f] of files.entries()) {
      if (await put(f)) continue;
      say('');
      setQueue({ ...queue!, files: files.slice(i) });
      return setNote(BLOCKED);
    }
    setNote('');
    setQueue(null);
    say(failed.current ? `Не вдалося прочитати: ${failed.current}. Підійдуть JPEG, PNG або WebP.` : '');
  };
  const recrop = async (p: Photo) => {
    const f = await getBlob(p.n);
    if (!f) return say('Повний розмір цього фото ще не отримано з іншого пристрою.');
    failed.current = 0;
    say('');
    setQueue({ files: [f], total: 1, old: p });
  };
  const paste = async () => {
    arm(true);
    const slow = setTimeout(() => armed.current && say(`Підтвердьте вставлення у віконці браузера або натисніть ${KEYS}.`), 500);
    try {
      const items = await navigator.clipboard.read();
      if (!armed.current) return; // уже вставлено клавішами
      const blobs = await Promise.all(items.flatMap((i) => i.types.filter((t) => t.startsWith('image/')).slice(0, 1).map((t) => i.getType(t))));
      if (!blobs.length) return say(NO_PIC);
      arm(false);
      add(blobs);
    } catch {
      if (armed.current) say(`Натисніть ${KEYS}, щоб вставити фото: кнопці браузер буфер не відкрив.`);
    } finally {
      clearTimeout(slow);
    }
  };
  return (
    <>
      {value.length > 0 && (
        <div class="a-phs">
          {value.map((p, i) => (
            <div class="a-phe" key={p.n}>
              <PhotoButton photos={value} i={i}><img class="a-pic" src={p.t} alt="" /></PhotoButton>
              {main && (i ? <Link onClick={() => onChange([p, ...value.filter((x) => x !== p)])}>Показувати в списку</Link> : <Chip s={{ text: 'У списку', tone: '' }} />)}
              <Link label={`Обрізати фото ${i + 1}`} onClick={() => void recrop(p)}>Обрізати</Link>
              <Link label={`Прибрати фото ${i + 1}`} onClick={() => onChange(value.filter((x) => x !== p))}>Прибрати</Link>
            </div>
          ))}
        </div>
      )}
      <div class="a-cs x-phr" ref={root}>
        <label class="a-b a-b2 a-file"><input type="file" accept="image/*" multiple onChange={(e) => { const t = e.currentTarget; add([...(t.files ?? [])]); t.value = ''; }} />Камера або файл</label>
        <Btn second onClick={() => void paste()}>Вставити скопійоване</Btn>
      </div>
      {queue && <Crop key={queue.files.length} note={note} file={queue.files[0]} rest={queue.files.length - 1}
        title={queue.total > 1 ? `Фото ${queue.total - queue.files.length + 1} з ${queue.total}` : queue.old ? 'Обрізати фото' : 'Нове фото'} action={queue.old ? 'Зберегти' : 'Додати фото'}
        onDone={(x) => void take(x)} onRest={() => void takeAll()} onCancel={() => next()} onBad={() => { failed.current += 1; next(); }} />}
      {msg && <p role="status">{msg}</p>}
    </>
  );
}

/** Заголовок сторінки запису з фото, які відкриваються в галереї. */
/** Копіює адресу запису й повертає, що сказати людині. */
export async function copyLink(r: { e: Entity; id: string }): Promise<string> {
  try {
    await navigator.clipboard.writeText(linkOf(r));
    return 'Скопійовано';
  } catch {
    // Браузер міг закрити буфер для сторінки: пробуємо давніший спосіб.
    const t = Object.assign(document.createElement('textarea'), { value: linkOf(r) });
    document.body.append(t);
    t.select();
    const done = document.execCommand('copy');
    t.remove();
    return done ? 'Скопійовано' : 'Браузер не дав скопіювати';
  }
}
/** Коротка відповідь біля кнопки, яка сама зникає. */
function useSaid(): [string, (x: string) => void] {
  const [msg, say] = useState('');
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => say(''), 2500);
    return () => clearTimeout(t);
  }, [msg]);
  return [msg, say];
}
/** Кнопка сторінки запису: копіює його адресу. */
export function CopyLink({ r }: { r: { e: Entity; id: string } }) {
  const [msg, say] = useSaid();
  return <span class="x-copy"><span role="status" class="x-said">{msg}</span><button type="button" class="a-b a-b2 x-cols-b" aria-label="Скопіювати посилання" title="Скопіювати посилання" onClick={() => void copyLink(r).then(say)}><Icon d={ACT.link} size={20} /></button></span>;
}

export function Head({ title, sub, photos = [], children, below }: { title: string; sub: ComponentChildren; photos?: Photo[]; children?: ComponentChildren; below?: ComponentChildren }) {
  const pic = (i: number, cls: string) => (
    <PhotoButton key={photos[i].n} photos={photos} i={i}><img class={cls} src={photos[i].t} alt="" /></PhotoButton>
  );
  return (
    <div class="a-hd">
      <div class="a-tt">
        <div class="a-hw">
          {photos.length > 0 && <div class="a-hp">{pic(0, 'a-hi')}</div>}
          <div><h1>{title}</h1><p>{sub}</p>{photos.length > 1 && <div class="a-hs">{photos.slice(1).map((_, i) => pic(i + 1, 'a-th'))}</div>}</div>
        </div>
        <div class="a-cs a-ac">{children}</div>
      </div>
      {below}
    </div>
  );
}

// ---- форма запису

export interface Form {
  f: Fields;
  set: (k: string, v: any) => void;
  /** Форма ще не завершена: зміни зберігаються самі. */
  auto: boolean;
  isNew: boolean;
  dirty: boolean;
  savedAt: number | null;
  error: string;
  /** Завершує форму. `more` записується разом із нею. */
  finish: (more?: Fields) => Promise<boolean>;
  /** Записує чернетку негайно. */
  flush: () => Promise<void>;
  /** Забуває незбережене. */
  drop: () => void;
}

/**
 * Нова форма й чернетка зберігаються самі, завершений запис — лише кнопкою.
 * Запис створюється після першої зміни, тож порожніх чернеток не буває.
 */
export function useForm(e: Entity, id: string, init: () => Fields, store: number): Form {
  const rec = get(e, id);
  const auto = !rec || !!rec.f.draft;
  const ref = useRef<{ f: Fields; dirty: Set<string>; seen: ReturnType<typeof versions>; timer: any; since: number; off: boolean } | null>(null);
  ref.current ??= { f: rec ? { ...rec.f } : init(), dirty: new Set(), seen: versions(rec), timer: 0, since: 0, off: false };
  const s = ref.current;
  const [, draw] = useState(0);
  const [savedAt, setAt] = useState<number | null>(null);
  const [error, setError] = useState('');

  // Зміни з іншого пристрою з'являються в полях, яких тут не чіпали.
  useEffect(() => {
    const now = get(e, id);
    if (!now) return;
    let changed = false;
    for (const k of Object.keys(now.f)) {
      if (s.dirty.has(k) || s.f[k] === now.f[k]) continue;
      s.f = { ...s.f, [k]: now.f[k] };
      s.seen[k] = versions(now)[k];
      changed = true;
    }
    if (changed) draw((n) => n + 1);
  }, [store]);

  const write = async (more: Fields = {}): Promise<boolean> => {
    clearTimeout(s.timer);
    s.since = 0;
    const known = get(e, id);
    const keys = known ? [...s.dirty] : Object.keys(s.f);
    const f = Object.fromEntries(keys.map((k) => [k, s.f[k]]).filter(([, v]) => v !== undefined));
    if (!keys.length && !Object.keys(more).length) return true;
    const sent = new Map(keys.map((k) => [k, s.f[k]]));
    try {
      await save(e, id, { ...f, ...(known ? {} : { draft: true, at: Date.now() }), ...more }, s.seen);
      const now = versions(get(e, id));
      for (const [k, v] of sent) if (s.f[k] === v) s.dirty.delete(k);
      s.seen = { ...s.seen, ...Object.fromEntries([...keys, ...Object.keys(more)].map((k) => [k, now[k]])) };
      s.f = { ...s.f, ...more };
      setAt(Date.now());
      setError('');
      return true;
    } catch (x) {
      setError(x instanceof DOMException && x.name === 'QuotaExceededError' ? 'На пристрої немає місця. Звільніть пам\'ять і повторіть.' : 'Не вдалося зберегти. Повторіть або збережіть базу у файл.');
      return false;
    }
  };
  const flush = async () => {
    if (!s.off && s.dirty.size && (!get(e, id) || get(e, id)!.f.draft)) await write();
  };
  const last = useRef(flush);
  last.current = flush;
  useEffect(() => {
    const now = () => void last.current();
    const hide = () => document.visibilityState === 'hidden' && now();
    addEventListener('pagehide', now);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('pagehide', now);
      document.removeEventListener('visibilitychange', hide);
      now();
    };
  }, []);

  return {
    f: s.f, auto, isNew: !rec, dirty: s.dirty.size > 0, savedAt, error,
    set(k, v) {
      s.f = { ...s.f, [k]: v };
      s.dirty.add(k);
      draw((n) => n + 1);
      if (!auto) return;
      // Чекає паузи у введенні, але не довше секунди від першої незбереженої зміни.
      clearTimeout(s.timer);
      s.since ||= Date.now();
      s.timer = setTimeout(() => void last.current(), Math.max(0, Math.min(400, s.since + 1000 - Date.now())));
    },
    finish: (more = {}) => write({ draft: false, ...more }),
    flush,
    drop() {
      clearTimeout(s.timer);
      s.off = true;
    },
  };
}

/** Кнопки форми внизу екрана. */
export function Bar({ form, go: name, onSave, onQuit, off, say }: { form: Form; go: string; onSave: () => void; onQuit: () => void; off?: string; say?: string }) {
  const text = form.error || off || say || (form.auto ? (form.isNew ? 'Незавершений запис збережеться як чернетка.' : 'Зміни в чернетці зберігаються самі.') : '');
  return (
    <div class="a-bar">
      <Btn off={!!off} onClick={onSave}>{name}</Btn>
      <Btn second onClick={onQuit}>{form.auto ? 'Закрити' : 'Скасувати'}</Btn>
      {text && <p role="status" class={form.error ? 'n-e' : ''}>{text}</p>}
    </div>
  );
}
export const signer = (): { by: string; name: string; at: number } => ({ by: me()?.id ?? '', name: me()?.f.name ?? '', at: Date.now() });
