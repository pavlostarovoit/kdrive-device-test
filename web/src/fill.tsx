/** Поля протоколу за шаблоном. Ті самі частини показує форма заповнення й перегляд у конструкторі. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { bind, drop, elapsed, listen, pause, runOf, start, stop } from './clock.ts';
import { find, get, live, type Rec } from './store.ts';
import { card, drawsOf, protoParts, usesOf, localTime, subjectOf, THING, titleOf, typeName } from './domain.ts';
import { attempts, inputs, inName, firstTry, tryKey, whoThing, filled, isNumber, isMoment, isRef, refKind, isSpan, span, showSpan, key, limits, list, num, outside, prefill, rows, rowScope, showNum, sid, type Entity, type Field, type Fields, type Photo, type Place, type Section, type Kind, KINDS, tieKey, tiesOf } from './model.ts';
import { Under } from './viz.tsx';
import { Btn, CardText, Chips, Link, Photos, Picker, Thumb, REC_ICON, Optional } from './ui.tsx';

export interface Vals {
  f: Fields;
  set: (k: string, v: any) => void;
  /** Протокол, у якому працюють таймери; немає в перегляді шаблону. */
  rec?: string;
}

/** Число з комою або крапкою. Недописане значення лишається на екрані й позначається. */
function NumberIn({ value, onInput, label }: { value: unknown; onInput: (v: number | string) => void; label: string }) {
  const [t, set] = useState(filled(value) ? showNum(value) : '');
  useEffect(() => {
    const x = num(t);
    if ((Number.isNaN(x) ? t : x ?? '') !== (value ?? '')) set(filled(value) ? showNum(value) : '');
  }, [value]);
  return (
    <input type="text" inputMode="decimal" autocomplete="off" aria-label={label} value={t} onInput={(e) => {
      const s = e.currentTarget.value;
      set(s);
      const x = num(s);
      onInput(x == null ? '' : Number.isNaN(x) ? s : x);
    }} />
  );
}

/** Записи, які вже є в протоколі або шаблоні, зокрема складники виробу: їх вибирають одним натисканням. */
const linked = (f: Fields, kind: Entity, skip: string[] = []): Rec[] => {
  // Креслення пропонуються й ті, що прив'язані до самого виробу.
  const about = kind === 'draw' ? subjectOf(f) : null;
  const inside = kind === 'item' ? protoParts(f).map((p) => p.id) : [];
  return [...new Set([...[...usesOf(f), ...inside].map((id) => get(kind, id)), ...(about ? drawsOf(about) : [])])].filter((r): r is Rec => !!r && !r.deleted && !skip.includes(r.id));
};
const Ready = ({ from, label, onPick }: { from: Rec[]; label: string; onPick: (r: Rec) => void }) => (from.length ? <div class="x-ready"><span class="x-l">Є в протоколі або шаблоні</span><Picker label={`${label}: уже є`} from={from} onPick={onPick} /></div> : null);

/** `kind` порожній — можна вибрати запис будь-якого виду. */
export function RecPick({ kind, value, onPick, label, f, skip = [], calm, more }: { /** Уже є вибрані: пропонується додати ще один. */ more?: boolean; /** Наявні записи показати лише після натискання. */ calm?: boolean; kind: Kind | ''; skip?: string[]; value: string; onPick: (id: string) => void; label: string; f: Fields }) {
  const [open, set] = useState(false);
  const r = value ? find(value) : null;
  const [any, setAny] = useState<Kind>('item');
  const cur = kind || any;
  const near = (kind ? [kind] : KINDS).flatMap((k) => linked(f, k, [value, ...skip]));
  const pick = (x: Rec) => {
    onPick(x.id);
    set(false);
  };
  return (
    <>
      <div class="x-pick">
        {r && <Thumb c={card(r)} />}
        {value && (r ? <CardText c={card(r)} /> : <span class="a-rt"><span>Запис ще не отримано</span></span>)}
        {(value || !near.length || open || calm) && <Link label={`${label}: ${open ? 'закрити список' : value ? 'змінити' : 'вибрати'}`} onClick={() => set(!open)}>{open ? 'Закрити' : value ? 'Змінити' : more ? '+ Ще запис' : 'Вибрати'}</Link>}
        {value && !open && <Link label={`${label}: прибрати`} onClick={() => onPick('')}>Прибрати</Link>}
      </div>
      {(open || (!value && !calm)) && <Ready from={near} label={label} onPick={pick} />}
      {!value && !open && !calm && near.length > 0 && <Link label={`${label}: вибрати`} onClick={() => set(true)}>Вибрати інше</Link>}
      {open && !kind && <Chips label={`${label}: вид запису`} value={any} opts={KINDS.map((k) => ({ v: k, name: THING[k].one, icon: REC_ICON[k] }))} onPick={(k) => setAny(k as Kind)} />}
      {open && <Picker key={cur} label={label} from={live(cur).filter((x) => x.id !== f.item && !near.includes(x) && !skip.includes(x.id))} onPick={pick} empty={near.length ? 'Інших записів немає.' : THING[cur].go} />}
    </>
  );
}

