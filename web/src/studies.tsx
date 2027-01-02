/** Дослідження: серія протоколів зі спільною метою й висновком. Протоколи лишаються самостійними, зв'язок записано в дослідженні. */
import { useEffect, useState } from 'preact/hooks';
import { Comments } from './comments.tsx';
import { card, date, day, numberTaken, protosIn, sections, studiesWith, studyCount, subjectOf, titleOf } from './domain.ts';
import { TAB_ICON } from './icons.ts';
import { showNum, type Fields } from './model.ts';
import { Who } from './person.tsx';
import { History, Missing, useActions, useNumber } from './records.tsx';
import { all, every, freeNumber, get, guest, me, save, useStore, type Rec } from './store.ts';
import { Ask, back, Bar, Btn, Chip, Chips, CopyLink, Empty, go, Head, ICONS, Kv, Link, Menu, Modal, newPath, pathOf, Picker, RecRow, Sec, Select, signer, Tabs, Text, useForm } from './ui.tsx';
import { Nothing, numbers, off, Plot, tailOf, type Dot } from './viz.tsx';
import { wall } from './time.ts';

const linkKey = (p: string): string => `pr.${p}`;
export const addTo = (study: string, p: Rec): Promise<void> => save('study', study, { [linkKey(p.id)]: Date.now() });
/** Прибирає і сам протокол, і його попередні редакції: у дослідженні могла лишитися прив'язка до будь-якої з них. */
const dropFrom = (s: Rec, p: Rec): void => {
  const f: Fields = {};
  for (let x: Rec | null = p, i = 0; x && i < 99; i++) { if (s.f[linkKey(x.id)]) f[linkKey(x.id)] = null; x = get('proto', x.f.prev ?? ''); }
  void save('study', s.id, f);
};
/** Новий протокол одразу потрапляє в серію: прив'язка з'являється разом із самим протоколом. */
export function useSeries(id: string, query: URLSearchParams): void {
  const to = query.get('study') ?? '';
  const p = get('proto', id);
  const s = get('study', to);
  const need = !!p && !!s && !s.f[linkKey(id)];
  useEffect(() => { if (need) void addTo(to, p!); }, [need]);
}

/** Поступ серії смугою; число поруч читається й без кольору. */
export const Progress = ({ r }: { r: Rec }) => {
  const n = studyCount(r);
  return <span class="y-pg"><span class="y-pb" aria-hidden="true">{([['ok', n.ok], ['mid', n.mid], ['work', n.work]] as const).map(([k, x]) => x > 0 && <i key={k} data-t={k} style={{ flexGrow: x }} />)}</span><span>{n.all ? `${n.ok} з ${n.all}` : 'немає'}</span></span>;
};

// ---- показники

