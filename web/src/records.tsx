/** Списки, сторінки й форми виробів, матеріалів, обладнання. */
import type * as preact from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { find, all, every, freeNumber, get, getLocal, setLocal, history, live, remove, restore, save, STD, isStd, useStore, type Rec } from './store.ts';
import {
  byOrder, card, ownFields, ownKey, ownShow, recTpls, subjectKind, subjectOf, thingState, day, deepParts, itemState, links, matches, mentions, numberTaken, usesOf, parentOf, partsOf, personName, protosOf, protosWith, titleOf,
  typeName, types, usedIn, works, workName,
  drawing, revision, THING,
} from './domain.ts';
import { cardFields, filled, isNumber, isThing, num, OWN, prefill, THINGS, KINDS, type Kind, type Thing, type Coded, type Entity, type Fields } from './model.ts';
import { One } from './fill.tsx';
import { PhotoButton } from './gallery.tsx';
import { Ask, back, Bar, Btn, CardText, Chip, Chips, Empty, Files, go, Head, Icon, ICONS, Kv, Link, LinkBox, Long, Menu, newPath, pathOf, Photos, Picker, RecRow, Sec, Select, Text, Thumb, useForm, type Form } from './ui.tsx';
import { hlcTime } from '../../core/src/index.ts';
import { newProto, startRevision } from './proto.tsx';

// ---- дії, спільні для всіх записів

const NAMES: Partial<Record<Entity, string>> = { item: 'Виріб', proto: 'Протокол', lot: 'Матеріал', tool: 'Обладнання', tpl: 'Шаблон', cmp: 'Порівняння', person: 'Людину', type: 'Тип', work: 'Тип робіт' };

export interface Actions {
  menu: { name: string; go: () => void; del?: boolean }[];
  /** Підтвердження або стан запису: в архіві, видалено. */
  notice: preact.ComponentChildren;
  edit: (() => void) | null;
}

/** Редагувати, архівувати, видалити, повернути: однаково в таблиці й на сторінці запису. */
export function useActions(r: Rec | null, page = false): Actions {
  const [ask, setAsk] = useState(false);
  if (!r) return { menu: [], notice: null, edit: null };
  const state = r.f.state ?? 'draft';
  const signed = r.e === 'proto' && !r.f.draft;
  const locked = r.e === 'proto' && ['replaced', 'cancelled'].includes(state);
  const name = titleOf(r);
  const edit = r.deleted || r.f.archived || locked ? null : () => (r.e === 'proto' && !r.f.draft ? void startRevision(r) : go(pathOf(r, '/edit')));
  const menu: Actions['menu'] = [];
  if (r.deleted) menu.push({ name: 'Відновити', go: () => void restore(r) });
  else {
    if (!page && r.e === 'proto' && r.f.body) menu.push({ name: 'Переглянути', go: () => go(pathOf(r)) });
    if (!page && edit) menu.push({ name: r.e === 'proto' && !r.f.draft ? 'Нова редакція' : 'Редагувати', go: edit });
    if (r.f.archived) menu.push({ name: 'Повернути з архіву', go: () => void save(r.e, r.id, { archived: false }) });
    else if (!r.f.draft && !isStd(r.id)) menu.push({ name: 'Архівувати', go: () => void save(r.e, r.id, { archived: true }) });
    if (!(signed && state === 'cancelled') && !isStd(r.id)) menu.push({ name: signed ? 'Скасувати протокол' : 'Видалити', go: () => setAsk(true), del: true });
  }
  const used = r.e === 'item' ? protosOf(r.id).length : isThing(r.e) ? usedIn(r.id).length : 0;
  const notice = ask ? (
    <Ask
      text={signed ? `Скасувати протокол ${name}? Підписаний протокол не видаляють: він лишиться в списку зі станом «Скасовано» й причиною.` : `${r.f.draft ? 'Видалити чернетку' : 'Видалити'} ${name}? ${used ? `Запис використано в інших: ${used}. Вони лишаться. ` : ''}Відновити можна через фільтр «Видалені».`}
      yes={signed ? 'Скасувати протокол' : 'Видалити'} no="Не змінювати" why={signed ? 'Причина скасування' : undefined}
      onYes={(why) => {
        setAsk(false);
        void (signed ? save(r.e, r.id, { state: 'cancelled', cancel: why }) : remove(r));
        if (page && !signed) go(`/${pathOf(r).split('/')[1]}`);
      }}
      onNo={() => setAsk(false)}
    />
  ) : page && r.deleted ? (
    <div class="n-note"><p>{NAMES[r.e]} видалено.</p><div class="a-cs"><Btn second onClick={() => void restore(r)}>Відновити</Btn></div></div>
  ) : page && r.f.archived ? (
    <div class="n-note"><p>Запис в архіві: його не пропонують для вибору.</p><div class="a-cs"><Btn second onClick={() => void save(r.e, r.id, { archived: false })}>Повернути з архіву</Btn></div></div>
  ) : null;
  return { menu, notice, edit };
}

// ---- списки