function SpanIn({ value, onInput, label }: { value: unknown; onInput: (v: number | string) => void; label: string }) {
  const [t, set] = useState(showSpan(value));
  const read = (x: string) => {
    const n = span(x);
    return n == null ? '' : Number.isNaN(n) ? x : n;
  };
  useEffect(() => {
    if (read(t) !== (value ?? '')) set(showSpan(value));
  }, [value]);
  return <input type="text" autocomplete="off" placeholder="хв:с" aria-label={label} value={t} onBlur={() => set(showSpan(read(t)))} onInput={(e) => { set(e.currentTarget.value); onInput(read(e.currentTarget.value)); }} />;
}

/** Таймер або секундомір. Результат завжди можна ввести чи виправити вручну. */
function Span({ k, f, name, value, v, onInput }: { k: string; f: Field; name: string; value: unknown; v: Vals; onInput: (v: number | string) => void }) {
  const [, draw] = useState(0);
  const [dur, setDur] = useState<number | string>(span(f.dur) ?? '');
  const rec = v.rec ?? '';
  const timer = f.ty === 7;
  const latest = useRef(onInput);
  latest.current = onInput;
  useEffect(() => setDur(span(f.dur) ?? ''), [f.dur]);
  useEffect(() => {
    const off = [listen(() => draw((n) => n + 1)), bind(rec, k, (sec) => latest.current(sec))];
    return () => {
      off.forEach((fn) => fn());
      const r = runOf('', k);
      if (!rec && r) drop(r);
    };
  }, [rec, k]);
  const r = runOf(rec, k);
  if (r && !r.rings) {
    const sec = elapsed(r);
    return (
      <div class="x-span">
        <strong role="timer" aria-label={name} data-off={r.from == null ? 'yes' : undefined}>{showSpan(r.dur == null ? Math.floor(sec) : Math.ceil(Math.max(0, r.dur - sec)))}</strong>
        <div class="a-cs"><Btn second onClick={() => stop(r)}>Зупинити й записати</Btn><Btn second onClick={() => pause(r)}>{r.from == null ? 'Продовжити' : 'Пауза'}</Btn><Link label={`${name}: скасувати відлік`} onClick={() => drop(r)}>Скасувати</Link></div>
      </div>
    );
  }
  const ready = !timer || (typeof dur === 'number' && dur > 0);
  return (
    <div class="x-span">
      {timer && <div class="x-spr"><span class="x-l">Відрахувати</span><SpanIn label={`${name}: скільки відрахувати`} value={dur} onInput={setDur} /></div>}
      <div class="x-spr">{timer && <span class="x-l">Минуло</span>}<SpanIn label={name} value={value} onInput={onInput} /></div>
      <div class="a-cs">{r?.rings ? <Btn second onClick={() => drop(r)}>Вимкнути сигнал</Btn> : <Btn second off={!ready} onClick={() => start(rec, k, name, timer ? dur as number : undefined)}>{timer ? 'Запустити таймер' : 'Запустити секундомір'}</Btn>}</div>
    </div>
  );
}

