/** Шаблони протоколів: сторінка шаблону й конструктор із переглядом праворуч. */
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { find, get, live, save as put0, useStore, type Rec } from './store.ts';
import { card, links, SUBJECT, subjectKind, THING, titleOf, typeName, typeOpts as allTypes, workName, works } from './domain.ts';
import {
  blank, cardFields, STD_FIELDS, TYPE_GROUPS, isMoment, grouped, mixed, checkFields, checkTemplate, OWN, OWN_TYPES, isPicked, tieIds, AGAIN, isSpan, canSplit, inName, type In, type Again, isKind, THINGS, KINDS, type Kind, WHO, whoThing, field, FIELD_TYPES, isNumber, KIND, list, places, prefill, prefills, PREFILL, section, sid, step as newStep,
  type Body, type Field, type Fields, type Problem, type FieldKind, type Section,
} from './model.ts';
import { Ask, Kv, type Form, back, Bar, Btn, Chip, Chips, Head, Icon, ICONS, REC_ICON, Link, LinkBox, Menu, newPath, pathOf, Sec, Text, Optional, useForm, go } from './ui.tsx';
import { useDrag, type Drag } from './drag.ts';
import { ownStart, ThingFields, History, Missing, NewWork, useActions } from './records.tsx';
import { Chosen, RecPick, SectionFill, Steps } from './fill.tsx';
import { Sheet } from './sheet.tsx';
import { ACT, TYPE_ICON } from './icons.ts';

const STY: Partial<Record<FieldKind, [string, string[]]>> = {
  t: ['Рядки', ['Додають під час роботи', 'Три готові рядки']], g: ['Цільове значення', ['Задано в шаблоні', 'Вводять у протоколі']], p: ['Фото в ряд на аркуші', ['1', '2', '4']],
};
const LOOKS = [
  ['Покроково', 'Один крок на екран. Для довгих робіт', 'M8 10H20M30 10H42M52 10H64M8 22H72M8 32H72M8 42H44'],
  ['Однією сторінкою', 'Усе підряд. Для коротких протоколів', 'M8 8H40M8 17H72M8 26H72M8 35H40M8 44H72M8 52H72'],
  ['Журнал замірів', 'Перший крок один раз, решта повторюється', 'M8 8H72V48H8ZM8 20H72M8 34H72M30 8V48M52 8V48'],
];

/** Протокол для перегляду: складники-заглушки замість справжніх виробів. */
function Preview({ f, at, onStep }: { f: Fields; at: number; onStep: (i: number) => void }) {
  const [v, set] = useState<Fields>({});
  const b = mixed(f.body as Body);
  const all: Fields = { ...Object.fromEntries(links(f).map((id) => [`link.${id}`, f[`link.${id}`]])), ...v, body: b };
  for (const st of b.steps) for (const s of st.s) for (const x of s.f) {
    const k = `v.0.${s.id}.${x.id}`;
    if (!x.k && !(k in all) && prefill(s, x) === 1) all[k] = x.v;
  }
  const log = b.look === 2 && b.steps.length > 1;
  if (log && !Object.keys(all).some((k) => k.startsWith('rep.') && all[k])) all['rep.a'] = 1;
  const parts = [...new Set(b.steps.flatMap((s) => s.s.filter((x) => !isPicked(x)).map((x) => x.who)).filter(Boolean))].map((type) => ({ id: '', type }));
  const page = b.look === 1 ? 0 : log ? Math.min(at, 1) : at;
  const here = places(b, all, f.type || ' ', parts).filter((p) => b.look === 1 || (log ? Math.min(p.index, 1) : p.index) === page);
  return (
    <>
      {b.look !== 1 && b.steps.length > 1 && <Steps names={log ? [b.steps[0].t, 'Заміри'] : b.steps.map((s) => s.t)} at={page} onPick={onStep} />}
      {grouped(here).map((ps) => <SectionFill key={ps[0].gid} ps={ps.map((p) => ({ ...p, part: p.part || undefined }))} v={{ f: all, set: (k, x) => set((o) => ({ ...o, [k]: x })) }} />)}
      {log && page === 1 && <span class="x-l">Кнопка «+ Новий замір» додає такі самі розділи ще раз.</span>}
    </>
  );
}

const move = <T,>(a: T[], i: number, n: number) => {
  const [x] = a.splice(i, 1);
  a.splice(i + n, 0, x);
};
const GLYPH: Record<string, string> = { '↑': ACT.up, '↓': ACT.down, '←': ACT.left, '→': ACT.right, '✕': ACT.del, '⧉': ACT.copy };
/** Іконка кожного типу поля: та сама в переліку типів і в списку полів. */
const ICON: Record<string, string> = { ...TYPE_ICON, 5: REC_ICON.lot, 6: REC_ICON.tool, 9: REC_ICON.item, 12: REC_ICON.draw };
const Ib = ({ name, children, off, onClick }: { name: string; children: string; off?: boolean; onClick: () => void }) => <button type="button" class="b-i" aria-label={name} title={name} disabled={off} onClick={onClick}><Icon d={GLYPH[children]} size={18} /></button>;
const DOWN = 'M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z';
const opts = (a: string[]) => a.map((name, i) => ({ v: String(i), name }));

/** Налаштування, яке змінюють рідко: видно назву й поточне значення, решта після натискання.
 *  Згортається саме, щойно переходять до чогось іншого. */
function Fold({ icon, name, value, children }: { icon: string; name: string; value: string; children: ComponentChildren }) {
  const [open, set] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Подія click, а не focus: інакше сторінка зсунулася б ще до того, як відпустили кнопку миші.
    // Вибраний рядок списку вже міг зникнути, тому місце натискання береться зі шляху події.
    const click = (e: Event) => { if (!e.composedPath().includes(box.current!)) set(false); };
    const tab = (e: KeyboardEvent) => { if (e.key === 'Tab' && !box.current?.contains(document.activeElement)) set(false); };
    document.addEventListener('click', click);
    document.addEventListener('keyup', tab);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keyup', tab);
    };
  }, [open]);
  return (
    <div class="b-fold" ref={box}>
      <button type="button" aria-expanded={open} aria-label={`${name}: ${value}`} onClick={() => set(!open)}><Icon d={icon} size={18} /><span>{name}</span><span>{value}</span><Icon d={DOWN} /></button>
      {open && <div class="n-f">{children}</div>}
    </div>
  );
}

/** Вводи поля: підписи необов'язкові, менше двох не буває. */
function Ins({ x, edit }: { x: Field; edit: (fn: (y: Field) => void) => void }) {
  const all = x.ins!;
  return (
    <div class="b-sb n-f"><span>Підписи вводів<Optional /></span>
      {all.map((y, i) => (
        <div class="b-op" key={y.id}><input type="text" autocomplete="off" aria-label={`Підпис: ввід ${i + 1}`} placeholder={`Ввід ${i + 1}`} value={y.n} onInput={(e) => { const n = e.currentTarget.value; edit((z) => { z.ins![i].n = n; }); }} />
          {all.length > 2 && <Ib name={`Видалити ввід ${i + 1}`} onClick={() => edit((z) => { z.ins!.splice(i, 1); })}>✕</Ib>}</div>
      ))}
      <Link onClick={() => edit((z) => { z.ins!.push({ id: sid(), n: '', v: '' }); })}>+ Ввід</Link>
    </div>
  );
}

