/** Шаблони протоколів: сторінка шаблону й конструктор із переглядом праворуч. */
import { useRef, useState } from 'preact/hooks';
import { get, live, save as put0, useStore } from './store.ts';
import { card, typeName, types, workName, works } from './domain.ts';
import {
  blank, checkTemplate, isPicked, LOT, TOOL, field, FIELD_TYPES, isNumber, KIND, list, places, prefill, prefills, PREFILL, section, sid, step as newStep,
  type Body, type Field, type Fields, type Problem, type SecKind, type Section,
} from './model.ts';
import { back, Bar, Btn, Chip, Chips, Head, Icon, Link, LinkBox, Menu, newPath, pathOf, Sec, Text, useForm, go } from './ui.tsx';
import { History, Missing, NewWork, useActions } from './records.tsx';
import { SectionFill, Steps } from './fill.tsx';
import { Sheet } from './sheet.tsx';

const STY: Partial<Record<SecKind, [string, string[]]>> = {
  f: ['Полів у ряд', ['1', '2', '3']], t: ['Рядки', ['Додають під час роботи', 'Три готові рядки']],
  g: ['Цільове значення', ['Задано в шаблоні', 'Вводять у протоколі']], p: ['Фото в ряд на аркуші', ['1', '2', '4']],
};
const LOOKS = [
  ['Покроково', 'Один крок на екран. Для довгих робіт', 'M8 10H20M30 10H42M52 10H64M8 22H72M8 32H72M8 42H44'],
  ['Однією сторінкою', 'Усе підряд. Для коротких протоколів', 'M8 8H40M8 17H72M8 26H72M8 35H40M8 44H72M8 52H72'],
  ['Журнал замірів', 'Перший крок один раз, решта повторюється', 'M8 8H72V48H8ZM8 20H72M8 34H72M30 8V48M52 8V48'],
];

/** Протокол для перегляду: складники-заглушки замість справжніх виробів. */
function Preview({ f, at, onStep }: { f: Fields; at: number; onStep: (i: number) => void }) {
  const [v, set] = useState<Fields>({});
  const b = f.body as Body;
  const all: Fields = { ...v, body: b };
  for (const st of b.steps) for (const s of st.s) for (const x of s.f) {
    const k = `v.0.${s.id}.${x.id}`;
    if (!(k in all) && prefill(s, x) === 1) all[k] = x.v;
  }
  const log = b.look === 2 && b.steps.length > 1;
  if (log && !Object.keys(all).some((k) => k.startsWith('rep.') && all[k])) all['rep.a'] = 1;
  const parts = [...new Set(b.steps.flatMap((s) => s.s.filter((x) => !isPicked(x)).map((x) => x.who)).filter(Boolean))].map((type) => ({ id: '', type }));
  const page = b.look === 1 ? 0 : log ? Math.min(at, 1) : at;
  const here = places(b, all, f.type || ' ', parts).filter((p) => b.look === 1 || (log ? Math.min(p.index, 1) : p.index) === page);
  return (
    <>
      {b.look !== 1 && b.steps.length > 1 && <Steps names={log ? [b.steps[0].t, 'Заміри'] : b.steps.map((s) => s.t)} at={page} onPick={onStep} />}
      {here.map((p) => <SectionFill key={`${p.pick ? 'pick' : p.scope}${p.section.id}`} p={{ ...p, part: p.part === '' ? undefined : p.part }} v={{ f: all, set: (k, x) => set((o) => ({ ...o, [k]: x })) }} />)}
      {log && page === 1 && <span class="x-l">Кнопка «+ Новий замір» додає такі самі розділи ще раз.</span>}
    </>
  );
}

const move = <T,>(a: T[], i: number, n: number) => {
  const [x] = a.splice(i, 1);
  a.splice(i + n, 0, x);
};
const Ib = ({ name, children, off, onClick }: { name: string; children: string; off?: boolean; onClick: () => void }) => <button type="button" class="b-i" aria-label={name} title={name} disabled={off} onClick={onClick}>{children}</button>;
const opts = (a: string[]) => a.map((name, i) => ({ v: String(i), name }));