/** Вибраний запис і посилання, щоб його прибрати. */
export function Chosen({ id, label, onDrop }: { id: string; label: string; onDrop?: () => void }) {
  const r = find(id);
  return <div class="x-pick">{r && <Thumb c={card(r)} />}{r ? <CardText c={card(r)} /> : <span class="a-rt"><span>Запис ще не отримано</span></span>}{onDrop && <Link label={`${label}: прибрати ${r ? titleOf(r) : 'запис'}`} onClick={onDrop}>Прибрати</Link>}</div>;
}
/** Записи, до яких прив'язано поле. Без дозволу на вибір їх лише показано. */
function TieRow({ s, scope, v, name }: { s: Section; scope: string; v: Vals; name: string }) {
  const ids = tiesOf(v.f, scope, s);
  const t = s.tie!;
  const label = `${name}: прив'язка`;
  const put = (x: string[]) => v.set(tieKey(scope, s), x);
  if (!t.ask && !ids.length) return null;
  return (
    <div class="x-tie"><span class="x-l">{t.ask ? `Прив'язка до запису${t.k ? `: ${THING[t.k].one.toLowerCase()}` : ''}` : ids.length > 1 ? 'Прив\'язано до записів' : 'Прив\'язано до запису'}</span>
      {ids.map((id) => <Chosen key={id} id={id} label={label} onDrop={t.ask ? () => put(ids.filter((x) => x !== id)) : undefined} />)}
      {t.ask && <RecPick key={ids.length} calm more={ids.length > 0} label={label} kind={t.k} f={v.f} skip={ids} value="" onPick={(id) => put([...ids, id])} />}
    </div>
  );
}

/** Варіанти з шаблону; якщо жоден не підходить, відповідь пишуть самі. */
function Choice({ f, name, value, onPick }: { f: { o: string; any?: boolean }; name: string; value: string; onPick: (v: string) => void }) {
  const all = list(f.o);
  const [own, setOwn] = useState(false);
  const other = !!value && !all.includes(value);
  const open = other || (own && !value);
  return (
    <>
      <div class="a-cs" role="group" aria-label={name}>
        {all.map((o) => <button type="button" class="a-ch" key={o} aria-pressed={o === value} onClick={() => { setOwn(false); onPick(o === value ? '' : o); }}>{o}</button>)}
        {(f.any || other) && <button type="button" class="a-ch" aria-pressed={open} onClick={() => { setOwn(!open); onPick(''); }}>Інше</button>}
      </div>
      {open && <input type="text" autocomplete="off" aria-label={`${name}: своя відповідь`} placeholder="Своя відповідь" value={value} onInput={(e) => { setOwn(true); onPick(e.currentTarget.value); }} />}
    </>
  );
}

const now = (f: Field): string => {
  const t = localTime();
  return f.ty === 10 ? t.slice(0, 10) : f.ty === 11 ? t.slice(11) : t;
};
/** Дата й час — окремі поля вводу, навіть коли це одне значення. */
function Moment({ f, name, value, onInput }: { f: Field; name: string; value: string; onInput: (v: string) => void }) {
  const [d = '', t = ''] = f.ty === 11 ? ['', value] : value.split('T');
  const both = f.ty === 4;
  const put = (a: string, b: string) => onInput(both ? (a || b ? `${a}T${b}` : '') : a || b);
  return (
    <div class="x-time">
      {f.ty !== 11 && <input type="date" aria-label={both ? `${name}: дата` : name} value={d} onInput={(e) => put(e.currentTarget.value, both ? t : '')} />}
      {f.ty !== 10 && <input type="time" aria-label={both ? `${name}: час` : name} value={t.slice(0, 5)} onInput={(e) => put(both ? d : '', e.currentTarget.value)} />}
      <Link label={`${name}: зараз`} onClick={() => onInput(now(f))}>{f.ty === 10 ? 'Сьогодні' : 'Зараз'}</Link>
    </div>
  );
}