/** Варіанти відповіді: кожен окремим рядком, тому кома в тексті дозволена. */
function Options({ value, onInput }: { value: string; onInput: (v: string) => void }) {
  const [a, set] = useState(() => (list(value).length ? list(value) : ['', '']));
  const clean = (x: string[]) => x.map((y) => y.trim()).filter(Boolean);
  useEffect(() => {
    if (clean(a).join('\n') !== list(value).join('\n')) set(list(value));
  }, [value]);
  const put = (x: string[]) => {
    set(x);
    onInput(clean(x).length ? `${clean(x).join('\n')}\n` : '');
  };
  return (
    <div class="n-f"><span>Варіанти</span>
      {a.map((x, i) => (
        <div class="b-op" key={i}><input type="text" autocomplete="off" aria-label={`Варіант ${i + 1}`} placeholder={`Варіант ${i + 1}`} value={x} onInput={(e) => put(a.map((y, j) => (j === i ? e.currentTarget.value : y)))} />
          <Ib name={`Видалити варіант ${i + 1}`} onClick={() => put(a.filter((_, j) => j !== i))}>✕</Ib></div>
      ))}
      <Link onClick={() => set([...a, ''])}>+ Варіант</Link>
    </div>
  );
}

const NO = { e: 'item', f: { name: 'ще не отримано' } } as unknown as Rec;

/** Записи, які поле або секція матиме в кожному новому протоколі. */
const Ahead = ({ ids, kind, label, f, put }: { ids: string[]; kind: Kind | ''; label: string; f: Fields; put: (ids: string[]) => void }) => (
  <>
    <span class="b-sub">Записи наперед<Optional /></span>
    {ids.map((id) => <Chosen key={id} id={id} label={label} onDrop={() => put(ids.filter((x) => x !== id))} />)}
    <RecPick key={`${kind}${ids.length}`} more={ids.length > 0} label={label} kind={kind} f={f} skip={ids} value="" onPick={(id) => put([...ids, id])} />
  </>
);
const Presets = ({ s, f, edit }: { s: Section; f: Fields; edit: (fn: (y: Section) => void) => void }) => (
  <div class="n-f">
    <Ahead ids={s.pre ?? []} kind={whoThing(s.who)!} label={`${s.t}: запис наперед`} f={{ ...f, body: undefined }} put={(ids) => edit((y) => { y.pre = ids; })} />
    <label class="b-ck"><input type="checkbox" checked={!s.lock} onChange={() => edit((y) => { y.lock = !y.lock; })} /><span>Дозволити вибирати й змінювати записи в протоколі</span></label>
    <label class="b-ck"><input type="checkbox" checked={!!s.each} onChange={() => edit((y) => { y.each = !y.each; })} /><span>Окремі поля для кожного запису</span></label>
  </div>
);

const COLUMN: Section = { id: 'column', k: 't', t: '', sty: 0, o: '', who: '', f: [] };

