/** Протокол лише для читання: записи на екрані й документ A4 для друку. */
import { org, type Rec } from './store.ts';
import { edition, signName, day, drawing, filledOnly, revision, protoName, protoState, sections, SUBJECT, subjectKind, subjectOf, type Subject, titleOf, typeName, when, workName, type DocSec } from './domain.ts';
import { find } from './store.ts';
import { Fragment, type ComponentChildren } from 'preact';
import { grouped, pageAt, pagesOf, type Body, type Fields } from './model.ts';
import { PhotoButton } from './gallery.tsx';
import { Scale, TablePlots } from './viz.tsx';
import { Empty, Full, linkOf, To } from './ui.tsx';
import { idsOf, MainCells, MainPhotos, near, UsedCards, usedOf, UsedSheet, type Used } from './used.tsx';
import { ExtList, extOf } from './external.tsx';

const SIGNS = [['filled', 'Заповнив(-ла)'], ['checked', 'Перевірив(-ла)'], ['approved', 'Затвердив(-ла)']] as const;
export const signs = (f: Fields): { name: string; who: string; at: string; id: string }[] =>
  SIGNS.map(([k, name]) => ({ name, who: signName(f[`sign.${k}`]), at: f[`sign.${k}`] ? when(f[`sign.${k}`].at) : '', id: f[`sign.${k}`]?.by ?? '' }));

const Ties = ({ ids }: { ids: string[] }) => <>{ids.length > 1 ? 'Прив\'язано до записів' : 'Прив\'язано до запису'}: {ids.map((id, i) => <Fragment key={id}>{i > 0 && '; '}<To id={id}>{tieName(id)}</To></Fragment>)}</>;

const Table = ({ s }: { s: DocSec }) => (
  <table>
    <thead><tr>{s.table!.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{s.table!.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} class={c.bad ? 'n-e' : ''}><To id={c.ref}>{c.text || '—'}</To>{c.bad && ' (поза допуском)'}</td>)}</tr>)}{!s.table!.rows.length && <tr><td colSpan={s.table!.head.length}>Рядків немає</td></tr>}</tbody>
  </table>
);

const tieName = (id: string): string => {
  const r = find(id);
  return r ? [r.f.num, r.e === 'item' ? typeName(r.f.type) : r.f.name].filter(Boolean).join(', ') : 'ще не отримано';
};

/** `hit` — складник, креслення, матеріал або обладнання, з чиєї сторінки перейшли: його розділи виділено. */
const hits = (s: DocSec, id: string): boolean => s.part === id || s.with.includes(id) || s.ties.includes(id) || s.refs.some((x) => x.id === id);
/** Вкладки протоколу: ті самі кроки, що й під час заповнення, крім порожніх. `hit` — запис, якого вкладка стосується. */
export function stepsIn(f: Fields, hit = ''): { at: number; name: string; hit: boolean }[] {
  if (!f.body) return [];
  const body = f.body as Body;
  const secs = filledOnly(sections(f));
  return pagesOf(body).map((name, at) => ({ name, at, own: secs.filter((s) => pageAt(body, s.index) === at) })).filter((x) => x.own.length)
    .map(({ name, at, own }) => ({ at, name, hit: !!hit && own.some((s) => hits(s, hit)) }));
}
/** Дані записів, на яких тримається протокол, якими вони були під час заповнення. */
export function Basis({ f }: { f: Fields }) {
  const u = usedOf(f, filledOnly(sections(f)).flatMap(idsOf));
  return u.list.length > 0 && <div class="v v-all"><p class="r-t">{u.note}</p><UsedCards u={u} top /><UsedCards u={u} /></div>;
}
export function Records({ f, at, hit }: { f: Fields; at: number; hit?: string }) {
  const all = grouped(filledOnly(sections(f)).filter((s) => pageAt(f.body as Body, s.index) === at));
  const u = usedOf(f, all.flat().flatMap(idsOf));
  return (
    <div class="v">
      {!all.length && <Empty>Ще нічого не заповнено</Empty>}
      {all.map((g) => {
        const once = new Set<string>();
        const about = near(u, [g[0].part, ...g[0].with], once);
        return (
        <section class="v-c" key={g[0].id} data-hit={hit && g.some((s) => hits(s, hit)) ? 'yes' : undefined}>
          <div class="v-h"><h2>{g[0].title}</h2></div>
          {about && <div class="r-s">{about}</div>}
          {g.map((s) => <Fragment key={s.id}>
          {s.sub && (s.table || s.photos || s.note !== undefined) && <h3 class="v-s">{s.sub}</h3>}
          {s.cells && <div class="v-k">{s.cells.map((c) => <div key={c.path} data-w="12" class={c.ref ? 'r-f' : ''}><div>{(c.name || c.note) && <span>{[c.name, c.note].filter(Boolean).join(', ')}</span>}<strong class={c.bad ? 'n-e' : ''}><To id={c.ref}>{c.value}</To>{c.bad && ' (поза межами)'}</strong></div>{c.n?.x != null && <Scale n={c.n} />}{near(u, [c.ref], once, true)}</div>)}</div>}
          {s.table && <><div class="v-o"><Table s={s} /></div><TablePlots s={s} />{s.refs.length > 0 && <div class="r-s">{near(u, s.refs.map((x) => x.id), once)}</div>}</>}
          {s.opts && <div class="v-k"><div data-w="12">{s.sub && <span>{s.sub}</span>}<strong>{s.opts.find((o) => o.on)?.name}</strong></div></div>}
          {s.note !== undefined && <p class="v-n x-pre">{s.note}</p>}
          {s.text !== undefined && <div class="v-k"><div data-w="12">{s.sub && <span>{s.sub}</span>}<strong class="x-pre">{s.text}</strong></div></div>}
          {s.photos && <div class="v-f">{s.photos.map((p, i) => <div key={p.n}><PhotoButton photos={s.photos!} i={i}><Full p={p} alt="" /></PhotoButton></div>)}</div>}
          {s.ties.length > 0 && <div class="r-s"><p><Ties ids={s.ties} /></p>{near(u, s.ties, once, s.ties.length < 2)}</div>}
          </Fragment>)}
        </section>
        );
      })}
    </div>
  );
}