const SHOW = [['', 'Усі'], ['draft', 'Чернетки'], ['arch', 'Архів'], ['gone', 'Видалені']].map(([v, name]) => ({ v, name }));
interface Col { k: string; name: string; get: (r: Rec) => string }
interface ListDef {
  e: Entity;
  title: string;
  add: string;
  /** Назва першого стовпця: він веде до запису, тому є завжди. */
  first: string;
  /** Стовпці, з яких вибирають. */
  cols: () => Col[];
  /** Стовпці, доки людина не вибрала інших. */
  std: string[];
  /** `is` — значення для порівняння, якщо це не саме поле `k`. */
  drops?: { k: string; label: string; opts: () => { v: string; name: string }[]; is?: (r: Rec) => string }[];
  more?: preact.ComponentChildren;
}
const named = (rs: Rec[]) => rs.map((r) => ({ v: r.id, name: r.f.name as string }));
const col = (k: string, name: string, get: Col['get'] = (r) => String(r.f[k] ?? '')): Col => ({ k, name, get });
const MADE = col('at', 'Створено', (r) => (r.f.at ? day(r.f.at) : ''));
const STATE = col('state', 'Стан');
/** Поля всіх шаблонів цього виду записів; поле з тим самим ключем показано один раз. */
const thingCols = (e: Thing): Col[] => {
  const seen = new Map<string, Col>();
  const tpls = recTpls(e).map((t) => ({ name: t.f.name as string, fields: cardFields(t.f).filter((x) => !x.off) }));
  for (const t of tpls) {
    for (const x of t.fields) {
      if (seen.has(x.id)) continue;
      const twin = tpls.some((y) => y.fields.some((z) => z.n === x.n && z.id !== x.id));
      seen.set(x.id, col(x.id, twin ? `${x.n} (${t.name})` : x.n, (r) => {
        const own = ownFields(r.f).find((z) => z.id === x.id);
        return own ? ownShow(r.f, own) : '';
      }));
    }
  }
  return [col('name', 'Назва'), ...seen.values(), col('tpl', 'Шаблон', (r) => find(r.f.tpl ?? '')?.f.name ?? ''), col('used', 'Протоколів', (r) => String(usedIn(r.id).filter((p) => p.e === 'proto').length)), MADE, STATE];
};
const about = (r: Rec): string => {
  const x = subjectOf(r.f);
  return !x ? '' : x.e === 'item' ? typeName(x.f.type) : x.f.name;
};
export const LISTS: Record<string, ListDef> = {
  items: {
    e: 'item', title: 'Вироби', add: '+ Новий виріб', first: 'Номер', std: ['type', 'note', 'drawing', 'state'],
    cols: () => [col('type', 'Тип', (r) => typeName(r.f.type)), col('note', 'Опис'), col('drawing', 'Креслення', drawing), col('rev', 'Ревізія', revision), col('parent', 'У складі', (r) => parentOf(r.id)?.f.num ?? ''), col('used', 'Протоколів', (r) => String(protosOf(r.id).length)), MADE, STATE],
    drops: [{ k: 'type', label: 'Усі типи', opts: () => named(types()) }],
  },
  protos: {
    e: 'proto', title: 'Протоколи', add: '+ Новий протокол', first: 'Номер', std: ['kind', 'item', 'at', 'state'],
    cols: () => [
      col('kind', 'Тип робіт', (r) => workName(r.f.kind)), col('item', 'Для чого', (r) => subjectOf(r.f)?.f.num ?? ''), col('about', 'Тип або назва', about), col('tpl', 'Шаблон', (r) => r.f.tplName ?? ''),
      ...[['filled', 'Заповнив(-ла)'], ['checked', 'Перевірив(-ла)'], ['approved', 'Затвердив(-ла)']].map(([k, name]) => col(k, name, (r) => r.f[`sign.${k}`]?.name ?? '')),
      { ...MADE, name: 'Дата' }, STATE,
    ],
    drops: [{ k: 'kind', label: 'Усі типи робіт', opts: () => named(works()) }],
  },
  draws: { e: 'draw', title: 'Креслення', add: '+ Нове креслення', first: 'Номер', std: ['name', 'rev', 'date', 'state'], cols: () => thingCols('draw'), drops: [{ k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('draw')) }] },
  lots: { e: 'lot', title: 'Матеріали', add: '+ Новий матеріал', first: 'Номер', std: ['name', 'maker', 'batch', 'state'], cols: () => thingCols('lot'), drops: [{ k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('lot')) }] },
  tools: { e: 'tool', title: 'Обладнання', add: '+ Нове обладнання', first: 'Номер', std: ['name', 'sort', 'serial', 'state'], cols: () => thingCols('tool'), drops: [{ k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('tool')) }] },
  tpls: {
    e: 'tpl', title: 'Шаблони', add: '+ Новий шаблон', first: 'Назва', std: ['for', 'kind', 'rev', 'state'],
    cols: () => [col('for', 'Для чого', (r) => (r.f.for ? card(r).l1 : `Протокол: ${r.f.type ? typeName(r.f.type).toLowerCase() : 'усі типи виробів'}`)), col('kind', 'Тип робіт', (r) => (r.f.for ? '' : workName(r.f.kind))), col('rev', 'Редакція', (r) => String(r.f.rev ?? 1)), MADE, STATE],
    drops: [{ k: 'for', label: 'Усі шаблони', opts: () => [['proto', 'Протоколи'], ...THINGS.map((e) => [e, THING[e].many])].map(([v, name]) => ({ v, name })), is: (r) => r.f.for || 'proto' }, { k: 'kind', label: 'Усі типи робіт', opts: () => named(works()) }],
  },
  cmp: { e: 'cmp', title: 'Порівняння', add: '+ Нове порівняння', first: 'Назва', std: ['type', 'items', 'state'], cols: () => [col('type', 'Тип виробу', (r) => typeName(r.f.type)), col('items', 'Вироби', (r) => (r.f.items ?? []).map((i: string) => get('item', i)?.f.num ?? '?').join(', ')), MADE, STATE] },
};

const kept: Record<string, { q: string; show: string; drop: Record<string, string> }> = {};