/** Поле в списку: рядок із назвою, після натискання — налаштування. У секції протоколу поле може бути й таблицею, фото чи рішенням. */
function FieldEditor({ s, x, first, last, open, onOpen, edit, onMove, onCopy, onDel, types = FIELD_TYPES, links_ = {}, grip, lift }: {
  s: Section; x: Field; first: boolean; last: boolean; open: boolean; onOpen: () => void; types?: string[]; /** Поля шаблону: з його прив'язок вибирають насамперед. */ links_?: Fields;
  /** Ручка для перетягування і вибір місця без перетягування. */ grip?: ComponentChildren; /** Позначки перетягування. */ lift?: Record<string, string | undefined>;
  edit: (fn: (y: Field) => void) => void; onMove: (n: number) => void; onCopy: () => void; onDel: () => void;
}) {
  const [col, setCol] = useState('');
  // Для нового поля спершу вибирають тип; далі перелік типів сховано.
  const [kinds, setKinds] = useState(open && /^(Поле|Стовпець) \d+$/.test(x.n));
  useEffect(() => { if (!open) setKinds(false); }, [open]);
  const word = s === COLUMN ? 'стовпець' : 'поле';
  const put = (k: keyof Field) => (v: string) => edit((y) => { (y as any)[k] = v; });
  const isNum = isNumber(s, x);
  const goal = x.k === 'g';
  const pre = prefill(s, x);
  const start = x.ins ? x.ins.map((y) => y.v).filter(Boolean).join('; ') : x.v;
  // Запис не має попереднього протоколу, з якого можна взяти значення.
  const can = prefills(s, x).filter((i) => s.id !== OWN.id || i < 2);
  const groups = TYPE_GROUPS.map(([label, ids]) => [label, ids.filter((v) => (v in KIND ? s.k === 'm' || (s.id === OWN.id && v === 'n') : +v < types.length)).map((v) => ({ v, name: v in KIND ? KIND[v as FieldKind] : types[+v], icon: ICON[v] }))] as const).filter(([, a]) => a.length);
  // «Вибір» один; чи визначає він стан виробу, вирішує окрема позначка.
  const type = x.k === 'd' ? '2' : x.k ?? String(x.ty);
  const choice = type === '2';
  const sty = x.k && STY[x.k];
  const cols = x.f ?? [];
  const unit = isNum && x.u ? `, ${x.u}` : '';
  const typeName_ = `${x.k ? KIND[x.k] : types[x.ty]}${unit}`;
  const tied = x.tie ? (tieIds(x.tie).length ? tieIds(x.tie).map((id) => titleOf(find(id) ?? NO)).join(', ') : x.tie.k ? THING[x.tie.k].one.toLowerCase() : 'будь-який запис') : '';
  const sum = [x.k === 't' && cols.map((c) => c.n).join(', '), choice && [...list(x.o), ...(x.any ? ['інше'] : [])].join(', '), x.k === 'd' && 'визначає стан', x.again && 'повторні спроби', x.ins && `вводів: ${x.ins.length}${x.ins.some((y) => y.n.trim()) ? ` (${x.ins.map(inName).join(', ')})` : ''}`, !x.req && x.k !== 'r' && 'необов\'язкове', ['', start && x.k !== 'r' ? `заповнено: ${start}` : 'заповнено з шаблону', 'з попереднього', 'теперішній час'][pre], tied && `прив'язка: ${tied}`].filter(Boolean).join(', ');
  const pick = (v: string) => {
    setKinds(false);
    if (v !== type) retype(v);
  };
  const again = (a: Partial<Again>) => edit((y) => { y.again = { ...y.again!, ...a }; });
  const retype = (v: string) => edit((z) => {
    z.v = '';
    if (v !== '7' && v !== '8') delete z.again;
    if (v in KIND) {
      z.k = v as FieldKind;
      z.sty = v === 'p' ? 1 : 0;
      z.req = v !== 'p' && v !== 'n';
      if (v === 'r' && /^Поле \d+$/.test(z.n)) z.n = '';
      if (v === 't' && !z.f?.length) z.f = [field('Стовпець 1')];
    } else {
      delete z.k;
      z.ty = +v;
      if (v === '2') z.any ??= true;
    }
    z.ins?.forEach((y) => { y.v = ''; });
    if (!canSplit(z)) delete z.ins;
    z.p = isMoment(z) && prefills(s, z).includes(3) ? 3 : prefill(s, z);
  });
  return (
    <div {...lift}>
      {grip}
      <button type="button" class="b-fr" aria-expanded={open} onClick={onOpen}><Icon d={ICON[type]} size={18} /><span>{x.n.trim() || (x.k === 'r' ? x.v.trim().slice(0, 60) || 'Довідковий текст' : 'Без назви')}</span><span>{typeName_}</span>{!open && sum && <small>{sum}</small>}<Icon d={DOWN} /></button>
      {open && (
        <div class="b-fe">
          <Text name={s === COLUMN ? 'Назва стовпця' : x.k === 'r' ? 'Заголовок' : 'Назва поля'} opt={x.k === 'r'} value={x.n} onInput={put('n')} note={!x.n.trim() && x.k !== 'r' && (s === COLUMN || s === OWN || x.k === 'g' ? `Без назви буде показано «${s === COLUMN ? 'Стовпець' : 'Поле'}» з номером.` : s.f.length > 1 && 'Поле буде без підпису. У порівнянні й нагадуваннях воно матиме номер у секції.')} />
          <div class="n-f"><span>Тип поля</span>{!kinds && <div class="b-now"><strong><Icon d={ICON[type]} size={18} />{x.k ? KIND[x.k] : types[x.ty]}</strong><Link onClick={() => setKinds(true)}>Змінити тип</Link></div>}{kinds && <div class="b-ty">{groups.map(([label, a]) => <div key={label}><span>{label}</span><Chips label={`Тип поля: ${label}`} value={type} opts={a} onPick={pick} /></div>)}</div>}</div>
          {sty && <div class="n-f"><span>{sty[0]}</span><Chips label={sty[0]} value={String(x.sty ?? 0)} opts={opts(sty[1])} onPick={(v) => edit((y) => { y.sty = +v; })} /></div>}
          {isNum && <div class="b-fs"><Text name="Одиниця" value={x.u} onInput={put('u')} />{!(goal && x.sty === 1) && <><Text name={goal ? 'Ціль' : 'Не менше'} mode="decimal" value={x.lo} onInput={put('lo')} /><Text name={goal ? 'Допуск ±' : 'Не більше'} mode="decimal" value={x.hi} onInput={put('hi')} /></>}</div>}
          {choice && <Options key="c" value={x.o} onInput={put('o')} />}
          {choice && <label class="b-ck"><input type="checkbox" checked={!!x.any} onChange={() => edit((y) => { y.any = !y.any; })} /><span>Показувати «Інше» для своєї відповіді</span></label>}
          {choice && s.k === 'm' && <label class="b-ck"><input type="checkbox" checked={x.k === 'd'} onChange={() => edit((y) => { if (y.k) { delete y.k; y.ty = 2; } else { y.k = 'd'; y.p = 0; y.v = ''; if (!list(y.o).length) y.o = 'Придатний\nБрак\n'; } })} /><span>Відповідь визначає стан виробу</span></label>}
          {x.k === 'r' && <Text area name="Текст, який побачать у протоколі" value={x.v} onInput={put('v')} />}
          {s !== COLUMN && canSplit(x) && <label class="b-ck"><input type="checkbox" checked={!!x.ins} onChange={() => edit((y) => { if (y.ins) { y.v = y.ins[0].v; delete y.ins; } else { y.ins = [{ id: '', n: '', v: y.v }, { id: sid(), n: '', v: '' }]; } })} /><span>Кілька вводів в одному полі</span></label>}
          {s !== COLUMN && x.ins && <Ins x={x} edit={edit} />}
          {!x.k && x.ty === 7 && <Text name="Тривалість, хв:с (можна змінити в протоколі)" value={x.dur ?? ''} onInput={put('dur')} />}
          {s !== COLUMN && isSpan(x) && <label class="b-ck"><input type="checkbox" checked={!!x.again} onChange={() => edit((y) => { if (y.again) delete y.again; else y.again = { ...AGAIN }; })} /><span>Дозволити повторні спроби в протоколі</span></label>}
          {s !== COLUMN && isSpan(x) && x.again && (
            <div class="b-sb">
              <label class="b-ck"><input type="checkbox" checked={!x.again.off} onChange={() => again({ off: !x.again!.off })} /><span>Текстова область перед новою спробою</span></label>
              {!x.again.off && <><Text name="Назва текстової області" value={x.again.n} onInput={(n) => again({ n })} /><Text name="Підказка" opt value={x.again.hint} onInput={(hint) => again({ hint })} />
                <label class="b-ck"><input type="checkbox" checked={x.again.req} onChange={() => again({ req: !x.again!.req })} /><span>Пояснення обов'язкове</span></label></>}
            </div>
          )}
          {x.k === 't' && (
            <div class="n-f"><span>Стовпці</span>
              <div class="b-fl">{cols.map((c, n) => (
                <FieldEditor key={c.id} s={COLUMN} x={c} first={!n} last={n === cols.length - 1} open={col === c.id} onOpen={() => setCol(col === c.id ? '' : c.id)}
                  edit={(fn) => edit((y) => fn(y.f![n]))} onMove={(d) => edit((y) => move(y.f!, n, d))} onDel={() => edit((y) => y.f!.splice(n, 1))}
                  onCopy={() => { const z = { ...c, id: sid(), n: `${c.n}, копія` }; edit((y) => y.f!.splice(n + 1, 0, z)); setCol(z.id); }} />
              ))}</div>
              <Link onClick={() => { const c = field(`Стовпець ${cols.length + 1}`); edit((y) => { y.f = [...(y.f ?? []), c]; }); setCol(c.id); }}>+ Стовпець</Link>
            </div>
          )}
          {x.k !== 'r' && <label class="b-ck"><input type="checkbox" checked={x.req} onChange={() => edit((y) => { y.req = !x.req; })} /><span>Обов'язкове</span></label>}
          {can.length > 1 && (
            <Fold icon={ACT.edit} name="Початкове значення" value={pre === 1 && start ? start : PREFILL[pre]}>
              <Chips label="Початкове значення" value={String(pre)} opts={can.map((i) => ({ v: String(i), name: PREFILL[i] }))} onPick={(v) => edit((y) => { y.p = +v; })} />
              {pre === 3 && <small>Запишеться, щойно відкриють крок із цим полем. Значення можна змінити.</small>}
              {pre === 1 && (x.ins ?? [{ id: '', n: '', v: x.v }]).map((y: In, i) => {
                const name = x.ins ? inName(y, i) : 'Значення';
                const to = (v: string) => edit((z) => { if (z.ins) z.ins[i].v = v; else z.v = v; });
                return (
                  <Fragment key={y.id}>{x.ins && <span class="b-sub">{name}</span>}
                    {x.ty < 2 ? <input type="text" autocomplete="off" aria-label={x.ins ? `Значення: ${name}` : name} placeholder="Значення" value={y.v} onInput={(e) => to(e.currentTarget.value)} />
                      : <Chips label={x.ins ? `Значення: ${name}` : name} value={y.v} opts={(x.ty === 3 ? ['Так', 'Ні'] : list(x.o)).map((o) => ({ v: o, name: o }))} onPick={to} />}</Fragment>
                );
              })}
            </Fold>
          )}
          {s.k === 'm' && (
            <Fold icon={ACT.link} name="Прив'язка до запису" value={tied || 'Немає'}>
              <Chips label="Прив'язка до запису" value={x.tie ? x.tie.k || 'any' : ''} opts={[{ v: '', name: 'Немає' }, ...KINDS.map((k) => ({ v: k, name: THING[k].one, icon: REC_ICON[k] })), { v: 'any', name: 'Будь-який запис' }]}
                onPick={(k) => edit((y) => { if (k) y.tie = { k: k === 'any' ? '' : k as Kind, ask: y.tie?.ask ?? true }; else delete y.tie; })} />
              {x.tie && <><Ahead ids={tieIds(x.tie)} kind={x.tie.k} label="Запис наперед" f={links_} put={(ids) => edit((y) => { y.tie = { k: y.tie!.k, ask: y.tie!.ask, ids }; })} />
                <label class="b-ck"><input type="checkbox" checked={!!x.tie.ask} onChange={() => edit((y) => { y.tie = { ...y.tie!, ask: !y.tie!.ask }; })} /><span>Дозволити вибирати або змінювати запис у протоколі</span></label></>}
            </Fold>
          )}
          <div class="b-r b-end">
            <Ib name={`Вище: ${word}`} off={first} onClick={() => onMove(-1)}>↑</Ib><Ib name={`Нижче: ${word}`} off={last} onClick={() => onMove(1)}>↓</Ib><Ib name={`Копіювати ${word}`} onClick={onCopy}>⧉</Ib><Ib name={`Видалити ${word}`} onClick={onDel}>✕</Ib>
          </div>
        </div>
      )}
    </div>
  );
}
/** Копія поля з новими ключами, щоб значення не змішувалися. */
const copyField = (x: Field, n = `${x.n}, копія`): Field => ({ ...structuredClone(x), id: sid(), n, ...(x.f ? { f: x.f.map((c) => ({ ...c, id: sid() })) } : {}) });
/** Копія секції з усіма полями й налаштуваннями; назви полів ті самі. */
const copySection = (x: Section): Section => ({ ...structuredClone(x), id: sid(), t: `${x.t}, копія`, f: x.f.map((y) => copyField(y, y.n)) });

/** Що створює шаблон. Після збереження не змінюється: від цього залежить, де його пропонують. */
const FOR = [{ v: '', name: 'Протокол', icon: ICONS.protos }, ...KINDS.map((v) => ({ v, name: THING[v].one, icon: REC_ICON[v] }))];
const ForPick = ({ form }: { form: Form }) => (form.auto
  ? <div class="n-f"><span>Що створюють за шаблоном</span><Chips label="Що створюють за шаблоном" value={form.f.for ?? ''} opts={FOR} onPick={(v) => { form.set('for', v); form.set('type', ''); if (v && !form.f.fields) form.set('fields', []); }} /></div> : null);

export function TemplateForm({ id, query }: { id: string; query: URLSearchParams }) {
  const ver = useStore();
  const what = query.get('for') ?? '';
  const form = useForm('tpl', id, () => ({ name: '', for: isKind(what) ? what : '', fields: [], hide: [], type: '', kind: works()[0]?.id ?? '', body: blank(), rev: 1 }), ver);
  return form.f.for ? <CardTemplate form={form} id={id} /> : <ProtoTemplate form={form} id={id} />;
}

/** Шаблон запису: які поля має новий виріб, креслення, матеріал або обладнання. */
function CardTemplate({ form, id }: { form: Form; id: string }) {
  const { f, set } = form;
  const e = f.for as Kind;
  const item = e === 'item';
  const fields = cardFields(f);
  const hide = (f.hide ?? []) as string[];
  const [tab, setTab] = useState(0);
  const [open, setOpen] = useState('');
  const [min, setMin] = useState(false);
  const [bad, setBad] = useState<Problem[]>([]);
  const [v, setV] = useState<Fields>({});
  const edit = (fn: (x: Field[]) => void) => {
    const next = structuredClone(fields);
    fn(next);
    set('fields', next);
    set('std', true);
  };
  const seen = fields.filter((x) => !x.off);
  const at = (x: Field[], fid: string) => x.findIndex((y) => y.id === fid);
  const gone = fields.filter((x) => x.off && STD_FIELDS[e].some((y) => y.id === x.id));
  const add = () => {
    const x = field(`Поле ${seen.length + 1}`, 1, { req: false });
    edit((y) => y.push(x));
    setOpen(x.id);
  };
  const save = async () => {
    const p = checkFields(f.name ?? '', fields);
    setBad(p);
    if (p.length) return;
    if (await form.finish(form.auto ? { body: null, kind: '', ...(item ? {} : { type: '' }) } : { rev: (f.rev ?? 1) + 1 })) go(pathOf({ e: 'tpl', id }));
  };
  return (
    <div class="b" data-w={min ? 'min' : 'std'}>
      <div class="a-hd"><div class="a-tt"><div><h1>{form.isNew ? 'Новий шаблон' : `Редагувати ${f.name || 'шаблон'}`}</h1><p>{form.auto ? 'Чернетка' : 'Нові поля з\'являться і в наявних записах. Уже введене не зникне.'}</p></div></div>
        <div class="a-tb b-nar2" role="group" aria-label="Частини шаблону">{['Поля', 'Перегляд'].map((n, i) => <button type="button" key={n} aria-current={tab === i} onClick={() => setTab(i)}>{n}</button>)}</div></div>
      <div class="b-t">
        <div class="b-g" data-hide={tab ? 'yes' : 'no'}>
          <section class="b-c"><h2>Для чого шаблон</h2><ForPick form={form} /><Text name="Назва" value={f.name ?? ''} onInput={(x) => set('name', x)} />
            {item && <div class="n-f"><span>Для якого типу виробу</span><Chips label="Для якого типу виробу" value={f.type ?? ''} opts={[{ v: '', name: 'Усі типи' }, ...allTypes()]} onPick={(x) => set('type', x)} /></div>}</section>
          <section class="b-c"><h2>Поля</h2><p>{item ? 'Номер і тип' : 'Номер і назва'} є завжди: за ними запис знаходять. Решту можна змінити або видалити.</p>
            {seen.length > 0 && <div class="b-fl">{seen.map((x, n) => (
              <FieldEditor key={x.id} s={OWN} x={x} types={OWN_TYPES} first={!n} last={n === seen.length - 1} open={open === x.id} onOpen={() => setOpen(open === x.id ? '' : x.id)}
                edit={(fn) => edit((y) => fn(y[at(y, x.id)]))}
                onMove={(d) => edit((y) => { const [a, b] = [at(y, x.id), at(y, seen[n + d].id)]; [y[a], y[b]] = [y[b], y[a]]; })}
                onCopy={() => { const c = { ...x, id: sid(), n: `${x.n}, копія` }; edit((y) => y.splice(at(y, x.id) + 1, 0, c)); setOpen(c.id); }}
                onDel={() => edit((y) => { if (form.auto && !STD_FIELDS[e].some((z) => z.id === x.id)) y.splice(at(y, x.id), 1); else y[at(y, x.id)].off = true; })} />
            ))}</div>}
            <Link onClick={add}>+ Поле</Link>
            {gone.length > 0 && <div class="n-f"><span>Видалені стандартні поля</span><div class="a-cs">{gone.map((x) => <button type="button" class="a-ch" key={x.id} aria-label={`Повернути поле ${x.n}`} onClick={() => edit((y) => { delete y[at(y, x.id)].off; })}>↺ {x.n}</button>)}</div></div>}
            {([['url', 'Посилання'], ['photos', 'Фото']] as const).filter(([k]) => !item || k !== 'url').map(([k, n]) => <label class="b-ck" key={k}><input type="checkbox" checked={!hide.includes(k)} onChange={() => set('hide', hide.includes(k) ? hide.filter((x) => x !== k) : [...hide, k])} /><span>{n}</span></label>)}</section>
          {bad.length > 0 && <div class="n-note" role="alert"><p>Виправте перед збереженням:</p><ul class="x-miss">{bad.map((p) => <li key={p.text}><Link onClick={() => setOpen(p.field ?? '')}>{p.text}</Link></li>)}</ul></div>}
        </div>
        <div class="b-g b-pv" data-hide={tab ? 'no' : 'yes'}><div class="b-in2">
          <div class="b-ph0"><div><strong>Перегляд</strong><span>{THING[e].add}</span></div>
            <button type="button" class="b-i b-hide" aria-label={min ? 'Показати перегляд' : 'Сховати перегляд'} aria-expanded={!min} onClick={() => setMin(!min)}><Icon d="M5.59,7.41L7,6L13,12L7,18L5.59,16.59L10.17,12L5.59,7.41M11.59,7.41L13,6L19,12L13,18L11.59,16.59L16.17,12L11.59,7.41Z" /></button></div>
          <div class="x-pv a-two"><Sec title="Дані"><div class="a-box a-pad"><Text name="Номер" value={v.num ?? ''} onInput={(x) => setV({ ...v, num: x })} /><ThingFields bare={item} tpl={f} f={{ ...ownStart({ f } as Rec), ...v }} set={(k, x) => setV((o) => ({ ...o, [k]: x }))} /></div></Sec></div>
        </div></div>
      </div>
      <Bar form={form} go={form.auto ? 'Зберегти шаблон' : 'Зберегти зміни'} onSave={() => void save()} onQuit={() => { if (!form.auto) form.drop(); back('/settings/tpls'); }} />
    </div>
  );
}

function ProtoTemplate({ form, id }: { form: Form; id: string }) {
  const { f, set } = form;
  const b = mixed(f.body as Body);
  const [tab, setTab] = useState(0);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState('');
  const [view, setView] = useState('0');
  const [min, setMin] = useState(false);
  const [bad, setBad] = useState<Problem[]>([]);
  /** Що просять підтвердити: видалення кроку чи секції з полями або заміну кроків. */
  const [ask, setAsk] = useState('');
  /** Розгорнуті секції; решта згорнуті, щоб було видно весь крок. */
  const [wide, setWide] = useState<string[]>([]);
  const unfold = (sec: string) => setWide((a) => [...a, sec]);
  const si = Math.min(at, b.steps.length - 1);
  const st = b.steps[si];

  const edit = (fn: (x: Body) => void) => {
    const next = structuredClone(b);
    fn(next);
    setAsk('');
    set('body', next);
  };
  const inStep = (fn: (s: Section[]) => void) => edit((x) => fn(x.steps[si].s));
  /** Переносить секцію в кінець іншого кроку й показує її там. */
  const toOther = (sec: string, to: number) => {
    const j = st.s.findIndex((s) => s.id === sec);
    if (j < 0 || to === si || !b.steps[to]) return;
    edit((x) => { x.steps[to].s.push(...x.steps[si].s.splice(j, 1)); });
    toStep(to);
    setSeek(sec);
  };
  /** Переносить поле в секцію будь-якого кроку; без `gap` — у кінець. */
  const putField = (fid: string, to: string, gap?: number) => {
    const from = st.s.find((s) => s.f.some((x) => x.id === fid));
    const step = b.steps.findIndex((x) => x.s.some((s) => s.id === to));
    if (!from || step < 0) return;
    const i = from.f.findIndex((x) => x.id === fid);
    const n = gap == null ? Infinity : gap - (from.id === to && gap > i ? 1 : 0);
    if (from.id !== to || n !== i) edit((x) => {
      const [y] = x.steps[si].s.find((s) => s.id === from.id)!.f.splice(i, 1);
      x.steps[step].s.find((s) => s.id === to)!.f.splice(n, 0, y);
    });
    if (step !== si) toStep(step);
    unfold(to);
    setSeek(fid);
  };
  const dropField = (d: Drag) => {
    if (d.step < 0) return putField(d.id, d.sec, d.gap);
    const last = b.steps[d.step].s.at(-1);
    if (last) return putField(d.id, last.id);
    // У кроці ще немає секцій: поле отримує нову.
    const s = section('m', 'Секція 1');
    edit((x) => {
      const from = x.steps[si].s.find((y) => y.f.some((z) => z.id === d.id))!;
      s.f = from.f.splice(from.f.findIndex((z) => z.id === d.id), 1);
      x.steps[d.step].s.push(s);
    });
    unfold(s.id);
    toStep(d.step);
    setSeek(d.id);
  };
  const { drag, root, ghost, down, moved } = useDrag(si, (d) => {
    if (d.kind === 'fld') return dropField(d);
    if (d.step >= 0) return toOther(d.id, d.step);
    const j = st.s.findIndex((s) => s.id === d.id);
    const n = d.gap - (d.gap > j ? 1 : 0) - j;
    if (n) inStep((y) => move(y, j, n));
    setSeek(d.id);
  });
  /** Секція або поле, яке щойно перенесли: його треба показати на екрані. */
  const [seek, setSeek] = useState('');
  useEffect(() => {
    if (!seek) return;
    const e = root.current?.querySelector<HTMLElement>(`[data-sec="${seek}"],[data-fld="${seek}"]`);
    e?.scrollIntoView({ block: 'nearest' });
    e?.querySelector<HTMLElement>('.b-grip')?.focus({ preventScroll: true });
    setSeek('');
  }, [seek]);
  const all = b.steps.flatMap((x, i) => x.s.map((s) => ({ v: s.id, name: `${b.steps.length > 1 ? `${i + 1}. ${x.t || 'Без назви'}: ` : ''}${s.t || 'Без назви'}` })));
  const fieldGrip = (s: Section, j: number, x: Field, n: number) => (all.length < 2 && s.f.length < 2 && b.steps.length < 2 ? null : (
    <>
      <button type="button" class="b-i b-grip" aria-label={`Перемістити поле ${x.n || s.t}`} title="Перетягніть поле або натисніть, щоб вибрати секцію" onPointerDown={down(x.id, 'fld')}
        onClick={() => { if (!moved.current && all.length > 1) setAsk(ask === `to${x.id}` ? '' : `to${x.id}`); moved.current = false; }}
        onKeyDown={(e) => {
          const d = { ArrowUp: -1, ArrowDown: 1 }[e.key];
          if (!d) return;
          e.preventDefault();
          // З краю секції поле переходить у сусідню.
          if (s.f[n + d]) putField(x.id, s.id, d < 0 ? n - 1 : n + 2);
          else if (st.s[j + d]) putField(x.id, st.s[j + d].id, d < 0 ? undefined : 0);
        }}><Icon d={ACT.drag} size={18} /></button>
      {ask === `to${x.id}` && <div class="n-f b-to"><span>Перенести в секцію</span><Chips label="Перенести в секцію" value="" opts={all.filter((y) => y.v !== s.id)} onPick={(v) => putField(x.id, v)} /></div>}
    </>
  ));
  /** Лінія, що показує місце серед `len` рядків. */
  const mark = (i: number, len: number) => (!drag || drag.step >= 0 ? undefined : drag.gap === i ? 'up' : drag.gap === len && i === len - 1 ? 'low' : undefined);
  const grip = (s: Section, j: number) => (
    <button type="button" class="b-i b-grip" aria-label={`Перемістити секцію ${s.t}`} title="Перетягніть секцію або натисніть, щоб вибрати крок" onPointerDown={down(s.id)}
      onClick={() => { if (!moved.current && b.steps.length > 1) setAsk(ask === `to${s.id}` ? '' : `to${s.id}`); moved.current = false; }}
      onKeyDown={(e) => {
        const n = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        const to = { ArrowLeft: si - 1, ArrowRight: si + 1 }[e.key];
        if (n == null && to == null) return;
        e.preventDefault();
        if (to != null) toOther(s.id, to);
        else if (st.s[j + n!]) { inStep((y) => move(y, j, n!)); setSeek(s.id); }
      }}><Icon d={ACT.drag} size={20} /></button>
  );
  const dropStep = () => { edit((x) => x.steps.splice(si, 1)); toStep(Math.max(0, si - 1)); };
  const takeSteps = (t: Rec) => { edit((x) => { x.steps = structuredClone(mixed(t.f.body as Body).steps); }); toStep(0); setTab(2); };
  const save = async () => {
    const p = [...(f.kind ? [] : [{ text: 'Не вибрано тип робіт' }]), ...checkTemplate(f.name ?? '', b)];
    setBad(p);
    if (p.length) return;
    if (await form.finish(form.auto ? {} : { rev: (f.rev ?? 1) + 1 })) go(pathOf({ e: 'tpl', id }));
  };
  const toStep = (i: number) => {
    setAt(i);
    setOpen('');
    setAsk('');
  };
  const tabs = ['Основа', 'Вигляд', 'Кроки й поля', 'Перегляд'];
  const isItem = subjectKind(f.type) === 'item';
  const typeOpts = allTypes();

  const others = live('tpl').filter((t) => t.id !== id && !t.f.draft && !t.f.for);
  const editor = tab === 0 ? (
    <>
      <section class="b-c"><h2>Для чого шаблон</h2>
        <ForPick form={form} />
        <Text name="Назва" value={f.name ?? ''} onInput={(v) => set('name', v)} />
        <div class="n-f"><span>Тип робіт</span><Chips label="Тип робіт" value={f.kind ?? ''} opts={works().map((w) => ({ v: w.id, name: w.f.name }))} onPick={(v) => set('kind', v)} /><NewWork onAdd={(v) => set('kind', v)} /></div>
        <div class="n-f"><span>Про що протокол</span><Chips label="Про що протокол" value={f.type ?? ''} opts={[{ v: '', name: 'Усі типи виробів' }, ...typeOpts, ...THINGS.map((e) => ({ v: WHO[e], name: THING[e].one, icon: REC_ICON[e] }))]} onPick={(v) => set('type', v)} /></div>
      </section>
      <LinkBox items f={f} set={set} note="Новий протокол за цим шаблоном одразу матиме ці прив'язки." />
      {others.length > 0 && <section class="b-c"><h2>Узяти кроки з іншого шаблону</h2><p>Вибір замінює всі кроки й поля цього шаблону.</p><div class="a-cs">{others.map((t) => <Btn second key={t.id} onClick={() => (b.steps.some((x) => x.s.length) ? setAsk(t.id) : takeSteps(t))}>{t.f.name}</Btn>)}</div>{others.filter((t) => t.id === ask).map((t) => <Ask key={t.id} text={`Замінити всі кроки й поля на кроки шаблону «${t.f.name}»? Повернути їх не можна.`} yes="Замінити" onYes={() => takeSteps(t)} onNo={() => setAsk('')} />)}</section>}
    </>
  ) : tab === 1 ? (
    <>
      <section class="b-c"><h2>Як заповнюють протокол</h2><div class="b-ls">{LOOKS.map(([n, t, d], i) => <button type="button" class="b-l" key={n} aria-pressed={b.look === i} onClick={() => edit((x) => { x.look = i; })}><svg viewBox="0 0 80 56" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d={d} /></svg><span>{n}<small>{t}</small></span></button>)}</div></section>
      <section class="b-c"><h2>Аркуш A4</h2><div class="n-f"><span>Щільність</span><Chips label="Щільність" value={b.tight ? '1' : '0'} opts={opts(['Звичайна', 'Щільна'])} onPick={(v) => { edit((x) => { x.tight = v === '1'; }); setView('1'); }} /></div>
        <label class="b-ck"><input type="checkbox" checked={b.sign} onChange={() => edit((x) => { x.sign = !b.sign; })} /><span>Місце для трьох підписів</span></label></section>
    </>
  ) : (
    <>
      <section class="b-c b-step">
        <div class="b-sts">{b.steps.length > 1 ? <Steps names={b.steps.map((s) => s.t)} at={si} over={drag?.step} onPick={toStep} /> : <span class="b-lv">Єдиний крок</span>}
          <Link onClick={() => { edit((x) => x.steps.push(newStep(`Крок ${b.steps.length + 1}`, []))); toStep(b.steps.length); }}>+ Крок</Link></div>
        {b.steps.length > 1 && <span class="b-lv">Крок {si + 1} з {b.steps.length}</span>}
        <div class="b-r"><input class="b-in" type="text" autocomplete="off" aria-label="Назва кроку" placeholder="Назва кроку" value={st.t} onInput={(e) => { const v = e.currentTarget.value; edit((x) => { x.steps[si].t = v; }); }} />
          <Ib name="Крок раніше" off={!si} onClick={() => { edit((x) => move(x.steps, si, -1)); toStep(si - 1); }}>←</Ib><Ib name="Крок пізніше" off={si === b.steps.length - 1} onClick={() => { edit((x) => move(x.steps, si, 1)); toStep(si + 1); }}>→</Ib><Ib name="Видалити крок" off={b.steps.length < 2} onClick={() => (st.s.some((x) => x.f.length) ? setAsk(st.id) : dropStep())}>✕</Ib></div>
        {ask === st.id && <Ask text={`Видалити «${st.t || 'Без назви'}» з усіма секціями й полями? Повернути їх не можна.`} yes="Видалити крок" onYes={dropStep} onNo={() => setAsk('')} />}
      </section>
      {st.s.length > 1 && <div class="b-all"><span>Секцій: {st.s.length}</span><Link onClick={() => setWide(st.s.some((s) => wide.includes(s.id)) ? [] : st.s.map((s) => s.id))}>{st.s.some((s) => wide.includes(s.id)) ? 'Згорнути секції' : 'Розгорнути секції'}</Link></div>}
      {st.s.map((s, j) => {
        const hid = drag?.kind === 'sec' || !wide.includes(s.id);
        const near = [...new Set([...((get('type', f.type ?? '')?.f.kids ?? []) as string[]), ...(s.who ? [s.who] : []), ...(open === `who${s.id}` || !f.type ? typeOpts.map((t) => t.v) : [])])].filter((t) => t !== f.type && get('type', t) && (isItem || t === s.who));
        return (
          <section class="b-c b-sec" key={s.id} data-sec={s.id} data-drag={drag?.id === s.id ? 'yes' : undefined} data-drop={drag?.kind === 'sec' ? mark(j, st.s.length) : undefined} data-into={drag?.kind === 'fld' && drag.sec === s.id && drag.step < 0 ? 'yes' : undefined}>
            <button type="button" class="b-lv" aria-expanded={!hid} aria-label={`${s.t || 'Без назви'}: ${hid ? 'розгорнути' : 'згорнути'}`} onClick={() => setWide(hid ? [...wide, s.id] : wide.filter((x) => x !== s.id))}><Icon d={DOWN} />Секція {j + 1} з {st.s.length}{hid && `, полів: ${s.f.length}`}</button>
            <div class="b-r b-hd">{(st.s.length > 1 || b.steps.length > 1) && grip(s, j)}<input class="b-in" type="text" autocomplete="off" aria-label="Назва секції" placeholder="Назва секції" value={s.t} onInput={(e) => { const v = e.currentTarget.value; inStep((y) => { y[j].t = v; }); }} />
              <Ib name="Секцію вище" off={!j} onClick={() => inStep((y) => move(y, j, -1))}>↑</Ib><Ib name="Секцію нижче" off={j === st.s.length - 1} onClick={() => inStep((y) => move(y, j, 1))}>↓</Ib><Ib name="Копіювати секцію" onClick={() => { const c = copySection(s); inStep((y) => y.splice(j + 1, 0, c)); unfold(c.id); }}>⧉</Ib><Ib name="Видалити секцію" onClick={() => (s.f.length ? setAsk(s.id) : inStep((y) => y.splice(j, 1)))}>✕</Ib></div>
            {ask === `to${s.id}` && <div class="n-f"><span>Перенести в крок</span><Chips label="Перенести в крок" value="" opts={b.steps.map((x, i) => ({ v: String(i), name: `${i + 1}. ${x.t || 'Без назви'}` })).filter((x) => x.v !== String(si))} onPick={(v) => toOther(s.id, +v)} /></div>}
            {ask === s.id && <Ask text={`Видалити «${s.t || 'Без назви'}» з усіма полями? Повернути їх не можна.`} yes="Видалити секцію" onYes={() => inStep((y) => y.splice(j, 1))} onNo={() => setAsk('')} />}
            {!hid && <>
            {s.f.length > 0 && <div class="b-fl">{s.f.map((x, n) => (
              <FieldEditor key={x.id} s={s} x={x} links_={{ ...f, body: undefined }} first={!n} last={n === s.f.length - 1} open={open === x.id && !drag} grip={fieldGrip(s, j, x, n)} lift={{ 'data-fld': x.id, 'data-drag': drag?.id === x.id ? 'yes' : undefined, 'data-drop': drag?.kind === 'fld' && drag.sec === s.id ? mark(n, s.f.length) : undefined }} onOpen={() => setOpen(open === x.id ? '' : x.id)}
                edit={(fn) => inStep((y) => fn(y[j].f[n]))} onMove={(d) => inStep((y) => move(y[j].f, n, d))} onDel={() => inStep((y) => y[j].f.splice(n, 1))}
                onCopy={() => { const c = copyField(x); inStep((y) => y[j].f.splice(n + 1, 0, c)); setOpen(c.id); }} />
            ))}</div>}
            <Link label={`+ Поле: ${s.t}`} onClick={() => { const x = field(`Поле ${s.f.length + 1}`, 1); inStep((y) => y[j].f.push(x)); setOpen(x.id); }}>+ Поле</Link>
            <Fold icon={ACT.whole} name="Чого стосується" value={!s.who || s.who === f.type ? SUBJECT[subjectKind(f.type)].whole : [s.who === WHO.item ? 'Вибраний виріб' : typeName(s.who), ...(s.pre ?? []).map((id) => titleOf(find(id) ?? NO))].join(', ')}>
              <Chips label="Чого стосується" value={s.who === f.type ? '' : s.who} opts={[{ v: '', name: SUBJECT[subjectKind(f.type)].whole }, ...near.map((t) => typeOpts.find((x) => x.v === t) ?? { v: t, name: typeName(t) }), ...KINDS.map((e) => WHO[e]).filter((t) => t !== f.type).map((t) => ({ v: t, name: t === WHO.item ? 'Вибраний виріб' : typeName(t), icon: REC_ICON[whoThing(t)!] }))]} onPick={(v) => inStep((y) => { y[j].who = v; delete y[j].pre; delete y[j].lock; })} />
              {!!f.type && isItem && open !== `who${s.id}` && near.length < typeOpts.length - 1 && <Link onClick={() => setOpen(`who${s.id}`)}>Інший тип виробу</Link>}
              {s.who && s.who === f.type ? null : isPicked(s) ? <small>Записів може бути кілька, поля для них спільні. Результат буде видно на сторінці кожного.</small> : s.who && <small>Секція повториться для кожного такого виробу, що входить у цей. Результат буде видно на його сторінці.</small>}
            {isPicked(s) && s.who !== f.type && <Presets s={s} f={f} edit={(fn) => inStep((y) => fn(y[j]))} />}
            </Fold>
            </>}
          </section>
        );
      })}
      <div class="b-add">{!st.s.length && <p>Секція об'єднує поля під спільною назвою. Додайте секцію, а в ній поля.</p>}
        <Btn second onClick={() => { const x = section('m', `Секція ${st.s.length + 1}`); inStep((y) => y.push(x)); unfold(x.id); }}>+ Секція</Btn></div>
    </>
  );

  return (
    <div class="b" data-w={min ? 'min' : view === '1' ? 'wide' : 'std'}>
      <div class="a-hd"><div class="a-tt"><div><h1>{form.isNew ? 'Новий шаблон' : `Редагувати ${f.name || 'шаблон'}`}</h1><p>{form.auto ? 'Чернетка' : `Після збереження буде редакція ${(f.rev ?? 1) + 1}. Наявні протоколи не зміняться.`}</p></div></div>
        <div class="a-tb" role="group" aria-label="Частини шаблону">{tabs.map((n, i) => <button type="button" key={n} class={i === 3 ? 'b-nar' : ''} aria-current={tab === i} onClick={() => setTab(i)}>{n}</button>)}</div></div>
      <div class="b-t">
        <div class="b-g" ref={root} data-hide={tab === 3 ? 'yes' : 'no'} data-drag={drag ? 'yes' : undefined}>
          {editor}
          {drag && <div class="b-ghost" ref={ghost}>{(drag.kind === 'sec' ? st.s.find((s) => s.id === drag.id)?.t : st.s.flatMap((s) => s.f).find((x) => x.id === drag.id)?.n) || 'Без назви'}{drag.step >= 0 && `: у крок ${drag.step + 1}`}</div>}
          {bad.length > 0 && <div class="n-note" role="alert"><p>Виправте перед збереженням:</p><ul class="x-miss">{bad.slice(0, 12).map((p) => <li key={p.text}><Link onClick={() => { setTab(p.step === undefined ? 0 : 2); if (p.step !== undefined) { setAt(p.step); const s = b.steps[p.step].s.find((x) => x.id === p.field || x.f.some((y) => y.id === p.field)); if (s) { unfold(s.id); setSeek(s.id); } } setOpen(p.field ?? ''); }}>{p.text}</Link></li>)}</ul></div>}
        </div>
        <div class="b-g b-pv" data-hide={tab === 3 ? 'no' : 'yes'}><div class="b-in2">
          <div class="b-ph0"><div><strong>Перегляд</strong><span>{view === '1' ? 'Надрукований бланк' : 'Форма заповнення'}</span></div>
            <button type="button" class="b-i b-hide" aria-label={min ? 'Показати перегляд' : 'Сховати перегляд'} aria-expanded={!min} onClick={() => setMin(!min)}><Icon d="M5.59,7.41L7,6L13,12L7,18L5.59,16.59L10.17,12L5.59,7.41M11.59,7.41L13,6L19,12L13,18L11.59,16.59L16.17,12L11.59,7.41Z" /></button>
            <Chips label="Перегляд" value={view} opts={opts(['Форма', 'Аркуш A4'])} onPick={setView} /></div>
          {view === '0' ? <div class="x-pv a-two"><Preview f={f} at={si} onStep={toStep} /></div> : <div class="b-w"><Sheet blank title={f.name || 'Протокол'} f={{ ...f, ...(b.look === 2 ? { 'rep.a': 1 } : {}) }} /></div>}
        </div></div>
      </div>
      <Bar form={form} go={form.auto ? 'Зберегти шаблон' : 'Зберегти редакцію'} onSave={() => void save()} onQuit={() => { if (!form.auto) form.drop(); back('/settings/tpls'); }} />
    </div>
  );
}

export function TemplatePage({ id }: { id: string }) {
  const v = useStore();
  const r = get('tpl', id);
  const a = useActions(r, true);
  if (!r) return <Missing />;
  const copy = async () => {
    const to = newPath('tpl');
    await put0('tpl', to.split('/')[2], { ...Object.fromEntries(Object.entries(r.f).filter(([, x]) => x != null)), name: `${r.f.name}, копія`, rev: 1, draft: true, at: Date.now() });
    go(to);
  };
  const what = r.f.for as Kind | '' | undefined;
  const mine = what ? cardFields(r.f).filter((x) => !x.off) : [];
  const b = r.f.body ? mixed(r.f.body as Body) : null;
  return (
    <>
      <Head title={card(r).title} sub={what ? `${THING[what].add}${what === 'item' ? `, ${r.f.type ? typeName(r.f.type) : 'усі типи'}` : ''}. Редакція ${r.f.rev ?? 1}` : `${workName(r.f.kind)}, ${r.f.type ? typeName(r.f.type) : 'усі типи виробів'}. Редакція ${r.f.rev ?? 1}`} below={a.notice}>
        <Chip s={card(r).state} />{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}<Menu label="Інші дії" items={[{ name: 'Створити копію', go: () => void copy() }, ...a.menu]} />
      </Head>
      {what ? (
        <div class="a-two"><div class="a-g">
          <Sec title="Записи за цим шаблоном"><Kv rows={[[THING[what].count, String(live(what).filter((x) => x.f.tpl === id).length)]]} /></Sec>
          <Sec title="Поля"><Kv rows={[['Номер', 'є завжди'], [what === 'item' ? 'Тип' : 'Назва', 'є завжди'], ...mine.map((x): [string, string] => [x.n, [x.k ? KIND[x.k] : isNumber(OWN, x) && x.u ? `Цифрове поле, ${x.u}` : OWN_TYPES[x.ty], x.req && 'обов\'язкове'].filter(Boolean).join(', ')]),
            ...([['url', 'Посилання'], ['photos', 'Фото']] as const).filter(([k]) => !(r.f.hide ?? []).includes(k) && !(what === 'item' && k === 'url')).map(([, n]): [string, string] => [n, 'необов\'язкове'])]} /></Sec>
        </div><div class="a-g"><History r={r} v={v} /></div></div>
      ) : <div class="a-two"><div class="a-g">
        {b?.steps.map((s, i) => <Sec key={s.id} title={`${i + 1}. ${s.t}`}><div class="a-box">{s.s.map((x) => <div class="a-kv" key={x.id}><span>{x.t}{x.who && ` (${typeName(x.who)})`}</span><strong>{x.f.map((y) => y.n || (y.k ? KIND[y.k] : FIELD_TYPES[y.ty])).join(', ')}</strong></div>)}</div></Sec>)}
      </div><div class="a-g"><LinkBox items f={r.f} set={() => {}} fixed /><History r={r} v={v} /></div></div>}
    </>
  );
}