/** `day` — дата без часу. */
export function One({ s, f, scope, v, bare, day, say }: { s: Section; f: Field; scope: string; v: Vals; bare?: boolean; day?: boolean; /** Видимий підпис замість назви; порожній — без підпису. */ say?: string }) {
  const k = key(scope, s, f.id);
  const x = v.f[k];
  const put = (y: any) => {
    v.set(k, y);
    if (v.f[`pre.${f.id}`] === true) v.set(`pre.${f.id}`, false);
    if (isRef(f) && y) v.set(`link.${y}`, refKind(f));
  };
  // Теперішній час записується один раз: якщо людина стерла його, поле лишається порожнім.
  const auto = `now.${k}`;
  useEffect(() => {
    if (prefill(s, f) !== 3 || filled(x) || v.f[auto]) return;
    v.set(k, now(f));
    v.set(auto, true);
  }, [k]);
  const isNum = isNumber(s, f);
  const label = [f.n, isNum && f.u].filter(Boolean).join(', ');
  const name = f.n && !f.no ? label : [s.t, f.no, label].filter(Boolean).join(', ');
  const bad = isNum && filled(x) && Number.isNaN(num(x));
  const off = outside(s, f, v.f, scope);
  const lim = limits(s, f, v.f, scope);
  const input = f.k === 'n' ? <textarea rows={3} aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} />
    : isNum ? <NumberIn label={name} value={x} onInput={put} />
    : f.ty === 1 ? <input type="text" autocomplete="off" aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} />
      : f.ty === 2 ? <Choice f={f} name={name} value={String(x ?? '')} onPick={put} />
        : f.ty === 3 ? <Chips clear label={name} value={x ?? ''} opts={['Так', 'Ні'].map((o) => ({ v: o, name: o }))} onPick={put} />
          : f.ty === 4 && day ? <input type="date" aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} />
          : isMoment(f) ? <Moment f={f} name={name} value={String(x ?? '')} onInput={put} />
            : isSpan(f) ? <Span k={k} f={f} name={name} value={x} v={v} onInput={put} />
            : <RecPick label={name} kind={refKind(f)!} f={v.f} value={x ?? ''} onPick={put} />;
  return (
    <div class="n-f" data-own={day ? 'yes' : undefined} data-wide={!bare && isRef(f) ? 'yes' : undefined}>
      {say != null ? say && <span class="x-l">{say}</span> : (label || (f.no && !f.req)) && <span class="x-l">{label}{!f.req && (f.n || f.no) && <Optional />}</span>}
      {input}
      {bad ? <small class="n-e">Введіть число</small> : lim && !(s.k === 'g' && s.sty === 1) && <small class={off ? 'n-e' : ''}>{off ? 'Поза допуском: ' : s.k === 'g' ? 'Ціль ' : 'Допустимо '}{lim}</small>}
      {!bare && !bad && <Under f={v.f} self={v.rec ?? ''} s={s} x={f} scope={scope} />}
      {isSpan(f) && Number.isNaN(span(x)) && <small class="n-e">Введіть час, наприклад 5:00 або 1:05:00</small>}
      {v.f[`pre.${f.id}`] === true && <small>{prefill(s, f) === 2 ? 'З попереднього протоколу, перевірте' : 'З шаблону, перевірте'}</small>}
    </div>
  );
}

/** Поле: один ввід або кілька під спільною назвою. */
export function Inputs(p: { s: Section; f: Field; scope: string; v: Vals; bare?: boolean; day?: boolean }) {
  const { s, f } = p;
  const all = inputs(f);
  if (all.length < 2) return <One {...p} f={all[0]} />;
  const label = [f.n, isNumber(s, f) && f.u].filter(Boolean).join(', ');
  const named = f.ins!.some((x) => x.n.trim());
  return (
    <div class="n-f x-ins" role="group" aria-label={label || [s.t, f.no].filter(Boolean).join(', ')} data-wide={!p.bare && isRef(f) ? 'yes' : undefined}>
      {(label || (f.no && !f.req)) && <span class="x-l">{label}{!f.req && (f.n || f.no) && <Optional />}</span>}
      <div data-n={f.k || isRef(f) || f.ty === 2 || f.ty === 4 ? 'wide' : f.ty === 0 ? 'num' : undefined}>{all.map((x, i) => <One key={x.id} {...p} f={x} say={named ? inName(f.ins![i], i) : ''} />)}</div>
    </div>
  );
}

const Goal = ({ s, f, scope, v }: { s: Section; f: Field; scope: string; v: Vals }) => (
  <div class="x-goal">
    {(['_t', '_d'] as const).map((t) => (
      <div class="n-f" key={t}><span class="x-l">{f.n}, {t === '_t' ? 'ціль' : 'допуск ±'}{f.u && `, ${f.u}`}</span><NumberIn label={`${f.n}, ${t === '_t' ? 'ціль' : 'допуск'}`} value={v.f[key(scope, s, f.id + t)]} onInput={(x) => v.set(key(scope, s, f.id + t), x)} /></div>
    ))}
    <One s={s} f={{ ...f, n: `${f.n}, факт` }} scope={scope} v={v} />
  </div>
);