/** Складники стоять одразу під своїм виробом. Якщо виріб не потрапив у список, складник стоїть окремо. */
function nest(rows: Rec[]): { r: Rec; depth: number }[] {
  const here = new Map(rows.map((r) => [r.id, r]));
  const kids = new Map(rows.map((r) => [r.id, partsOf(r.f).map((p) => here.get(p.item)).filter((x): x is Rec => !!x)]));
  const inner = new Set([...kids.values()].flat().map((r) => r.id));
  const out: { r: Rec; depth: number }[] = [];
  const seen = new Set<string>();
  const add = (r: Rec, depth: number) => {
    if (seen.has(r.id)) return;
    seen.add(r.id);
    out.push({ r, depth });
    kids.get(r.id)!.forEach((x) => add(x, depth + 1));
  };
  rows.filter((r) => !inner.has(r.id)).forEach((r) => add(r, 0));
  // Після обміну два вироби можуть опинитися один в одному: такі теж не губляться.
  rows.forEach((r) => add(r, 0));
  return out;
}
/** Лінії рівнів, як у бічному меню: кожна йде від середини фото вищого виробу. */
const Lines = ({ depth }: { depth: number }) => <>{Array.from({ length: depth }, (_, i) => <i key={i} class="x-tl" style={{ '--i': i }} aria-hidden="true" />)}</>;

function Row({ r, cols, wide, depth = 0 }: { r: Rec; cols: Col[]; wide: boolean; depth?: number }) {
  const a = useActions(r);
  const c = card(r);
  const open = () => go(r.f.draft && !(r.e === 'proto' && r.f.back) ? pathOf(r, '/edit') : pathOf(r));
  const state = r.deleted ? { text: 'Видалено', tone: '' as const } : c.state;
  const menu = <Menu plain label={`Дії: ${c.title}`} items={a.menu} />;
  if (!wide) {
    return (
      <>
        <div class="a-rw" data-in={depth ? 'yes' : undefined} style={{ '--d': depth }}><Lines depth={depth} /><button type="button" class="a-row" onClick={r.deleted ? undefined : open}><Thumb c={c} /><CardText c={c} /><Chip s={state} /></button>{menu}</div>
        {a.notice && <div class="a-ask">{a.notice}</div>}
      </>
    );
  }
  return (
    <>
      <tr>
        <th scope="row" data-in={depth ? 'yes' : undefined} style={{ '--d': depth }}><Lines depth={depth} />{depth > 0 && <span class="a-vh">Складник: </span>}<div class="a-tn"><Thumb c={c} />{r.deleted ? c.title : <button type="button" onClick={open}>{c.title}</button>}</div></th>
        {cols.map((x) => <td key={x.k}>{x.k === 'state' ? <Chip s={state} /> : <Long>{x.get(r)}</Long>}</td>)}
        <td class="a-tm">{menu}</td>
      </tr>
      {a.notice && <tr><td class="a-ask" colSpan={cols.length + 2}>{a.notice}</td></tr>}
    </>
  );
}

/** `inner` — список усередині іншої сторінки, без власної шапки. */
export function List({ page, wide, inner }: { page: string; wide: boolean; inner?: boolean }) {
  useStore();
  const def = LISTS[page];
  const base = def;
  const [pick, setPick] = useState(false);
  const [st, set] = useState(kept[page] ?? { q: '', show: '', drop: {} });
  const put = (x: Partial<typeof st>) => set((kept[page] = { ...st, ...x }));
  const pool = every(base.e).filter((r) => (st.show === 'gone' ? r.deleted : !r.deleted && (st.show === 'arch' ? r.f.archived : st.show === 'draft' ? r.f.draft : !r.f.archived)));
  const rows = pool.filter((r) => Object.entries(st.drop).every(([k, v]) => !v || (base.drops?.find((d) => d.k === k)?.is?.(r) ?? r.f[k]) === v)).map((r) => ({ r, c: card(r) }))
    .filter((x) => !st.q.trim() || matches(x.c, st.q.trim())).sort((a, b) => (b.r.f.at ?? 0) - (a.r.f.at ?? 0) || b.c.title.localeCompare(a.c.title, 'uk', { numeric: true })).map((x) => x.r);
  const tree = base.e === 'item' ? nest(rows) : rows.map((r) => ({ r, depth: 0 }));
  const none = !all(base.e).length;
  const can = def.cols();
  const own = getLocal<string[] | null>(`cols.${page}`, null);
  // Доки стовпців не вибрано, за вибраним шаблоном таблиця показує його поля.
  const byTpl = isThing(LISTS[page].e) ? cardFields(find(st.drop.tpl ?? '')?.f ?? {}).filter((x) => !x.off && !x.k).slice(0, 5).map((x) => x.id) : [];
  const chosen = own ?? (byTpl.length ? ['name', ...byTpl, 'state'] : def.std);
  const cols = can.filter((x) => chosen.includes(x.k));
  return (
    <>
      <div class={inner ? 'x-inner' : 'a-hd'}>
        <div class="a-tt">{inner ? <h2>{def.title}</h2> : <h1>{def.title}</h1>}<div class="a-cs">{wide && <button type="button" class="a-b a-b2 x-cols-b" aria-label="Стовпці" title="Стовпці таблиці" aria-expanded={pick} onClick={() => setPick(!pick)}><Icon d={ICONS.gear} /></button>}<Btn onClick={() => go(newPath(def.e, page === 'tpls' && st.drop.for ? `?for=${st.drop.for}` : page !== 'tpls' && st.drop.tpl ? `?tpl=${st.drop.tpl}` : ''))}>{def.add}</Btn></div></div>
        <div class="a-flt">
          <input class="a-find" type="search" aria-label="Пошук" placeholder="Номер, назва, опис" value={st.q} onInput={(e) => put({ q: e.currentTarget.value })} />
          {def.drops?.filter((d) => d.opts().length > 0).map((d) => <Select key={d.k} label={d.label} value={st.drop[d.k] ?? ''} opts={[{ v: '', name: d.label }, ...d.opts()]} onPick={(v) => put({ drop: { ...st.drop, [d.k]: v } })} />)}
          <Chips label="Стан" opts={SHOW} value={st.show} onPick={(show) => put({ show })} />
        </div>
        {wide && pick && (
          <div class="x-cols" role="group" aria-label="Стовпці таблиці">
            <p>{def.first} є завжди. Вибір діє лише на цьому пристрої.</p>
            <div>{can.map((x) => <label class="b-ck" key={x.k}><input type="checkbox" checked={chosen.includes(x.k)} onChange={() => void setLocal(`cols.${page}`, chosen.includes(x.k) ? chosen.filter((k) => k !== x.k) : [...chosen, x.k])} /><span>{x.name}</span></label>)}</div>
            <div class="a-cs"><Btn second onClick={() => setPick(false)}>Готово</Btn>{own && <Link onClick={() => void setLocal(`cols.${page}`, null)}>Повернути типові</Link>}</div>
          </div>
        )}
      </div>
      {rows.length > 0 && (wide
        ? <div class={cols.length > 6 ? 'a-box x-many-c' : 'a-box'}><table class="a-t"><thead><tr><th scope="col">{def.first}</th>{cols.map((x) => <th scope="col" key={x.k}>{x.name}</th>)}<th scope="col" class="a-tm"><span class="a-vh">Дії</span></th></tr></thead><tbody>{tree.map(({ r, depth }) => <Row key={r.id} r={r} cols={cols} wide depth={depth} />)}</tbody></table></div>
        : <div class="a-box">{tree.map(({ r, depth }) => <Row key={r.id} r={r} cols={cols} wide={false} depth={depth} />)}</div>)}
      {!rows.length && (none && !st.show
        ? <p>{page === 'items' ? 'Виробів ще немає. Створіть перший.' : page === 'cmp' ? 'Порівнянь ще немає.' : 'Записів ще немає.'}</p>
        : <><p>Нічого не знайдено.</p>{(st.q || st.show || Object.values(st.drop).some(Boolean)) && <Link onClick={() => put({ q: '', show: '', drop: {} })}>Прибрати пошук і фільтри</Link>}</>)}
    </>
  );
}