/** Рядок аркуша: назва ліворуч, значення праворуч. */
const Pair = ({ name, note, children }: { name?: string; note?: string; children: ComponentChildren }) => (
  <div class="d-p" data-solo={!name && !note ? 'yes' : undefined}>{(name || note) && <span>{name}{note && <small>{note}</small>}</span>}<div>{children}</div></div>
);
const Value = ({ c }: { c: NonNullable<DocSec['cells']>[number] }) => <strong class={c.bad ? 'n-e' : ''}><To id={c.ref}>{c.value}</To>{c.bad && ' (поза межами)'}</strong>;

/** Секція на аркуші: назва в лівому стовпці, поля в правому. Широкі таблиці й фото займають увесь рядок. */
function Block({ g, no, u, blank }: { g: DocSec[]; no: string; u: Used; blank?: boolean }) {
  const once = new Set<string>();
  const [first] = g;
  const about = [first.part, ...first.with].filter(Boolean);
  const wide = g.some((s) => s.photos || (s.table?.head.length ?? 0) > 3);
  return (
    <div class="d-k" data-wide={wide ? 'yes' : undefined}>
      <div class="d-h"><h3><i>{no}</i>{about.length || first.gap ? first.head || first.title : first.title}</h3>
        {about.length > 0 && <p>{typeName(first.who)} {about.map((id, i) => <Fragment key={id}>{i > 0 && ', '}<To id={id}>{find(id) ? titleOf(find(id)!) : 'ще не отримано'}</To></Fragment>)}</p>}
        {!about.length && first.gap && <p>{typeName(first.who)}</p>}</div>
      <div class="d-v">
        {near(u, about, once)}
        {g.map((s) => (
          <Fragment key={s.id}>
            {s.sub && (s.table || s.photos || s.note !== undefined) && <h4>{s.sub}</h4>}
            {s.cells?.map((c, i, a) => {
              if (!c.of) return <Pair key={c.path} name={c.name} note={c.note}><Value c={c} />{near(u, [c.ref], once, true)}</Pair>;
              if (a[i - 1]?.of?.id === c.of.id) return null;
              // Вводи одного поля стоять поруч в одному рядку.
              return <Pair key={c.path} name={c.of.name} note={c.note}><div class="d-m">{a.filter((x) => x.of?.id === c.of!.id).map((x) => <div key={x.path}><span>{x.of!.input}</span><Value c={x} /></div>)}</div>{near(u, a.filter((x) => x.of?.id === c.of!.id).map((x) => x.ref), once)}</Pair>;
            })}
            {s.table && <div class="d-x"><Table s={blank && !s.table.rows.length ? { ...s, table: { ...s.table, rows: [1, 2, 3].map(() => s.table!.head.map(() => ({ text: ' ', bad: false }))) } } : s} /></div>}
            {s.table && near(u, s.refs.map((x) => x.id), once)}
            {s.opts && <Pair name={s.sub}>{blank ? <div class="d-o">{s.opts.map((x) => <span key={x.name}>{x.name}</span>)}</div> : <strong>{s.opts.find((x) => x.on)?.name}</strong>}</Pair>}
            {s.note !== undefined && <p class="d-ref x-pre">{s.note}</p>}
            {s.text !== undefined && <Pair name={s.sub}><div class="d-n x-pre">{s.text}</div></Pair>}
            {s.photos && <div class="d-i" data-n={s.cols}>{s.photos.length ? s.photos.map((p, j) => <figure key={p.n}><PhotoButton photos={s.photos!} i={j}><Full p={p} alt="" /></PhotoButton><figcaption>Фото {j + 1}</figcaption></figure>) : Array.from({ length: blank ? s.cols : 0 }, (_, j) => <figure key={j}><i /><figcaption>Фото {j + 1}</figcaption></figure>)}</div>}
            {s.ties.length > 0 && <div class="d-ref"><p><Ties ids={s.ties} /></p>{near(u, s.ties, once, s.ties.length < 2)}</div>}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** Водяний знак: текст, а не тло, бо тло браузери типово не друкують. У друку стоїть на кожній сторінці. Зайве обрізає край аркуша. */
const Mark = ({ n = 80 }: { n?: number }) => <div class="d-wm" aria-hidden="true">{Array.from({ length: n }, (_, i) => <div key={i}><span>КОНФІДЕНЦІЙНО<br />CONFIDENTIAL</span></div>)}</div>;

/** Аркуш A4. `blank` — бланк шаблону без номера й підписів. */
export function Sheet({ r, f, blank, title, marks, anon, children }: { r?: Rec; f: Fields; blank?: boolean; title: string; /** Скільки позначок потрібно на всю довжину. */ marks?: number; /** Без назви й логотипа компанії. */ anon?: boolean; /** Додатки після документа. */ children?: ComponentChildren }) {
  const b = f.body as Body | undefined;
  const item = subjectOf(f);
  const kind = item ? item.e as Subject : subjectKind(f.type);
  const thing = kind !== 'item';
  const o = anon ? {} as Fields : org();
  const st = r && protoState(r);
  const steps: { index: number; secs: DocSec[][] }[] = [];
  const groups = grouped(blank ? sections(f, true) : filledOnly(sections(f)));
  const u = usedOf(f, groups.flat().flatMap(idsOf));
  for (const g of groups) {
    if (steps.at(-1)?.index !== g[0].index) steps.push({ index: g[0].index, secs: [] });
    steps.at(-1)!.secs.push(g);
  }
  const about: [string, string | undefined][] = [
    [SUBJECT[kind].one, item ? titleOf(item) : ''],
    [thing ? 'Назва' : 'Тип', thing ? item?.f.name : typeName(item ? item.f.type : f.type)],
    [{ item: 'Креслення, ревізія', draw: 'Ревізія', lot: 'Партія', tool: 'Заводський №' }[kind], item ? (kind === 'item' ? [drawing(item), revision(item)] : [item.f.batch, item.f.serial, item.f.rev]).filter(Boolean).join(', ') : ''],
  ];
  // Номер протоколу на аркуші веде до нього в застосунку, також із PDF.
  const name = r ? <a href={linkOf(r).replace('#', '?a4#')} onClick={(e) => e.preventDefault()}>{protoName(r)}</a> : null;
  const ext = extOf(f).length;
  return (
    <article class="d" data-blank={blank ? 'yes' : undefined} data-d={b?.tight ? 'yes' : undefined}>
      <Mark n={marks} />
      <header class="d-t">
        <div>{o.logo && <img class="d-l" src={o.logo.t} alt="" />}<div><h1>{title}</h1><p>{[o.company, workName(f.kind), r && f.name && f.tplName].filter(Boolean).join(', ')}</p></div></div>
        <div class="d-r">{st && <b data-t={st.tone || undefined}>{st.text}</b>}<span>{name ?? 'Протокол №'}</span><span>{r ? day(f.at) : 'Дата'}</span></div>
      </header>
      <section class="d-s"><div class="d-b">
        {about.filter(([, v]) => blank || v).map(([n, v]) => <div key={n} data-w="4"><span>{n}</span><strong><To id={n === SUBJECT[kind].one ? item?.id : ''}>{v}</To></strong></div>)}
        <MainCells u={u} />
        {r && f.note && <div data-w="12"><span>Опис протоколу</span><strong class="x-pre">{f.note}</strong></div>}
      </div><MainPhotos u={u} /></section>
      {steps.map((st, i) => (
        <section class="d-s" key={st.index}>
          {steps.length > 1 && <h2>{i + 1}. {b?.steps[st.index]?.t || `Крок ${i + 1}`}</h2>}
          <div class="d-q">{st.secs.map((g, j) => <Block key={g[0].id} g={g} no={steps.length > 1 ? `${i + 1}.${j + 1}` : `${j + 1}`} u={u} blank={blank} />)}</div>
        </section>
      ))}
      <UsedSheet u={u} />
      {ext > 0 && <section class="d-s"><h2>Зовнішні документи</h2><ExtList f={f} annex={!!children} /></section>}
      {!blank && u.list.length > 0 && <p class="d-ref">{u.note}</p>}
      {b?.sign && <section class="d-s d-g"><h2>Підписи</h2><div class="d-b">{signs(f).map((s) => <div key={s.name} data-w="4"><span>{s.name}</span><strong>{s.who || ' '}</strong><span>{s.at || ' '}</span></div>)}</div></section>}
      <footer class="d-e"><span>{name ?? title}{edition(f) && `, ${edition(f)}`}</span><span>Редакція шаблону {f.tplRev ?? f.rev ?? 1}</span></footer>
      {children}
    </article>
  );
}