/** Таймер із повторними спробами: кожна має власний час і пояснення. */
function Tries({ s, f, scope, v }: { s: Section; f: Field; scope: string; v: Vals }) {
  const again = attempts(v.f, scope, f);
  const add = () => {
    // Відлік, що ще триває, зупиняється, і його час лишається за попередньою спробою.
    const r = runOf(v.rec ?? '', key(scope, s, (again.at(-1)?.time ?? f).id));
    if (r) (r.rings ? drop : stop)(r);
    v.set(tryKey(scope, f, sid()), Date.now());
  };
  const cut = (a: (typeof again)[number]) => {
    const k = key(scope, s, a.time.id);
    const r = runOf(v.rec ?? '', k);
    if (r) drop(r);
    for (const x of [k, `${k}_n`]) if (v.f[x] != null) v.set(x, null);
    v.set(tryKey(scope, f, a.id), null);
  };
  return (
    <div class="x-tries">
      <One s={s} f={firstTry(v.f, scope, f)} scope={scope} v={v} />
      {again.map((a) => (
        <div class="x-try" key={a.id}>
          {a.why && <div><One s={s} f={a.why} scope={scope} v={v} />{f.again!.hint && <small>{f.again!.hint}</small>}</div>}
          <One s={s} f={a.time} scope={scope} v={v} />
          <Link label={`${a.time.n}: прибрати`} onClick={() => cut(a)}>Прибрати спробу</Link>
        </div>
      ))}
      <Btn second onClick={add}>+ Нова спроба</Btn>
    </div>
  );
}

/** Поле без назви підписано назвою секції, тож і «необов'язково» стоїть біля неї. */
const SecOptional = ({ own }: { own: Place[] }) => {
  const { section: s, sub, no, part } = own[0] ?? {};
  if (!s || sub || no || own.filter((p) => p.part === part).length > 1 || s.k === 'r') return null;
  const [f] = s.f;
  return (s.k === 'f' ? s.f.length === 1 && !f.n && !f.no && !f.req : s.k !== 'g' && !s.req) ? <Optional /> : null;
};

/** Секція про вибрані записи: вони стоять разом біля спільних полів або, якщо так задано, кожен біля своїх. */
function RefPick({ p, own, v }: { p: Place; own: Place[]; v: Vals }) {
  const [open, set] = useState(false);
  const { section: s, scope, pick = [] } = p;
  const kind = whoThing(s.who)!;
  const k = (id: string) => `ref.${scope}.${s.id}.${id}`;
  const near = linked(v.f, kind, pick);
  const add = (r: Rec) => {
    v.set(k(r.id), Date.now());
    set(false);
  };
  const drop = (id: string) => (s.lock ? undefined : () => v.set(k(id), null));
  const parts = (a: Place[]) => <div class="x-tf">{a.map((x, i) => <Part key={`${x.section.id}${i}`} p={x} v={v} />)}</div>;
  const choose = (
    <>
      {!pick.length && !open && <p>Виберіть, {THING[kind].which} стосується розділ. Можна кілька.</p>}
      {(open || !pick.length) && <Ready from={near} label={s.t} onPick={add} />}
      {open && <Picker label={s.t} from={live(kind).filter((r) => !pick.includes(r.id) && !near.includes(r))} onPick={add} empty={near.length ? 'Інших записів немає.' : THING[kind].none} />}
      {!s.lock && <Link label={`${s.t}: ${open ? 'закрити список' : 'вибрати'}`} onClick={() => set(!open)}>{open ? 'Закрити' : `+ ${THING[kind].one}`}</Link>}
    </>
  );
  return (
    <section class="a-sec">
      <div class="a-sh"><h2>{s.t}<SecOptional own={own} /></h2><span class="a-c">{typeName(s.who)}</span></div>
      <div class="a-box a-pad">
        {own[0]?.with ? <div class="x-tied"><div class="x-recs">{pick.map((id) => <Chosen key={id} id={id} label={s.t} onDrop={drop(id)} />)}{choose}</div>{parts(own)}</div>
          : <>{pick.map((id) => <div class="x-tied" key={id}><Chosen id={id} label={s.t} onDrop={drop(id)} />{parts(own.filter((x) => x.part === id))}</div>)}{choose}</>}
      </div>
    </section>
  );
}