// ---- історія

const FIELD: Record<string, string> = { num: 'Номер', type: 'Тип', note: 'Опис', drawing: 'Креслення', rev: 'Ревізія', date: 'Дата', author: 'Розробив(-ла)', files: 'Файли', photos: 'Фото', name: 'Назва', maker: 'Постачальник', batch: 'Партія', left: 'Кількість', sort: 'Вид', serial: 'Заводський №', url: 'Посилання', fields: 'Поля', tpl: 'Шаблон', kind: 'Тип робіт', state: 'Стан', archived: 'Архів', body: 'Кроки й поля', item: 'Виріб' };
export function History({ r, v }: { r: Rec; v: number }) {
  const [rows, set] = useState<[string, string][]>([]);
  useEffect(() => {
    void history(r).then((h) => {
      const out: [string, string][] = [];
      for (const c of h) {
        const what = c.field === '_deleted' ? (c.value ? 'Видалено' : 'Відновлено') : c.field === 'archived' ? (c.value ? 'В архів' : 'З архіву') : c.field.startsWith('part.') ? 'Складники' : c.field.startsWith('link.') ? 'Прив\'язки' : c.field.startsWith('v.0.x.') ? 'Поля шаблону' : FIELD[c.field];
        if (!what) continue;
        const at = hlcTime(c.hlc);
        const key = `${day(at)}, ${new Date(at).toTimeString().slice(0, 5)}`;
        const line = `${what}`;
        const who = personName(c.by ?? '');
        const last = out.at(-1);
        const k = `${key}${who ? `, ${who}` : ''}`;
        if (last && last[0] === k) {
          if (!last[1].split(', ').includes(line)) last[1] += `, ${line}`;
        } else out.push([k, line]);
      }
      set(out);
    });
  }, [r.id, v]);
  return <Sec title="Історія"><div class="a-box">{rows.slice(0, 30).map(([a, b]) => <div class="a-kv" key={a}><span>{a}</span><strong>{b}</strong></div>)}{!rows.length && <Empty>Змін ще немає</Empty>}</div></Sec>;
}

// ---- згадки