interface Val { text: string; x: number; bad: boolean; many: number }
interface Metric { k: string; name: string; u: string; lo: number | null; hi: number | null; by: Map<string, Val> }
/** Ті самі поля в різних протоколах серії. Кілька замірів одного протоколу зведено в середнє. */
function metricsOf(list: Rec[]): Metric[] {
  const out = new Map<string, Metric>();
  for (const p of list) {
    if (p.f.draft) continue;
    const own = new Map<string, { name: string; u: string; lo: number | null; hi: number | null; xs: number[]; bad: boolean }>();
    for (const r of numbers(sections(p.f))) {
      const k = `${tailOf(r.k)} ${r.n.u ?? ''}`;
      const was = own.get(k);
      const bad = off(r.n.x!, [r.n.lo, r.n.hi]);
      own.set(k, was ? { ...was, xs: [...was.xs, r.n.x!], bad: was.bad || bad } : { name: r.name, u: r.n.u ?? '', lo: r.n.lo, hi: r.n.hi, xs: [r.n.x!], bad });
    }
    for (const [k, v] of own) {
      const m = out.get(k) ?? { k, name: v.name, u: v.u, lo: v.lo, hi: v.hi, by: new Map() };
      const x = mean(v.xs);
      m.by.set(p.id, { x, text: showNum(round(x, v.xs)), bad: v.bad, many: v.xs.length });
      // Діють межі останнього протоколу.
      out.set(k, { ...m, lo: v.lo, hi: v.hi });
    }
  }
  return [...out.values()];
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Середнє має на один знак більше, ніж самі заміри. */
const round = (x: number, xs: number[]): number => (xs.length < 2 ? x : Number(x.toFixed(Math.min(10, Math.max(...xs.map((y) => (String(y).split('.')[1] ?? '').length)) + 1))));
const bounds = (m: Metric): string => (m.lo != null && m.hi != null ? `від ${showNum(m.lo)} до ${showNum(m.hi)}` : m.lo != null ? `не менше ${showNum(m.lo)}` : m.hi != null ? `не більше ${showNum(m.hi)}` : '');

const Results = ({ list }: { list: Rec[] }) => {
  const [at, set] = useState('');
  const done = list.filter((p) => !p.f.draft);
  const all1 = metricsOf(list);
  // Спершу те, що є в кількох протоколах: саме його можна порівняти.
  const shared = all1.filter((m) => m.by.size > 1);
  const use = shared.length ? shared : all1;
  const m = use.find((x) => x.k === at) ?? use[0];
  if (!m) return <div class="a-box"><Nothing art="doc" title="Порівнювати ще нічого" text="Результати з'являться, щойно в серії буде заповнений протокол із числовими полями." /></div>;
  const label = (x: Metric) => [x.name, x.u].filter(Boolean).join(', ');
  const dots: Dot[] = done.filter((p) => m.by.has(p.id)).map((p) => ({ y: m.by.get(p.id)!.x, at: `${titleOf(p)}${p.f.at ? `, ${day(p.f.at)}` : ''}` }));
  const cell = (x: Metric, f: (xs: number[]) => number) => { const xs = [...x.by.values()].map((v) => v.x); return showNum(round(f(xs), xs)); };
  return (
    <div class="a-g">
      <Sec title="Показник у серії"><div class="a-box a-pad">
        {use.length > 8 ? <label class="n-f"><span>Показник</span><Select label="Показник" value={m.k} opts={use.map((x) => ({ v: x.k, name: label(x) }))} onPick={set} /></label>
          : <Chips label="Показник" value={m.k} opts={use.map((x) => ({ v: x.k, name: x.name }))} onPick={set} />}
        {dots.length > 1 ? <Plot key={m.k} name={m.name} unit={m.u} lo={m.lo} hi={m.hi} dots={dots} /> : <p>Графік з'явиться, коли цей показник буде щонайменше у двох протоколах.</p>}
        {bounds(m) && <p>Допустимо: {bounds(m)}{m.u && ` ${m.u}`}</p>}
      </div></Sec>
      <div class="a-box x-scroll"><table class="a-t y-t">
        <thead><tr><th scope="col">Протокол</th><th scope="col">Для чого</th>{use.map((x) => <th scope="col" key={x.k} class="y-n">{label(x)}</th>)}</tr></thead>
        <tbody>
          {list.map((p) => <tr key={p.id}><th scope="row"><button type="button" class="a-lk" onClick={() => go(pathOf(p))}>{titleOf(p)}</button></th><td>{subjectOf(p.f) ? titleOf(subjectOf(p.f)!) : ''}</td>
            {use.map((x) => { const v = x.by.get(p.id); return <td key={x.k} class="y-n">{v ? <><span data-bad={v.bad ? 'bad' : undefined}>{v.text}</span>{v.many > 1 && <small>з {v.many}</small>}</> : <span class="y-no">{p.f.draft ? 'ще немає' : '—'}</span>}</td>; })}</tr>)}
          {use.some((x) => x.by.size > 1) && ([['Середнє', mean], ['Найменше', (xs: number[]) => Math.min(...xs)], ['Найбільше', (xs: number[]) => Math.max(...xs)]] as [string, (xs: number[]) => number][]).map(([n, f]) => <tr class="y-sum" key={n}><th scope="row">{n}</th><td />{use.map((x) => <td key={x.k} class="y-n">{x.by.size > 1 ? cell(x, f) : ''}</td>)}</tr>)}
        </tbody></table></div>
      <p>Червоним позначено значення поза межами. «З 3» означає, що показано середнє з трьох замірів одного протоколу.</p>
    </div>
  );
};

// ---- сторінка

const TAB: [string, string, string][] = [['', 'Огляд', TAB_ICON.sum], ['protos', 'Протоколи', ICONS.protos], ['data', 'Результати', ICONS.cmp], ['log', 'Історія', ICONS.history]];
export function StudyPage({ id, tab }: { id: string; tab: string }) {
  const v = useStore();
  const r = get('study', id);
  const a = useActions(r, true);
  const [ask, setAsk] = useState<'' | 'pick' | 'end' | 'done'>('');
  const [text, setText] = useState('');
  if (!r) return <Missing />;
  const list = protosIn(r);
  const n = studyCount(r);
  const at = TAB.some(([k]) => k === tab) ? tab : '';
  const may = !r.deleted && !r.f.archived && !r.f.draft && !guest();
  const open = may && !r.f.done;
  const ready = n.all > 0 && n.ok === n.all;
  const end = (r.f.end ?? '') as string;
  const wrong = metricsOf(list).flatMap((m) => list.filter((p) => m.by.get(p.id)?.bad).map((p) => ({ p, m, v: m.by.get(p.id)! })));
  const no = () => setAsk('');
  const write = () => { setText(end); setAsk('end'); };
  const why = !n.all ? 'У серії ще немає протоколів.' : !ready ? `Ще не затверджено: ${n.all - n.ok} з ${n.all}.` : !end ? 'Спершу напишіть висновок.' : '';
  return (
    <>
      <Head title={titleOf(r)} sub={r.f.name} below={<>{a.notice}<Tabs label="Розділи дослідження" base={pathOf(r).slice(1)} at={at} tabs={TAB.map(([k, name, icon]) => [k, name, k === 'protos' ? list.length : 0, 'calm', icon])} /></>}>
        <Chip s={card(r).state} />{open && !why && <Btn onClick={() => setAsk('done')}>Завершити дослідження</Btn>}{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}{!r.deleted && <CopyLink r={r} />}
        <Menu label="Інші дії" items={[...(may && r.f.done ? [{ name: 'Повернути в роботу', go: () => void save('study', id, { done: false, 'sign.done': null }) }] : []), ...a.menu]} />
      </Head>
      {at === 'log' ? <div class="a-td a-one"><History r={r} v={v} /></div>
        : at === 'data' ? <div class="a-td"><Results list={list} /></div>
        : at === 'protos' ? (
          <div class="a-td a-one">
            {open && <div class="a-cs"><Btn second onClick={() => setAsk('pick')}>Додати наявний</Btn><Btn second onClick={() => go(newPath('proto', `?study=${id}`))}>+ Новий протокол у серію</Btn></div>}
            <div class="a-box">{list.map((p) => <RecRow key={p.id} r={p} onClick={() => go(pathOf(p, p.f.draft && !p.f.back ? '/edit' : ''))} action={open && <Link label={`Прибрати ${titleOf(p)} з дослідження`} onClick={() => dropFrom(r, p)}>Прибрати</Link>} />)}
              {!list.length && <Nothing art="doc" title="Протоколів у серії ще немає" text={open ? 'Додайте наявний протокол або почніть новий.' : undefined} />}</div>
            {open && list.length > 0 && <p>«Прибрати» лише відв'язує: протокол лишається в «Протоколах» зі своїми підписами.</p>}
          </div>
        ) : (
          <div class="a-two">
            <div class="a-g">
              <Sec title="Мета"><div class="a-box a-pad">{r.f.goal ? <p class="x-pre">{r.f.goal}</p> : <p class="y-no">Мету ще не записано.</p>}</div></Sec>
              <Sec title="Висновок" action={open && end && <Link onClick={write}>Змінити</Link>}><div class="a-box a-pad">
                {end ? <p class="x-pre">{end}</p> : open ? <div class="a-cs"><Btn second onClick={write}>Написати висновок</Btn></div> : <p class="y-no">Висновку ще немає.</p>}
                {r.f.done ? <p class="y-dn">Завершив(-ла) <Who id={r.f['sign.done']?.by ?? ''} />, {day(r.f['sign.done']?.at)}</p> : open && why && <p class="y-no">Завершити поки не можна. {why}</p>}
              </div></Sec>
              {wrong.length > 0 && <Sec title="Поза межами"><div class="a-box">{wrong.map(({ p, m, v: x }) => <div class="a-kv" key={p.id + m.k}><span><Link onClick={() => go(pathOf(p))}>{titleOf(p)}</Link></span><strong>{m.name}: <span data-bad="bad">{x.text}{m.u && ` ${m.u}`}</span>{x.many > 1 && ' (середнє)'}{bounds(m) && `, допустимо ${bounds(m)}`}</strong></div>)}</div></Sec>}
            </div>
            <div class="a-g">
              <Sec title="Поступ серії"><div class="a-box a-pad">
                <strong class="y-big">{n.all ? `${n.ok} з ${n.all} затверджено` : 'Протоколів ще немає'}</strong>
                {n.all > 0 && <Progress r={r} />}
                {n.all > 0 && <dl class="y-dl">{([['ok', 'Затверджено', n.ok], ['mid', 'На підписах', n.mid], ['work', 'Заповнюється', n.work]] as const).map(([k, name, x]) => <div key={k}><dt><i data-t={k} />{name}</dt><dd>{x}</dd></div>)}</dl>}
                {n.off > 0 && <p>Скасовані протоколи до поступу не входять: {n.off}.</p>}
              </div></Sec>
              <Sec title="Дані"><Kv rows={[['Відповідає', r.f.lead && <Who id={r.f.lead} />], ['Почато', r.f.start && date(r.f.start)]]} /></Sec>
            </div>
          </div>
        )}
      {at === '' && <Comments key={r.id} r={r} />}
      {ask === 'pick' && <Modal title="Додати протокол у серію" onClose={no}><div class="a-g"><Picker label="Протоколи" from={all('proto').filter((p) => p.f.body && !p.f.archived && !['replaced', 'cancelled'].includes(p.f.state) && !list.includes(p)).sort((x, y) => (y.f.at ?? 0) - (x.f.at ?? 0))} onPick={(p) => void addTo(id, p)} empty="Протоколів для вибору немає." /><div class="a-cs" data-no><Btn onClick={no}>Готово</Btn></div></div></Modal>}
      {ask === 'end' && <Modal title="Висновок дослідження" onClose={no}><div class="a-g"><Text name="Висновок" area value={text} onInput={setText} /><div class="a-cs" data-no><Btn off={!text.trim()} onClick={() => { no(); void save('study', id, { end: text.trim() }); }}>Зберегти</Btn><Btn second onClick={no}>Скасувати</Btn></div></div></Modal>}
      {ask === 'done' && <Ask title={`Завершити дослідження ${titleOf(r)}?`} text={`Висновок підпише ${me()?.f.name ?? 'поточна людина'}. Склад серії й висновок більше не змінюватимуться, доки дослідження не повернуть у роботу.`} yes="Підписати й завершити" no="Не завершувати" onNo={no} onYes={() => { no(); void save('study', id, { done: true, 'sign.done': signer() }); }} />}
    </>
  );
}

// ---- форма

export function StudyForm({ id, query }: { id: string; query: URLSearchParams }) {
  const v = useStore();
  const first = query.get('add') ?? '';
  const form = useForm('study', id, () => ({ num: freeNumber('study', '', id), name: '', goal: '', lead: me()?.id ?? '', start: wall().toISOString().slice(0, 10), ...(get('proto', first) && { [linkKey(first)]: Date.now() }) }), v);
  const { f, set } = form;
  const n = useNumber(form, 'study', id);
  const people = every('person').filter((p) => p.id === f.lead || (!p.deleted && !p.f.archived));
  const p = get('proto', first);
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>{form.isNew ? 'Нове дослідження' : `Редагувати ${f.num}`}</h1>{form.auto && !form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two"><div class="a-g"><Sec title="Дані"><div class="a-box a-pad">
        <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
        <Text name="Назва" value={f.name ?? ''} onInput={(x) => set('name', x)} />
        <Text name="Мета" opt area value={f.goal ?? ''} onInput={(x) => set('goal', x)} note="Що перевіряє серія і за якою ознакою її буде закінчено." />
        <label class="n-f"><span>Відповідає</span><Select label="Відповідає" value={f.lead ?? ''} opts={[{ v: '', name: 'Не вибрано' }, ...people.map((x) => ({ v: x.id, name: x.f.name }))]} onPick={(x) => set('lead', x)} /></label>
        <label class="n-f"><span>Почато</span><input type="date" value={f.start ?? ''} onInput={(e) => set('start', e.currentTarget.value)} /></label>
      </div></Sec></div>
      <div class="a-g"><Sec title="Протоколи серії"><div class="a-box">{p ? <RecRow r={p} /> : <Empty>{form.auto ? 'Протоколи додають після створення, на сторінці дослідження.' : 'Склад серії змінюють на сторінці дослідження.'}</Empty>}</div></Sec></div></div>
      <Bar form={form} go={form.auto ? 'Створити дослідження' : 'Зберегти зміни'} off={!f.num?.trim() ? 'Вкажіть номер.' : numberTaken({ e: 'study', id }, f.num) ? 'Такий номер уже є.' : !f.name?.trim() ? 'Вкажіть назву.' : ''} onSave={() => void form.finish().then((ok) => ok && go(pathOf({ e: 'study', id })))} onQuit={() => { if (!form.auto) form.drop(); back('/studies'); }} />
    </>
  );
}

// ---- з боку протоколу

/** Вибір дослідження для протоколу. Підписаний протокол не змінюється: прив'язку записано в дослідженні. */
export function ToStudy({ p, onClose }: { p: Rec; onClose: () => void }) {
  const list = all('study').filter((s) => !s.f.archived && !s.f.draft && !s.f.done && !protosIn(s).includes(p));
  return (
    <Modal title={`Додати ${titleOf(p)} до дослідження`} onClose={onClose}><div class="a-g">
      <Picker label="Дослідження" from={list} onPick={(s) => { onClose(); void addTo(s.id, p); }} empty="Відкритих досліджень, у яких цього протоколу немає, зараз немає." />
      <p>Протокол не змінюється: зв'язок записано в дослідженні.</p>
      <div class="a-cs" data-no><Btn second onClick={() => { onClose(); go(newPath('study', `?add=${p.id}`)); }}>+ Нове дослідження</Btn><Btn second onClick={onClose}>Скасувати</Btn></div>
    </div></Modal>
  );
}
export const InStudies = ({ p }: { p: Rec }) => { const list = studiesWith(p); return list.length ? <Sec title="Дослідження"><div class="a-box">{list.map((s) => <RecRow key={s.id} r={s} onClick={() => go(pathOf(s))} />)}</div></Sec> : null; };
