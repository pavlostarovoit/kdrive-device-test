/** Протокол лише для читання: записи на екрані й документ A4 для друку. */
import { org, type Rec } from './store.ts';
import { day, drawing, revision, usesOf, protoName, protoState, sections, SUBJECT, subjectKind, subjectOf, type Subject, titleOf, typeName, when, workName, type DocSec } from './domain.ts';
import { find } from './store.ts';
import { Fragment } from 'preact';
import { grouped, type Body, type Fields } from './model.ts';
import { PhotoButton } from './gallery.tsx';
import { Full } from './ui.tsx';

const SIGNS = [['filled', 'Заповнив(-ла)'], ['checked', 'Перевірив(-ла)'], ['approved', 'Затвердив(-ла)']] as const;
export const signs = (f: Fields): { name: string; who: string; at: string; id: string }[] =>
  SIGNS.map(([k, name]) => ({ name, who: f[`sign.${k}`]?.name ?? '', at: f[`sign.${k}`] ? when(f[`sign.${k}`].at) : '', id: f[`sign.${k}`]?.by ?? '' }));

const Table = ({ s }: { s: DocSec }) => (
  <table>
    <thead><tr>{s.table!.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{s.table!.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} class={c.bad ? 'n-e' : ''}>{c.text || '—'}{c.bad && ' (поза допуском)'}</td>)}</tr>)}{!s.table!.rows.length && <tr><td colSpan={s.table!.head.length}>Рядків немає</td></tr>}</tbody>
  </table>
);

const tieName = (id: string): string => {
  const r = find(id);
  return r ? [r.f.num, r.e === 'item' ? typeName(r.f.type) : r.f.name].filter(Boolean).join(', ') : 'ще не отримано';
};

/** `hit` — складник, креслення, матеріал або обладнання, з чиєї сторінки перейшли: його розділи виділено. */
export function Records({ f, hit }: { f: Fields; hit?: string }) {
  return (
    <div class="v">
      {grouped(sections(f)).map((g) => (
        <section class="v-c" key={g[0].id} data-hit={hit && g.some((s) => s.part === hit || s.with.includes(hit) || s.ties.includes(hit) || s.refs.some((x) => x.id === hit)) ? 'yes' : undefined}>
          <div class="v-h"><h2>{g[0].title}</h2></div>
          {g.map((s) => <Fragment key={s.id}>
          {s.sub && (s.table || s.photos || s.note !== undefined) && <h3 class="v-s">{s.sub}</h3>}
          {s.gap && <div class="v-k"><div data-w="12"><strong data-no="yes">{s.gap}</strong></div></div>}
          {s.cells && <div class="v-k">{s.cells.map((c) => <div key={c.path} data-w="12">{(c.name || c.note) && <span>{[c.name, c.note].filter(Boolean).join(', ')}</span>}<strong class={c.bad ? 'n-e' : ''} data-no={c.value ? undefined : 'yes'}>{c.value || 'Не заповнено'}{c.bad && ' (поза межами)'}</strong></div>)}</div>}
          {s.table && <div class="v-o"><Table s={s} /></div>}
          {s.opts && <div class="v-k"><div data-w="12">{s.sub && <span>{s.sub}</span>}<strong data-no={s.opts.some((o) => o.on) ? undefined : 'yes'}>{s.opts.find((o) => o.on)?.name ?? 'Не вибрано'}</strong></div></div>}
          {s.note !== undefined && <p class="v-n x-pre">{s.note}</p>}
          {s.text !== undefined && <div class="v-k"><div data-w="12">{s.sub && <span>{s.sub}</span>}<strong data-no={s.text ? undefined : 'yes'} class="x-pre">{s.text || 'Не заповнено'}</strong></div></div>}
          {s.photos && (s.photos.length ? <div class="v-f">{s.photos.map((p, i) => <div key={p.n}><PhotoButton photos={s.photos!} i={i}><Full p={p} alt="" /></PhotoButton></div>)}</div> : <div class="v-k"><div data-w="12"><strong data-no="yes">Фото немає</strong></div></div>)}
          {s.ties.length > 0 && <p class="v-n">{s.ties.length > 1 ? 'Прив\'язано до записів' : 'Прив\'язано до запису'}: {s.ties.map(tieName).join('; ')}</p>}
          </Fragment>)}
        </section>
      ))}
    </div>
  );
}

/** Аркуш A4. `blank` — бланк шаблону без номера й підписів. */
/** Заголовок таблиці прив'язаних записів за тим, що в ній є. */
function usesTitle(uses: Rec[]): string {
  const has = (e: string) => uses.some((u) => u.e === e);
  const both = has('lot') || has('tool');
  const names = [has('draw') && 'креслення', both && 'матеріали', both && 'обладнання', has('item') && 'вироби'].filter((x): x is string => !!x);
  const text = names.join(', ').replace(/, ([^,]*)$/, ' й $1');
  return text[0].toUpperCase() + text.slice(1);
}