export function TemplateForm({ id }: { id: string }) {
  const ver = useStore();
  const form = useForm('tpl', id, () => ({ name: '', type: '', kind: works()[0]?.id ?? '', body: blank(), rev: 1 }), ver);
  const { f, set } = form;
  const b = f.body as Body;
  const [tab, setTab] = useState(0);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState('');
  const [view, setView] = useState('0');
  const [min, setMin] = useState(false);
  const [bad, setBad] = useState<Problem[]>([]);
  const past = useRef<{ list: Body[]; key: string }>({ list: [], key: '' });
  const si = Math.min(at, b.steps.length - 1);
  const st = b.steps[si];

  // Послідовне введення в одне поле — одна зміна для скасування.
  const edit = (fn: (x: Body) => void, key = '') => {
    const p = past.current;
    if (!key || key !== p.key) p.list = [...p.list.slice(-49), b];
    p.key = key;
    const next = structuredClone(b);
    fn(next);
    set('body', next);
  };
  const undo = () => {
    const last = past.current.list.pop();
    past.current.key = '';
    if (last) set('body', last);
  };
  const inStep = (fn: (s: Section[]) => void, key = '') => edit((x) => fn(x.steps[si].s), key);
  const save = async () => {
    const p = [...(f.kind ? [] : [{ text: 'Не вибрано вид робіт' }]), ...checkTemplate(f.name ?? '', b)];
    setBad(p);
    if (p.length) return;
    if (await form.finish(form.auto ? {} : { rev: (f.rev ?? 1) + 1 })) go(pathOf({ e: 'tpl', id }));
  };
  const toStep = (i: number) => {
    setAt(i);
    setOpen('');
  };
  const tabs = ['Основа', 'Вигляд', 'Кроки й поля', 'Перегляд'];
  const typeOpts = types().map((t) => ({ v: t.id, name: t.f.name as string }));

  const fieldEditor = (s: Section, j: number, x: Field, n: number) => {
    const me = (y: Section[]) => y[j].f[n];
    const put = (k: keyof Field) => (v: string) => inStep((y) => { (me(y) as any)[k] = v; }, `${x.id}.${k}`);
    const isNum = isNumber(s, x);
    const pre = prefill(s, x);
    const can = prefills(s, x);
    const isOpen = open === x.id;
    const sum = [isNum ? `Число${x.u ? `, ${x.u}` : ''}` : FIELD_TYPES[x.ty], !x.req && 'необов\'язкове', ['', x.v ? `заповнено: ${x.v}` : 'заповнено з шаблону', 'з попереднього'][pre]].filter(Boolean).join(', ');
    return (
      <div key={x.id}>
        <button type="button" class="b-fr" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : x.id)}><span>{x.n.trim() || 'Без назви'}</span><span>{sum}</span></button>
        {isOpen && (
          <div class="b-fe">
            <Text name="Назва поля" value={x.n} onInput={put('n')} />
            {s.k !== 'g' && <div class="n-f"><span>Що вводять</span><Chips label="Що вводять" value={String(x.ty)} opts={opts(FIELD_TYPES)} onPick={(v) => inStep((y) => { const z = me(y); if (z.ty !== +v) { z.ty = +v; z.v = ''; z.p = prefill(s, z); } })} /></div>}
            {isNum && <div class="b-fs"><Text name="Одиниця" value={x.u} onInput={put('u')} />{!(s.k === 'g' && s.sty === 1) && <><Text name={s.k === 'g' ? 'Ціль' : 'Не менше'} mode="decimal" value={x.lo} onInput={put('lo')} /><Text name={s.k === 'g' ? 'Допуск ±' : 'Не більше'} mode="decimal" value={x.hi} onInput={put('hi')} /></>}</div>}
            {s.k !== 'g' && x.ty === 2 && <Text name="Варіанти через кому" value={x.o} onInput={put('o')} />}
            {can.length > 1 && (
              <div class="n-f"><span>Початкове значення</span>
                <Chips label="Початкове значення" value={String(pre)} opts={can.map((i) => ({ v: String(i), name: PREFILL[i] }))} onPick={(v) => inStep((y) => { me(y).p = +v; })} />
                {pre === 1 && (x.ty < 2 ? <input type="text" autocomplete="off" aria-label="Значення" placeholder="Значення" value={x.v} onInput={(e) => put('v')(e.currentTarget.value)} />
                  : <Chips label="Значення" value={x.v} opts={(x.ty === 3 ? ['Так', 'Ні'] : list(x.o)).map((o) => ({ v: o, name: o }))} onPick={put('v')} />)}
              </div>
            )}
            <label class="b-ck"><input type="checkbox" checked={x.req} onChange={() => inStep((y) => { me(y).req = !x.req; })} /><span>Обов'язкове</span></label>
            <div class="b-r">
              <Link onClick={() => { const c = { ...x, id: sid(), n: `${x.n}, копія` }; inStep((y) => y[j].f.splice(n + 1, 0, c)); setOpen(c.id); }}>Копіювати поле</Link>
              <Ib name="Поле вище" off={!n} onClick={() => inStep((y) => move(y[j].f, n, -1))}>↑</Ib><Ib name="Поле нижче" off={n === s.f.length - 1} onClick={() => inStep((y) => move(y[j].f, n, 1))}>↓</Ib><Ib name="Видалити поле" onClick={() => inStep((y) => y[j].f.splice(n, 1))}>✕</Ib>
            </div>
          </div>
        )}
      </div>
    );
  };

  const others = live('tpl').filter((t) => t.id !== id && !t.f.draft);
  const editor = tab === 0 ? (
    <>
      <section class="b-c"><h2>Для чого шаблон</h2>
        <Text name="Назва" value={f.name ?? ''} onInput={(v) => set('name', v)} />
        <div class="n-f"><span>Вид робіт</span><Chips label="Вид робіт" value={f.kind ?? ''} opts={works().map((w) => ({ v: w.id, name: w.f.name }))} onPick={(v) => set('kind', v)} /><NewWork onAdd={(v) => set('kind', v)} /></div>
        <div class="n-f"><span>Для чого</span><Chips label="Для чого" value={f.type ?? ''} opts={[{ v: '', name: 'Усі типи виробів' }, ...typeOpts, { v: TOOL, name: 'Обладнання' }]} onPick={(v) => set('type', v)} /></div>
      </section>
      <LinkBox f={f} set={set} note="Новий протокол за цим шаблоном одразу матиме ці прив'язки." />
      {others.length > 0 && <section class="b-c"><h2>Узяти кроки з іншого шаблону</h2><p>Вибір замінює кроки й поля. Попередні повертає «Скасувати зміну».</p><div class="a-cs">{others.map((t) => <Btn second key={t.id} onClick={() => { edit((x) => { x.steps = structuredClone((t.f.body as Body).steps); }); toStep(0); setTab(2); }}>{t.f.name}</Btn>)}</div></section>}
    </>
  ) : tab === 1 ? (
    <>
      <section class="b-c"><h2>Як заповнюють протокол</h2><div class="b-ls">{LOOKS.map(([n, t, d], i) => <button type="button" class="b-l" key={n} aria-pressed={b.look === i} onClick={() => edit((x) => { x.look = i; })}><svg viewBox="0 0 80 56" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d={d} /></svg><span>{n}<small>{t}</small></span></button>)}</div></section>
      <section class="b-c"><h2>Аркуш A4</h2><div class="n-f"><span>Щільність</span><Chips label="Щільність" value={b.tight ? '1' : '0'} opts={opts(['Звичайна', 'Щільна'])} onPick={(v) => { edit((x) => { x.tight = v === '1'; }); setView('1'); }} /></div>
        <label class="b-ck"><input type="checkbox" checked={b.sign} onChange={() => edit((x) => { x.sign = !b.sign; })} /><span>Місце для трьох підписів</span></label></section>
    </>
  ) : (
    <>
      <section class="b-c">
        <Steps names={b.steps.map((s) => s.t)} at={si} onPick={toStep} />
        <Link onClick={() => { edit((x) => x.steps.push(newStep(`Крок ${b.steps.length + 1}`, []))); toStep(b.steps.length); }}>+ Крок</Link>
        <div class="b-r"><input class="b-in" type="text" autocomplete="off" aria-label="Назва кроку" placeholder="Назва кроку" value={st.t} onInput={(e) => { const v = e.currentTarget.value; edit((x) => { x.steps[si].t = v; }, st.id); }} />
          <Ib name="Крок раніше" off={!si} onClick={() => { edit((x) => move(x.steps, si, -1)); toStep(si - 1); }}>←</Ib><Ib name="Крок пізніше" off={si === b.steps.length - 1} onClick={() => { edit((x) => move(x.steps, si, 1)); toStep(si + 1); }}>→</Ib><Ib name="Видалити крок" off={b.steps.length < 2} onClick={() => { edit((x) => x.steps.splice(si, 1)); toStep(Math.max(0, si - 1)); }}>✕</Ib></div>
      </section>
      {st.s.map((s, j) => {
        const sty = STY[s.k];
        const near = [...new Set([...((get('type', f.type ?? '')?.f.kids ?? []) as string[]), ...(s.who ? [s.who] : []), ...(open === `who${s.id}` || !f.type ? typeOpts.map((t) => t.v) : [])])].filter((t) => t !== f.type && get('type', t) && (f.type !== TOOL || t === s.who));
        return (
          <section class="b-c" key={s.id}>
            <div class="b-r b-hd"><input class="b-in" type="text" autocomplete="off" aria-label="Назва секції" placeholder="Назва секції" value={s.t} onInput={(e) => { const v = e.currentTarget.value; inStep((y) => { y[j].t = v; }, s.id); }} /><span class="a-c">{KIND[s.k]}</span>
              <Ib name="Секцію вище" off={!j} onClick={() => inStep((y) => move(y, j, -1))}>↑</Ib><Ib name="Секцію нижче" off={j === st.s.length - 1} onClick={() => inStep((y) => move(y, j, 1))}>↓</Ib><Ib name="Видалити секцію" onClick={() => inStep((y) => y.splice(j, 1))}>✕</Ib></div>
            <div class="n-f"><span>Чого стосується</span>
              <Chips label="Чого стосується" value={s.who === f.type ? '' : s.who} opts={[{ v: '', name: f.type === TOOL ? 'Це обладнання' : 'Виріб загалом' }, ...near.map((t) => ({ v: t, name: typeName(t) })), ...[LOT, TOOL].filter((t) => t !== f.type).map((t) => ({ v: t, name: typeName(t) }))]} onPick={(v) => inStep((y) => { y[j].who = v; })} />
              {!!f.type && f.type !== TOOL && open !== `who${s.id}` && near.length < typeOpts.length - 1 && <Link onClick={() => setOpen(`who${s.id}`)}>Інший складник</Link>}
              {s.who && s.who === f.type ? null : isPicked(s) ? <small>{s.who === LOT ? 'Матеріал вибирають' : 'Обладнання вибирають'} під час заповнення, можна кілька. Результат буде видно на сторінці кожного.</small> : s.who && <small>Секція повториться для кожного такого складника. Результат буде видно на його сторінці.</small>}</div>
            {sty && <div class="n-f"><span>{sty[0]}</span><Chips label={sty[0]} value={String(s.sty)} opts={opts(sty[1])} onPick={(v) => inStep((y) => { y[j].sty = +v; })} /></div>}
            {s.k === 'd' && <Text name="Варіанти через кому" value={s.o} onInput={(v) => inStep((y) => { y[j].o = v; }, `o${s.id}`)} />}
            {'ftg'.includes(s.k) && <><div class="b-fl">{s.f.map((x, n) => fieldEditor(s, j, x, n))}</div>
              <Link onClick={() => { const x = field(`${s.k === 't' ? 'Стовпець' : 'Поле'} ${s.f.length + 1}`); inStep((y) => y[j].f.push(x)); setOpen(x.id); }}>{s.k === 't' ? '+ Стовпець' : '+ Поле'}</Link></>}
          </section>
        );
      })}
      <div class="b-add">
        <div class="n-f"><span>Додати секцію</span><div class="a-cs">{(Object.entries(KIND) as [SecKind, string][]).map(([k, n]) => <button type="button" class="a-ch" key={k} onClick={() => inStep((y) => y.push(section(k, n, 'ftg'.includes(k) ? [field(k === 't' ? 'Стовпець 1' : 'Поле 1')] : [], k === 'f' ? 1 : 0, k === 'd' ? 'Придатний, Брак' : '')))}>+ {n}</button>)}</div></div>
      </div>
    </>
  );

  return (
    <div class="b" data-w={min ? 'min' : view === '1' ? 'wide' : 'std'}>
      <div class="a-hd"><div class="a-tt"><div><h1>{form.isNew ? 'Новий шаблон' : `Редагувати ${f.name || 'шаблон'}`}</h1><p>{form.auto ? 'Чернетка' : `Після збереження буде редакція ${(f.rev ?? 1) + 1}. Наявні протоколи не зміняться.`}</p></div></div>
        <div class="a-tb" role="group" aria-label="Частини шаблону">{tabs.map((n, i) => <button type="button" key={n} class={i === 3 ? 'b-nar' : ''} aria-current={tab === i} onClick={() => setTab(i)}>{n}</button>)}</div></div>
      <div class="b-t">
        <div class="b-g" data-hide={tab === 3 ? 'yes' : 'no'}>
          {editor}
          {bad.length > 0 && <div class="n-note" role="alert"><p>Виправте перед збереженням:</p><ul class="x-miss">{bad.slice(0, 12).map((p) => <li key={p.text}><Link onClick={() => { setTab(p.step === undefined ? 0 : 2); if (p.step !== undefined) setAt(p.step); setOpen(p.field ?? ''); }}>{p.text}</Link></li>)}</ul></div>}
        </div>
        <div class="b-g b-pv" data-hide={tab === 3 ? 'no' : 'yes'}><div class="b-in2">
          <div class="b-ph0"><div><strong>Перегляд</strong><span>{view === '1' ? 'Надрукований бланк' : 'Форма заповнення'}</span></div>
            <button type="button" class="b-i b-hide" aria-label={min ? 'Показати перегляд' : 'Сховати перегляд'} aria-expanded={!min} onClick={() => setMin(!min)}><Icon d="M5.59,7.41L7,6L13,12L7,18L5.59,16.59L10.17,12L5.59,7.41M11.59,7.41L13,6L19,12L13,18L11.59,16.59L16.17,12L11.59,7.41Z" /></button>
            <Chips label="Перегляд" value={view} opts={opts(['Форма', 'Аркуш A4'])} onPick={setView} /></div>
          {view === '0' ? <div class="x-pv a-two"><Preview f={f} at={si} onStep={toStep} /></div> : <div class="b-w"><Sheet blank title={f.name || 'Протокол'} f={{ ...f, ...(b.look === 2 ? { 'rep.a': 1 } : {}) }} /></div>}
        </div></div>
      </div>
      <Bar form={form} go={form.auto ? 'Зберегти шаблон' : 'Зберегти редакцію'} onSave={() => void save()} onQuit={() => { if (!form.auto) form.drop(); back('/settings/tpls'); }} />
      {past.current.list.length > 0 && <div class="x-undo"><Link onClick={undo}>Скасувати зміну</Link></div>}
    </div>
  );
}