/** Усе, що протоколи записали саме про цей складник, креслення, матеріал чи обладнання. */
function Mentions({ r }: { r: Rec }) {
  const list = mentions(r);
  return (
    <Sec title="Згадки в протоколах" hit={list.some((m) => m.secs.length > 0)}>
      {list.map(({ p, secs, fields }) => (
        <div class="a-box" key={p.id}>
          <RecRow r={p} onClick={() => go(`${pathOf(p)}${secs.length || fields.length ? `?part=${r.id}` : ''}`)} />
          {secs.map((s, n) => (
            <>
              {secs[n - 1]?.gid !== s.gid && <div class="a-kv x-ms"><span>{s.title.split(': ').filter((_, i, a) => i === a.length - 1 || s.title.startsWith('Замір') && !i).join(': ')}</span></div>}
              {[
                ...(s.cells ?? []).map((c) => [c.name, c.value, c.bad] as const),
                ...(s.table?.head[2] === 'Факт' ? s.table.rows.map((x) => [x[0].text, `${x[2].text || 'не заповнено'} (${x[1].text})`, x[2].bad] as const)
                  : (s.table?.rows ?? []).map((x, i) => [[s.sub, `рядок ${i + 1}`].filter(Boolean).join(', '), x.map((c, j) => c.text && `${s.table!.head[j]}: ${c.text}`).filter(Boolean).join('; '), x.some((c) => c.bad)] as const)),
                ...(s.opts ? [[s.sub || 'Рішення', s.opts.find((o) => o.on)?.name ?? '', false] as const] : []),
                ...(s.text !== undefined ? [[s.sub || 'Примітка', s.text, false] as const] : []),
              ].map(([d, t, bad], i) => <div class="a-kv" key={i}><span>{d}</span><strong class={bad ? 'n-e' : ''}>{t || 'Не заповнено'}</strong></div>)}
              {s.photos && (s.photos.length ? <div class="a-phs a-pad">{s.sub && <span class="x-l x-sub">{s.sub}</span>}{s.photos.map((x, i) => <PhotoButton key={x.n} photos={s.photos!} i={i}><img class="a-pic" src={x.t} alt="" /></PhotoButton>)}</div> : <div class="a-kv"><span>{s.sub || 'Фото'}</span><strong>Немає</strong></div>)}
            </>
          ))}
          {fields.length > 0 && <div class="a-kv"><span>Вибрано в полях</span><strong>{fields.join('; ')}</strong></div>}
          {!secs.length && !fields.length && <div class="a-kv"><span>Прив'язано до протоколу загалом</span></div>}
        </div>
      ))}
      {!list.length && <div class="a-box"><Empty>{r.e === 'item' ? 'У протоколах інших виробів результатів ще немає' : 'У протоколах ще не згадано'}</Empty></div>}
    </Sec>
  );
}

// ---- виріб

export function ItemPage({ id }: { id: string }) {
  const v = useStore();
  const r = get('item', id);
  const a = useActions(r, true);
  if (!r) return <Missing />;
  const f = r.f;
  const st = itemState(r);
  const up = parentOf(id);
  const own = protosOf(id);
  const inside = protosWith(id);
  const uses = links(f);
  const through = [...new Set([...own, ...inside].flatMap((p) => usesOf(p.f)))].filter((x) => !uses.includes(x) && isThing(find(x)?.e));
  return (
    <>
      <Head title={titleOf(r)} sub={typeName(f.type) || 'Тип не вказано'} photos={f.photos} below={<>{st.why && <p>{st.why}</p>}{a.notice}</>}>
        <Chip s={st} />{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}<Menu label="Інші дії" items={a.menu} />
      </Head>
      <div class="a-two">
        <div class="a-g">
          <Mentions r={r} />
          <Sec title="Дані"><Kv rows={[['Тип', typeName(f.type)], ['Опис', f.note], ...(f.drawing || f.rev ? [['Креслення', f.drawing], ['Ревізія', f.rev]] as [string, string][] : []), ['Створено', f.at && day(f.at)]]} /></Sec>
          <Sec title="Складники">
            <div class="a-box">
              {partsOf(f).map((p) => {
                const x = get('item', p.item);
                return x ? <RecRow key={p.slot} r={x} onClick={() => go(pathOf(x))} extra={!protosOf(x.id).length && !protosWith(x.id).length && <span data-bad="bad">Встановлено без протоколу</span>} />
                  : <div class="a-row" key={p.slot}><span class="a-rt"><span>{typeName(p.type)}</span><strong>Не встановлено</strong></span></div>;
              })}
              {!partsOf(f).length && <Empty>Складників немає</Empty>}
            </div>
          </Sec>
          {up && <Sec title="Встановлено у"><div class="a-box"><RecRow r={up} onClick={() => go(pathOf(up))} /></div></Sec>}
        </div>
        <div class="a-g">
          <Sec title="Протоколи" action={a.edit && !f.draft && <Link onClick={() => go(newPath('proto', `?item=${id}`))}>+ Новий протокол</Link>}>
            <div class="a-box">{own.map((p) => <RecRow key={p.id} r={p} onClick={() => go(pathOf(p, p.f.draft && !p.f.back ? '/edit' : ''))} />)}{!own.length && <Empty>Протоколів ще немає</Empty>}</div>
          </Sec>
          <LinkBox f={f} id={id} set={() => {}} fixed />
          {through.length > 0 && <Sec title="Використано в протоколах"><div class="a-box">{through.map((x) => find(x)).filter((x): x is Rec => !!x).map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}</div></Sec>}
          <History r={r} v={v} />
        </div>
      </div>
    </>
  );
}
export const Missing = () => <div class="a-hd"><div><h1>Запису немає</h1><p>Можливо, його ще не отримано з іншого пристрою.</p></div></div>;

/** Номер надається сам за правилом; після ручної зміни більше не перераховується. */
export function useNumber(form: Form, e: Coded, id: string) {
  const { f } = form;
  const own = !!f.numOwn;
  return {
    value: f.num ?? '',
    set: (v: string) => {
      form.set('num', v);
      form.set('numOwn', true);
    },
    /** Після зміни типу номер іде за новою позначкою, якщо його не вводили вручну. */
    follow: (m: string) => {
      if (form.auto && !own) form.set('num', freeNumber(e, m, id));
    },
    note: numberTaken({ e, id }, f.num ?? '') ? 'Такий номер уже є.' : form.auto && !own ? 'Надано за правилом, можна змінити.' : '',
    bad: numberTaken({ e, id }, f.num ?? ''),
  };
}

export function ItemForm({ id, query }: { id: string; query: URLSearchParams }) {
  const v = useStore();
  const form = useForm('item', id, () => ({ type: query.get('type') ?? '', num: freeNumber('item', get('type', query.get('type') ?? '')?.f.mark, id), note: '', drawing: '', rev: '', photos: [] }), v);
  const { f, set } = form;
  const kind = get('type', f.type);
  const n = useNumber(form, 'item', id);
  const [slot, setSlot] = useState('');
  const [newType, setNewType] = useState<string | null>(null);
  const [plan, setPlan] = useState(false);
  // Нові вироби мають прив'язані креслення; введене раніше текстом можна й далі змінити.
  const [typed] = useState(() => !!(f.drawing || f.rev));
  const parts = partsOf(f);
  const busy = new Set(all('item').filter((r) => r.id !== id).flatMap((r) => partsOf(r.f).map((p) => p.item)));
  // Виріб не може містити себе ані безпосередньо, ані через складник.
  const free = (type?: string) => live('item').filter((r) => r.id !== id && !busy.has(r.id) && !parts.some((p) => p.item === r.id) && (!type || r.f.type === type) && !deepParts(r.f).some((p) => p.id === id));
  const pickType = (t: string) => {
    set('type', t);
    n.follow(get('type', t)?.f.mark ?? '');
  };
  const typical = ((kind?.f.kids ?? []) as string[]).filter((t) => !parts.some((p) => p.type === t) && get('type', t));
  const own = protosOf(id);
  const plans = (f.plans ?? []) as string[];
  const save1 = async () => {
    const ids = plans.map((tpl) => ({ tpl, id: crypto.randomUUID() }));
    if (!(await form.finish({ plans: [] }))) return;
    for (const p of ids) await newProto(p.id, id, p.tpl);
    go(pathOf({ e: 'item', id }));
  };
  return (
    <>
      <div class="a-hd"><div class="a-tt"><div><h1>{form.isNew ? 'Новий виріб' : `Редагувати ${f.num || 'виріб'}`}</h1></div>{form.auto && !form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two">
        <div class="a-g">
          <Sec title="Дані">
            <div class="a-box a-pad">
              <div class="n-f"><span>Тип виробу</span>
                <Chips clear label="Тип виробу" value={f.type ?? ''} opts={types().map((t) => ({ v: t.id, name: t.f.name }))} onPick={pickType} />
                {newType === null ? <Link onClick={() => setNewType('')}>+ Новий тип</Link> : (
                  <div class="a-cs"><input class="a-find" type="text" aria-label="Назва нового типу" placeholder="Назва нового типу" value={newType} onInput={(e) => setNewType(e.currentTarget.value)} />
                    <Btn second off={!newType.trim()} onClick={() => { const t = crypto.randomUUID(); void addType(newType.trim(), t).then(() => pickType(t)); setNewType(null); }}>Додати тип</Btn></div>
                )}
              </div>
              <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
              <Text name="Опис" value={f.note ?? ''} onInput={(x) => set('note', x)} area />
              {typed && <div class="n-two"><Text name="Креслення" value={f.drawing ?? ''} onInput={(x) => set('drawing', x)} /><Text name="Ревізія" value={f.rev ?? ''} onInput={(x) => set('rev', x)} /></div>}
            </div>
          </Sec>
          <Sec title="Фото"><div class="a-box a-pad"><Photos main value={f.photos ?? []} onChange={(x) => set('photos', x)} /></div></Sec>
          <Sec title="Складники" action={<Link onClick={() => setSlot(slot === 'new' ? '' : 'new')}>{slot === 'new' ? 'Готово' : '+ Додати'}</Link>}>
            <div class="a-box">
              {slot === 'new' && (
                <div class="a-pad x-line">
                  <p>Місце для складника такого типу:</p>
                  <Chips label="Тип складника" value="" opts={types().map((t) => ({ v: t.id, name: t.f.name }))} onPick={(t) => set(`part.${crypto.randomUUID()}`, { t, i: '' })} />
                  <p>Або одразу наявний виріб:</p>
                  <Picker label="Наявні вироби" from={free()} onPick={(r) => set(`part.${crypto.randomUUID()}`, { t: r.f.type ?? '', i: r.id })} empty="Вільних виробів немає." />
                </div>
              )}
              {parts.map((p) => {
                const x = get('item', p.item);
                const k = `part.${p.slot}`;
                return (
                  <div class="x-line" key={p.slot}>
                    <div class="a-row">
                      {x && <Thumb c={card(x)} />}
                      <span class="a-rt"><span>{typeName(p.type) || 'Без типу'}</span><strong>{x ? titleOf(x) : 'Не вибрано'}</strong>{x?.f.note && <span>{x.f.note}</span>}</span>
                      <span class="a-act"><Link onClick={() => (x ? set(k, { t: p.type, i: '' }) : setSlot(slot === p.slot ? '' : p.slot))}>{x ? 'Зняти' : slot === p.slot ? 'Готово' : 'Вибрати'}</Link><Link onClick={() => set(k, null)}>Прибрати</Link></span>
                    </div>
                    {slot === p.slot && !x && <div class="a-pad"><Picker label="Вироби для цього місця" from={free(p.type)} onPick={(r) => { set(k, { t: p.type, i: r.id }); setSlot(''); }} empty="Вільних виробів цього типу немає." /></div>}
                  </div>
                );
              })}
              {!parts.length && <Empty>Складників немає</Empty>}
              {typical.length > 0 && <div class="a-pad x-top"><Link onClick={() => typical.forEach((t) => set(`part.${crypto.randomUUID()}`, { t, i: '' }))}>Додати типові: {typical.map(typeName).join(', ')}</Link></div>}
            </div>
          </Sec>
        </div>
        <div class="a-g">
          <Sec title="Протоколи" action={<Link onClick={() => setPlan(!plan)}>{plan ? 'Готово' : '+ Додати'}</Link>}>
            <div class="a-box">
              {plan && (
                <div class="a-pad x-line">
                  <p>Новий протокол за шаблоном. Його можна заповнити після збереження виробу:</p>
                  <Picker label="Шаблони" from={tplsFor('', f.type)} onPick={(t) => set('plans', [...plans, t.id])} empty="Шаблонів для цього типу немає." />
                </div>
              )}
              {plans.map((t, i) => <div class="a-row" key={i}><span class="a-rt"><strong>{get('tpl', t)?.f.name}</strong><span>Буде створено після збереження</span></span><Link onClick={() => set('plans', plans.filter((_, j) => j !== i))}>Прибрати</Link></div>)}
              {own.map((p) => <RecRow key={p.id} r={p} action={p.f.draft && <Link onClick={() => void save('proto', p.id, { item: '' })}>Відв'язати</Link>} />)}
              {!own.length && !plans.length && <Empty>Протоколів ще немає</Empty>}
            </div>
          </Sec>
          <LinkBox f={f} id={id} set={set} canNew={form.auto} />
        </div>
      </div>
      <Bar form={form} go={form.auto ? 'Створити виріб' : 'Зберегти зміни'} off={!f.num?.trim() ? 'Вкажіть номер.' : ''} onSave={() => void save1()} onQuit={() => { if (!form.auto) form.drop(); back('/items'); }} />
    </>
  );
}

/** Позначка для номера: літери назви, без повторів серед наявних. */
function markFor(e: 'type' | 'work', name: string): string {
  const words = name.split(/\s+/);
  const base = (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 2)).toUpperCase();
  const used = new Set(all(e).map((t) => t.f.mark));
  let mark = base;
  for (let i = 2; used.has(mark); i++) mark = `${base}${i}`;
  return mark;
}
export const addType = (name: string, id = crypto.randomUUID()): Promise<void> => save('type', id, { name, mark: markFor('type', name), kids: [], ord: all('type').length + 1 }) as Promise<void>;
export const addWork = (name: string, id = crypto.randomUUID()): Promise<void> => save('work', id, { name, mark: markFor('work', name), ord: all('work').length + 1 }) as Promise<void>;
/** Новий тип робіт просто у формі: у новій базі довідник порожній. */
export function NewWork({ onAdd }: { onAdd: (id: string) => void }) {
  const [name, set] = useState<string | null>(null);
  if (name === null) return <Link onClick={() => set('')}>+ Новий тип робіт</Link>;
  return (
    <div class="a-cs"><input class="a-find" type="text" aria-label="Назва нового типу робіт" placeholder="Назва нового типу робіт" value={name} onInput={(e) => set(e.currentTarget.value)} />
      <Btn second off={!name.trim()} onClick={() => { const id = crypto.randomUUID(); void addWork(name.trim(), id).then(() => onAdd(id)); set(null); }}>Додати тип робіт</Btn></div>
  );
}
/** Чинні шаблони для типу робіт і типу виробу; без типу робіт — усі. */
export const tplsFor = (kind: string, type: string): Rec[] => live('tpl').filter((t) => !t.f.for && (!kind || t.f.kind === kind) && (t.f.type === type || (!t.f.type && subjectKind(type) === 'item'))).sort(byOrder);

// ---- креслення, матеріал і обладнання

const URL_OK = /^https?:\/\/\S+$/i;
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};
/** Що прив'язують на сторінці запису. */
const TIES: Record<Thing, Kind[]> = { draw: KINDS, lot: ['draw'], tool: ['tool', 'draw'] };

export function ThingPage({ e, id }: { e: Thing; id: string }) {
  const v = useStore();
  const r = get(e, id);
  const a = useActions(r, true);
  if (!r) return <Missing />;
  const used = usedIn(id);
  const protos = used.filter((x) => x.e === 'proto');
  const st = thingState(r);
  // Прив'язку креслення видно з обох боків, хоч би де її додали.
  const own = e === 'draw' ? links(r.f).map((x) => find(x)).filter((x): x is Rec => !!x && !x.deleted) : [];
  const other = [...new Set([...own, ...used.filter((x) => x.e !== 'proto' && (e === 'draw' || (x.e !== 'draw' && x.e !== 'tool')))])];
  return (
    <>
      <Head title={titleOf(r)} sub={r.f.name || THING[e].one} photos={r.f.photos} below={<>{st?.why && <p>{st.why}</p>}{a.notice}</>}>
        <Chip s={card(r).state} />{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}<Menu label="Інші дії" items={a.menu} />
      </Head>
      <div class="a-two">
        <div class="a-g">
          {e === 'draw' && <Sec title="Файли"><Files value={r.f.files ?? []} /></Sec>}
          <Mentions r={r} />
          <Sec title="Дані"><Kv rows={[
            ['Назва', r.f.name],
            ...ownFields(r.f).map((x) => [x.n, ownShow(r.f, x)] as [string, string]),
            ...(r.f.tpl ? [['Шаблон', find(r.f.tpl)?.f.name ?? 'Ще не отримано'] as [string, string]] : []),
          ]} /></Sec>
          {shown(r.f, 'url') && <Sec title={THING[e].url}><div class="a-box a-pad">{r.f.url && URL_OK.test(r.f.url) ? <a class="a-lk" href={r.f.url} target="_blank" rel="noopener noreferrer">{host(r.f.url)}</a> : <p>Не додано.</p>}</div></Sec>}
        </div>
        <div class="a-g">
          <Sec title="Протоколи" action={a.edit && !r.f.draft && <Link onClick={() => go(newPath('proto', `?item=${id}`))}>+ Новий протокол</Link>}><div class="a-box">{protos.map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}{!protos.length && <Empty>Протоколів ще немає</Empty>}</div></Sec>
          {e !== 'draw' && <LinkBox kinds={TIES[e]} f={r.f} id={id} set={() => {}} fixed />}
          <Sec title={e === 'draw' ? 'До чого прив\'язано' : 'Вироби й шаблони'}><div class="a-box">{other.map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}{!other.length && <Empty>Ще не прив'язано</Empty>}</div></Sec>
          <History r={r} v={v} />
        </div>
      </div>
    </>
  );
}

/** Посилання й фото видно, якщо їх не прибрано в шаблоні або вони вже є. */
const shown = (f: Fields, k: 'url' | 'photos'): boolean => filled(f[k]) || !((f.tpl ? find(f.tpl)?.f.hide : null) ?? []).includes(k);

/** Поля запису за шаблоном. `tpl` — шаблон, який саме редагують. */
export const ThingFields = ({ f, set, tpl }: { f: Fields; set: (k: string, v: any) => void; tpl?: Fields }) => (
  <><Text name="Назва" value={f.name ?? ''} onInput={(x) => set('name', x)} />
    {(tpl ? cardFields(tpl).filter((x) => !x.off) : ownFields(f)).map((x) => <One key={x.id} s={OWN} f={x} scope="0" v={{ f, set }} bare day />)}</>
);
/** Початкові значення полів шаблону. */
export const ownStart = (t: Rec | null): Fields =>
  Object.fromEntries((t ? cardFields(t.f) : []).filter((x) => !x.off && prefill(OWN, x) === 1).map((x) => [ownKey(x), isNumber(OWN, x) ? num(x.v) : x.v]));

export function ThingForm({ e, id, query }: { e: Thing; id: string; query: URLSearchParams }) {
  const v = useStore();
  const k = THING[e];
  const form = useForm(e, id, (): Fields => {
    const list = recTpls(e);
    // Без вибору в списку — шаблон останнього доданого запису.
    const last = live(e).sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0))[0]?.f.tpl;
    const t = list.find((x) => x.id === query.get('tpl')) ?? list.find((x) => x.id === last) ?? find(STD[e]);
    return { num: freeNumber(e, '', id), name: '', url: '', photos: [], tpl: t?.id ?? STD[e], ...ownStart(t) };
  }, v);
  const { f, set } = form;
  const n = useNumber(form, e, id);
  const badUrl = !!f.url && !URL_OK.test(f.url);
  const cur = f.tpl ? find(f.tpl) : null;
  const list = [...recTpls(e), ...(cur && !recTpls(e).includes(cur) ? [cur] : [])];
  const own = ownFields(f).filter((x) => !x.off);
  const lack = own.filter((x) => x.req && !filled(f[ownKey(x)]));
  const wrong = own.find((x) => isNumber(OWN, x) && filled(f[ownKey(x)]) && Number.isNaN(num(f[ownKey(x)])));
  const choose = (t: string) => {
    set('tpl', t);
    for (const [key, x] of Object.entries(ownStart(t ? find(t) : null))) if (!filled(f[key])) set(key, x);
  };
  return (
    <>
      <div class="a-hd"><div class="a-tt"><div><h1>{form.isNew ? k.add : `Редагувати ${f.num}`}</h1></div>{form.auto && !form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two">
        <div class="a-g"><Sec title="Дані"><div class="a-box a-pad">
          {list.length > 1 && <div class="n-f"><span>Шаблон</span><Chips label="Шаблон" value={f.tpl ?? ''} opts={list.map((t) => ({ v: t.id, name: t.f.name }))} onPick={choose} /></div>}
          <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
          <ThingFields f={f} set={set} />
        </div></Sec></div>
        <div class="a-g">
        {e === 'draw' && <Sec title="Файли"><Files value={f.files ?? []} onChange={(x) => set('files', x)} /></Sec>}
        <LinkBox kinds={TIES[e]} f={f} id={id} set={set} canNew={form.auto && e !== 'draw'} />
        {(shown(f, 'url') || shown(f, 'photos')) && <Sec title={!shown(f, 'photos') ? 'Посилання' : shown(f, 'url') ? 'Посилання й фото' : 'Фото'}><div class="a-box a-pad">
          {shown(f, 'url') && <Text name={k.url} type="url" mode="url" value={f.url ?? ''} onInput={(x) => set('url', x.trim())} note={badUrl && 'Посилання має починатися з https:// або http://'} bad />}
          {f.url && !badUrl && <a class="a-lk" href={f.url} target="_blank" rel="noopener noreferrer">{e === 'draw' ? 'Відкрити посилання' : 'Відкрити сторінку товару'}</a>}
          {shown(f, 'photos') && <Photos main value={f.photos ?? []} onChange={(x) => set('photos', x)} />}
        </div></Sec>}
        </div>
      </div>
      <Bar form={form} go={form.auto ? k.save : 'Зберегти зміни'} off={!f.num?.trim() ? 'Вкажіть номер.' : !f.name?.trim() ? 'Вкажіть назву.' : badUrl ? 'Виправте посилання.' : lack.length ? `Заповніть: ${lack.map((x) => x.n).join(', ')}.` : wrong ? `${wrong.n}: введіть число.` : ''} onSave={() => void form.finish().then((ok) => ok && go(pathOf({ e, id })))} onQuit={() => { if (!form.auto) form.drop(); back(`/${e}s`); }} />
    </>
  );
}