export function Sheet({ r, f, blank, title }: { r?: Rec; f: Fields; blank?: boolean; title: string }) {
  const b = f.body as Body | undefined;
  const item = subjectOf(f);
  const kind = item ? item.e as Subject : subjectKind(f.type);
  const thing = kind !== 'item';
  const o = org();
  const st = r && protoState(r);
  const no = (i: number) => String(i + 1).padStart(2, '0');
  const all = grouped(sections(f, blank).filter((s) => !s.gap || blank));
  const uses = usesOf(f).map(find).filter((x): x is Rec => !!x);
  return (
    <article class="d" data-d={b?.tight ? 'yes' : undefined}>
      <header class="d-t">
        <div>{o.logo && <img class="d-l" src={o.logo.t} alt="" />}<div><h1>{title}</h1><p>{[o.company, workName(f.kind), r && f.name && f.tplName].filter(Boolean).join(', ')}</p></div></div>
        <div class="d-r">{st && <b data-t={st.tone || undefined}>{st.text}</b>}<span>{r ? protoName(r) : 'Протокол №'}</span><span>{r ? day(f.at) : 'Дата'}</span></div>
      </header>
      <section class="d-s"><div class="d-b">
        <div data-w="4"><span>{SUBJECT[kind].one}</span><strong>{item ? titleOf(item) : ''}</strong></div>
        <div data-w="4"><span>{thing ? 'Назва' : 'Тип'}</span><strong>{thing ? item?.f.name : typeName(item ? item.f.type : f.type)}</strong></div>
        <div data-w="4"><span>{{ item: 'Креслення, ревізія', draw: 'Ревізія', lot: 'Партія', tool: 'Заводський №' }[kind]}</span><strong>{item && (kind === 'item' ? [drawing(item), revision(item)] : [item.f.batch, item.f.serial, item.f.rev]).filter(Boolean).join(', ')}</strong></div>
        {r && f.note && <div data-w="12"><span>Опис</span><strong class="x-pre">{f.note}</strong></div>}
      </div></section>
      {all.map((g, i) => (
        <section class="d-s" key={g[0].id}>
          <h2>{no(i)} {g[0].title}</h2>
          {g.map((s) => <Fragment key={s.id}>
          {s.sub && <h3>{s.sub}</h3>}
          {s.cells && <div class="d-b">{s.cells.map((c) => <div key={c.path} data-w={s.cols === 1 ? 12 : s.cols === 3 ? 4 : 6}>{(c.name || c.note) && <span>{[c.name, c.note].filter(Boolean).join(', ')}</span>}<strong class={c.bad ? 'n-e' : ''}>{c.value}{c.bad && ' (поза межами)'}</strong></div>)}</div>}
          {s.table && <div class="d-x"><Table s={blank && !s.table.rows.length ? { ...s, table: { ...s.table, rows: [1, 2, 3].map(() => s.table!.head.map(() => ({ text: ' ', bad: false }))) } } : s} /></div>}
          {s.opts && <div class="d-o">{s.opts.map((x) => <span key={x.name} data-on={x.on ? 'yes' : undefined}>{x.name}</span>)}</div>}
          {s.note !== undefined && <p class="d-ref x-pre">{s.note}</p>}
          {s.text !== undefined && <div class="d-n x-pre">{s.text}</div>}
          {s.photos && <div class="d-i" data-n={s.cols}>{s.photos.length ? s.photos.map((p, j) => <figure key={p.n}><PhotoButton photos={s.photos!} i={j}><Full p={p} alt="" /></PhotoButton><figcaption>Фото {j + 1}</figcaption></figure>) : Array.from({ length: blank ? s.cols : 0 }, (_, j) => <figure key={j}><i /><figcaption>Фото {j + 1}</figcaption></figure>)}{!blank && !s.photos.length && <span>Фото немає</span>}</div>}
          {s.ties.length > 0 && <p class="d-ref">{s.ties.length > 1 ? 'Прив\'язано до записів' : 'Прив\'язано до запису'}: {s.ties.map(tieName).join('; ')}</p>}
          </Fragment>)}
        </section>
      ))}
      {uses.length > 0 && <section class="d-s"><h2>{no(all.length)} {usesTitle(uses)}</h2><div class="d-x"><table><thead><tr><th>Номер</th><th>Назва</th><th>{uses.some((u) => u.e === 'draw') ? 'Партія, заводський № або ревізія' : 'Партія або заводський №'}</th></tr></thead><tbody>{uses.map((u) => <tr key={u.id}><td>{u.f.num}</td><td>{u.f.name}</td><td>{u.f.batch ?? u.f.serial ?? (u.e === 'draw' ? u.f.rev : '')}</td></tr>)}</tbody></table></div></section>}
      {b?.sign && <section class="d-s d-g"><h2>{no(all.length + (uses.length ? 1 : 0))} Підписи</h2><div class="d-b">{signs(f).map((s) => <div key={s.name} data-w="4"><span>{s.name}</span><strong>{s.who || ' '}</strong><span>{s.at || ' '}</span></div>)}</div></section>}
      <footer class="d-e"><span>{r ? protoName(r) : title}</span><span>Редакція шаблону {f.tplRev ?? f.rev ?? 1}</span></footer>
    </article>
  );
}