export function TemplatePage({ id }: { id: string }) {
  const v = useStore();
  const r = get('tpl', id);
  const a = useActions(r, true);
  if (!r) return <Missing />;
  const b = r.f.body as Body;
  const copy = async () => {
    const to = newPath('tpl');
    await put0('tpl', to.split('/')[2], { ...Object.fromEntries(Object.entries(r.f).filter(([, x]) => x != null)), name: `${r.f.name}, копія`, rev: 1, draft: true, at: Date.now() });
    go(to);
  };
  return (
    <>
      <Head title={card(r).title} sub={`${workName(r.f.kind)}, ${r.f.type ? typeName(r.f.type) : 'усі типи виробів'}. Редакція ${r.f.rev ?? 1}`} below={a.notice}>
        <Chip s={card(r).state} />{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}<Menu label="Інші дії" items={[{ name: 'Створити копію', go: () => void copy() }, ...a.menu]} />
      </Head>
      <div class="a-two"><div class="a-g">
        {b.steps.map((s, i) => <Sec key={s.id} title={`${i + 1}. ${s.t}`}><div class="a-box">{s.s.map((x) => <div class="a-kv" key={x.id}><span>{x.t}{x.who && ` (${typeName(x.who)})`}</span><strong>{x.f.length ? x.f.map((y) => y.n).join(', ') : KIND[x.k]}</strong></div>)}</div></Sec>)}
      </div><div class="a-g"><LinkBox f={r.f} set={() => {}} fixed /><History r={r} v={v} /></div></div>
    </>
  );
}