/** Одна частина секції: прості поля, таблиця, фото, рішення чи текст. */
function Part({ p, v }: { p: Place; v: Vals }) {
  const { section: s, scope, sub, no } = p;
  if (!s.tie) return <Input p={p} v={v} />;
  return <div class="x-tied"><div class="x-tf"><Input p={p} v={v} /></div><TieRow s={s} scope={scope} v={v} name={sub || s.f[0]?.n || [s.t, no || s.f[0]?.no].filter(Boolean).join(', ')} /></div>;
}
function Input({ p, v }: { p: Place; v: Vals }) {
  const { section: s, scope, sub, no } = p;
  const k = (x: string) => key(scope, s, x);
  const name = sub || [s.t, no].filter(Boolean).join(', ');
  const label = (sub || (no && !s.req)) && <span class="x-l x-sub">{sub}{!s.req && <Optional />}</span>;
  if (s.k === 't') {
    return (
      <div class="x-part">
        {label}
        {rows(v.f, scope, s).map((r, i) => (
          <div class="x-rowf" key={r}>
            <div class="a-sh"><span class="x-l">Рядок {i + 1}</span>{!(s.sty === 1 && i < 3) && <Link label={`${name}: прибрати рядок ${i + 1}`} onClick={() => v.set(`row.${scope}.${s.id}.${r}`, null)}>Прибрати</Link>}</div>
            <div class="x-fs" data-n="1">{s.f.map((f) => <One key={f.id} s={s} f={f} scope={rowScope(scope, r)} v={v} bare />)}</div>
          </div>
        ))}
        <Link onClick={() => v.set(`row.${scope}.${s.id}.${sid()}`, Date.now())}>+ Рядок</Link>
      </div>
    );
  }
  if (s.k === 'r') return <div class="x-part x-ref">{sub && <span class="x-l x-sub">{sub}</span>}<p class="x-pre">{s.o}</p></div>;
  if (s.k === 'p') return <div class="x-part">{label}<Photos value={(v.f[k('ph')] as Photo[]) ?? []} onChange={(x) => v.set(k('ph'), x)} /></div>;
  if (s.k === 'd') return <div class="x-part">{label}<Choice f={s} name={name} value={String(v.f[k('d')] ?? '')} onPick={(x) => v.set(k('d'), x)} /></div>;
  if (s.k === 'n') return <div class="x-part n-f">{label}<textarea rows={3} aria-label={name} value={v.f[k('n')] ?? ''} onInput={(e) => v.set(k('n'), e.currentTarget.value)} /></div>;
  return <div class="x-fs" data-n="1">{s.f.map((f) => (s.k === 'g' && s.sty === 1 ? <Goal key={f.id} s={s} f={f} scope={scope} v={v} /> : f.again ? <Tries key={f.id} s={s} f={f} scope={scope} v={v} /> : <Inputs key={f.id} s={s} f={f} scope={scope} v={v} />))}</div>;
}

/** Секція з усіма її частинами. */
export function SectionFill({ ps, v }: { ps: Place[]; v: Vals }) {
  const { section: s, part, gap, pick, title } = ps[0];
  if (pick) return <RefPick p={ps[0]} own={ps.slice(1)} v={v} />;
  const who = part ? find(part) : null;
  return (
    <section class="a-sec">
      <div class="a-sh"><h2>{title}{!gap && <SecOptional own={ps} />}</h2>{(part || gap) && <span class="a-c">{typeName(s.who)}{who ? ` ${titleOf(who)}` : ''}</span>}</div>
      <div class="a-box a-pad">{gap ? <p>У цей виріб не входить жоден виріб типу «{typeName(s.who)}». Секцію пропущено.</p> : ps.map((p, i) => <Part key={`${p.section.id}${i}`} p={p} v={v} />)}</div>
    </section>
  );
}

/** Кроки з назвами: номер окремо лише допомагає рахувати. */
export const Steps = ({ names, at, done, part, over, zero, onPick }: { names: string[]; at: number; /** Лічба від нуля. */ zero?: boolean; done?: boolean[]; /** Частка заповненого в кожному кроці. */ part?: number[]; /** Крок, на який зараз перетягують секцію. */ over?: number; onPick: (i: number) => void }) => (
  <nav class="x-steps" aria-label="Кроки">
    {names.map((n, i) => (
      <button type="button" key={i} aria-current={i === at ? 'step' : undefined} data-done={done?.[i] ? 'yes' : undefined} data-over={over === i ? 'yes' : undefined} onClick={() => onPick(i)}>
        <span>{zero ? i : i + 1}.</span> {n || 'Без назви'}{done?.[i] && <b aria-label="заповнено"> ✓</b>}{part && <span class="z-b" aria-hidden="true"><i data-full={done?.[i] ? 'yes' : undefined} style={{ width: `${Math.round((part[i] ?? 0) * 100)}%` }} /></span>}
      </button>
    ))}
  </nav>
);
