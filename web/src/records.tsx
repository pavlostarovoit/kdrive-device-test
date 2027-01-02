/** Списки, сторінки й форми виробів, матеріалів, обладнання. */
import { Comments } from './comments.tsx';
import { useWidths } from './widths.tsx';
import { useOrder } from './order.tsx';
import { ACT, TAB_ICON } from './icons.ts';
import { Nothing, STAGES, stageOf, Trends } from './viz.tsx';
import { toast } from './toast.tsx';
import type * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ShareBox } from './share.tsx';
import { type By, compare, useSort } from './sort.tsx';
import { canEdit, guest, find, all, every, freeNumber, get, getLocal, setLocal, history, live, remove, restore, save, STD, isStd, useStore, type Rec } from './store.ts';
import {
  byOrder, card, ownFields, ownKey, ownShow, recTpls, itemTpls, subjectKind, subjectOf, thingState, day, itemState, links, matches, linkedFrom, mentions, type Mention, numberTaken, nextOf, usesOf, parentsOf, partsOf, personName, signName, protosOf, protosWith, titleOf,
  curRev, date, drawGroups, protosIn, studyCount, itemsBy, nextRev, revName, revsOf, revStage,
  typeGroups, typeName, typeOpts, usedIn, when, works, workName,
  drawing, revision, THING,
  sections,
} from './domain.ts';
import { isKind, cardFields, titled, inputs, filled, isMoment, isNumber, isSpan, isThing, num, span, type Field, OWN, prefill, KINDS, type Kind, type Thing, type Coded, type Entity, type Fields } from './model.ts';
import { Inputs } from './fill.tsx';
import { Who } from './person.tsx';
import { Progress, ToStudy } from './studies.tsx';
import { DRAW_SET, GroupActions, GroupChips, GroupTabs, LOOSE } from './groups.tsx';
import { PhotoButton } from './gallery.tsx';
import { type Opt, copyLink, CopyLink, hasPage, type MenuItem, Modal, Ask, back, Bar, Btn, CardText, Chip, Chips, Drop, Empty, Files, go, Head, Icon, ICONS, Kv, Link, LinkBox, Long, Menu, NewProto, newPath, pathOf, Photos, Picker, PickTabs, REC_ICON, RecRow, Sec, Select, Tabs, Text, Thumb, useForm, type Form } from './ui.tsx';
import { hlcTime } from '../../core/src/index.ts';
import { newProto, reopen, SIGN, signNext, startAt, startRevision } from './proto.tsx';

// ---- дії, спільні для всіх записів

const NAMES: Partial<Record<Entity, string>> = { item: 'Виріб', proto: 'Протокол', lot: 'Матеріал', tool: 'Обладнання', tpl: 'Шаблон', cmp: 'Порівняння', study: 'Дослідження', person: 'Людину', type: 'Тип', work: 'Тип робіт' };

export interface Actions {
  menu: MenuItem[];
  /** Підтвердження або стан запису: в архіві, видалено. */
  notice: preact.ComponentChildren;
  edit: (() => void) | null;
}

/** Копія шаблону: нова чернетка з тими самими полями. */
async function copyTpl(r: Rec): Promise<void> {
  const to = newPath('tpl');
  await save('tpl', to.split('/')[2], { ...Object.fromEntries(Object.entries(r.f).filter(([, x]) => x != null)), name: `${r.f.name}, копія`, rev: 1, draft: true, at: Date.now() });
  go(to);
}

/** Усі дії із записом: те саме меню в таблиці й на сторінці запису. На самій сторінці немає лише «Переглянути». */
export function useActions(r: Rec | null, page = false): Actions {
  const [ask, setAsk] = useState<'' | 'del' | 'edit' | 'back' | 'share' | 'group' | 'study'>('');
  if (!r) return { menu: [], notice: null, edit: null };
  const proto = r.e === 'proto';
  const state = r.f.state ?? 'draft';
  const signed = proto && !r.f.draft;
  const locked = proto && ['replaced', 'cancelled'].includes(state);
  // Ці підписи ще можна зняти; затверджений протокол міняють лише новою редакцією.
  const review = signed && (state === 'filled' || state === 'checked');
  // Ревізії одного креслення архівують разом, а видаляють по одній.
  const revs = r.e === 'draw' ? revsOf(r) : [];
  const name = revs.length > 1 ? `${titleOf(r)}, ревізія ${r.f.rev || 'без позначки'}` : titleOf(r);
  const archive = (archived: boolean) => { for (const x of revs.length ? revs : [r]) if (!!x.f.archived !== archived) void save(x.e, x.id, { archived }); };
  const live1 = !r.deleted && !r.f.archived;
  // Людина з доступом до окремих записів править лише дозволені; створювати, видаляти й архівувати може власник бази.
  const own = !guest();
  const may = canEdit(r.id);
  const next = signed ? nextOf(r.id)[0] : undefined;
  const edit = !live1 || locked || !may || (r.e === 'study' && r.f.done) || (!own && signed && state === 'approved') ? null : () => {
    if (next) return go(pathOf(next, '/edit'));
    if (signed) return setAsk('edit');
    if (proto && r.f.body) startAt(r.id);
    go(pathOf(r, '/edit'));
  };
  const menu: Actions['menu'] = [];
  if (r.deleted) menu.push({ name: 'Відновити', go: () => void restore(r) });
  else {
    if (!page && proto && r.f.body) menu.push({ name: 'Переглянути', go: () => go(pathOf(r)) });
    if (live1 && review && may) menu.push({ name: SIGN[state], go: () => void signNext(r) });
    if (edit) menu.push({ name: 'Редагувати', go: edit });
    if (own && live1 && r.e === 'draw' && !r.f.draft) menu.push({ name: 'Нова ревізія', go: () => addRev(r) });
    if (own && live1 && r.e === 'draw' && drawGroups().length) menu.push({ name: 'Змінити групу', go: () => setAsk('group') });
    if (live1 && review && may) menu.push({ name: 'Повернути на доопрацювання', go: () => setAsk('back') });
    if (own && live1 && (proto || isKind(r.e)) && (proto || !r.f.draft)) menu.push({ name: 'Надати доступ', go: () => setAsk('share') });
    if (own && live1 && proto && r.f.body && !locked) menu.push({ name: 'Додати до дослідження', go: () => setAsk('study') });
    if (own && r.e === 'tpl') menu.push({ name: 'Створити копію', go: () => void copyTpl(r) });
    if (hasPage(r)) menu.push({ name: 'Скопіювати посилання', go: () => copyLink(r) });
    if (!own) { /* решта дій лише у власника */ } else if (r.f.archived) menu.push({ name: 'Повернути з архіву', go: () => archive(false) });
    else if (!r.f.draft && !isStd(r.id)) menu.push({ name: 'Архівувати', go: () => archive(true) });
    if (own && !(signed && state === 'cancelled') && !isStd(r.id)) menu.push({ name: signed ? 'Скасувати протокол' : 'Видалити', go: () => setAsk('del'), del: true });
  }
  const used = ask !== 'del' ? 0 : r.e === 'item' ? protosOf(r.id).length : isThing(r.e) ? usedIn(r.id).length : 0;
  const series = r.e === 'study' && ask === 'del' ? protosIn(r).length : 0;
  const no = () => setAsk('');
  const modal = ask === 'share' ? <ShareBox r={r} onClose={no} /> : ask === 'study' ? <ToStudy p={r} onClose={no} /> : ask === 'group' ? (
    <Modal title={`Група креслення ${titleOf(r)}`} onClose={no}><div class="a-g"><GroupChips s={DRAW_SET} value={r.f.group ?? ''} onPick={(group) => { for (const x of revs) void save('draw', x.id, { group }); }} /><div class="a-cs" data-no><Btn onClick={no}>Готово</Btn></div></div></Modal>
  ) : ask === 'del' ? (
    <Ask
      title={signed ? `Скасувати протокол ${name}?` : `${r.f.draft ? 'Видалити чернетку' : 'Видалити'} ${name}?`}
      text={signed ? 'Підписаний протокол не видаляють: він лишиться в списку зі станом «Скасовано» й причиною.' : `${used ? `Запис використано в інших: ${used}. Вони лишаться. ` : ''}${revs.length > 1 ? 'Інші ревізії лишаться. ' : ''}${series ? `Протоколи серії лишаться: ${series}. ` : ''}Відновити можна через фільтр «Видалені».`}
      yes={signed ? 'Скасувати протокол' : 'Видалити'} no="Не змінювати" why={signed ? 'Причина скасування' : undefined}
      onYes={(why) => {
        no();
        void (signed ? save(r.e, r.id, { state: 'cancelled', cancel: why }) : remove(r).then(() => toast({ text: `${name}: видалено`, act: 'Повернути', on: () => !!find(r.id)?.deleted, go: () => void restore(find(r.id) ?? r) })));
        if (page && !signed) go(`/${pathOf(r).split('/')[1]}`);
      }}
      onNo={no}
    />
  ) : ask === 'edit' && review ? (
    <Ask title={`Редагувати протокол ${name}?`} text="З першою зміною він повернеться до заповнення, а підписи буде знято. Якщо нічого не зміните, усе лишиться як є." yes="Редагувати" no="Не змінювати" onNo={no}
      onYes={() => { no(); startAt(r.id); go(pathOf(r, '/edit?re=1')); }} />
  ) : ask === 'edit' && state === 'approved' ? (
    <Ask title={`Редагувати протокол ${name}?`} text={`Його затверджено, тому з першою зміною з'явиться нова редакція з тим самим номером. Ця діятиме, доки нову не затвердять. Якщо нічого не зміните, нової редакції не буде.`} yes="Редагувати в новій редакції" no="Не змінювати" onNo={no}
      onYes={() => { no(); startRevision(r); }} />
  ) : ask === 'back' && review ? (
    <Ask title={`Повернути протокол ${name} на доопрацювання?`} text="Він повернеться до заповнення, підписи буде знято." why="Що виправити" yes="Повернути" no="Не змінювати" onNo={no} onYes={(why) => { no(); void reopen(r, why); }} />
  ) : null;
  const note = page && r.deleted ? (
    <div class="n-note"><p>{NAMES[r.e]} видалено.</p><div class="a-cs"><Btn second onClick={() => void restore(r)}>Відновити</Btn></div></div>
  ) : page && r.f.archived ? (
    <div class="n-note"><p>Запис в архіві: його не пропонують для вибору.</p><div class="a-cs"><Btn second onClick={() => archive(false)}>Повернути з архіву</Btn></div></div>
  ) : null;
  return { menu, notice: <>{modal}{note}</>, edit };
}

// ---- списки

const SHOW = [['', 'Усі'], ['draft', 'Чернетки'], ['arch', 'Архів'], ['gone', 'Видалені']].map(([v, name]) => ({ v, name }));
interface Col { k: string; name: string; get: (r: Rec, all?: boolean) => string; /** Значення для сортування, якщо показаний текст для цього не годиться. */ by?: (r: Rec) => By; /** Ключ людини, чию позначку показати поруч. */ who?: (r: Rec) => string; /** Показати не текстом. */ face?: (r: Rec) => preact.ComponentChildren }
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
  /** `chips` — вибір вкладками, завжди на видноті; `when` — чи доречний цей вибір за теперішнього стану решти. */
  drops?: { k: string; label: string; opts: () => { v: string; name: string; icon?: string }[]; is?: (r: Rec) => string; chips?: boolean; /** Вкладки груп: малюються окремо й не належать до фільтрів. */ tabs?: boolean; when?: (drop: Record<string, string>) => boolean }[];
  more?: preact.ComponentChildren;
}
const named = (rs: Rec[]) => rs.map((r) => ({ v: r.id, name: r.f.name as string }));
const col = (k: string, name: string, get: Col['get'] = (r) => String(r.f[k] ?? '')): Col => ({ k, name, get });
const MADE: Col = { ...col('at', 'Створено', (r) => (r.f.at ? day(r.f.at) : '')), by: (r) => r.f.at };
const STATE: Col = { ...col('state', 'Стан'), by: (r) => (r.deleted ? 'Видалено' : card(r).state?.text) };
/** Числа й дати порівнюються за значенням, решта — за тим, що показано. */
const ownBy = (r: Rec, x: Field): By => {
  const v = r.f[ownKey(x)];
  return x.ins?.length ? ownShow(r.f, x) : !x.k && x.ty === 0 ? num(v) : isSpan(x) ? span(v) : isMoment(x) ? String(v ?? '') : ownShow(r.f, x);
};
/** Поля всіх шаблонів цього виду записів; поле з тим самим ключем показано один раз. */
const fieldCols = (e: Kind): Col[] => {
  const seen = new Map<string, Col>();
  const tpls = recTpls(e).map((t) => ({ name: t.f.name as string, fields: titled(cardFields(t.f)).filter((x) => !x.off) }));
  for (const t of tpls) {
    for (const x of t.fields) {
      if (seen.has(x.id)) continue;
      const twin = tpls.some((y) => y.fields.some((z) => z.n === x.n && z.id !== x.id));
      seen.set(x.id, { ...col(x.id, twin ? `${x.n} (${t.name})` : x.n, (r) => {
        const own = ownFields(r.f).find((z) => z.id === x.id);
        return own ? ownShow(r.f, own) : '';
      }), by: (r) => { const own = ownFields(r.f).find((z) => z.id === x.id); return own && ownBy(r, own); } });
    }
  }
  return [...seen.values()];
};
const TPL = col('tpl', 'Шаблон', (r) => find(r.f.tpl ?? '')?.f.name ?? '');
const thingCols = (e: Thing): Col[] => [col('name', 'Назва'), ...fieldCols(e), TPL, col('used', 'Протоколів', (r) => String(usedIn(r.id).filter((p) => p.e === 'proto').length)), MADE, STATE];
const about = (r: Rec): string => {
  const x = subjectOf(r.f);
  return !x ? '' : x.e === 'item' ? typeName(x.f.type) : x.f.name;
};
export const LISTS: Record<string, ListDef> = {
  items: {
    e: 'item', title: 'Вироби', add: '+ Новий виріб', first: 'Номер', std: ['type', 'note', 'drawing', 'state'],
    cols: () => [col('type', 'Тип', (r) => typeName(r.f.type)), ...fieldCols('item'), col('drawing', 'Креслення', drawing), col('rev', 'Ревізія', revision), col('parent', 'У складі', (r) => parentsOf(r.id).map(titleOf).join(', ')), col('used', 'Протоколів', (r) => String(protosOf(r.id).length)), TPL, MADE, STATE],
    drops: [{ k: 'type', label: 'Усі типи', opts: typeOpts }, { k: 'tpl', label: 'Усі шаблони', opts: () => (recTpls('item').length > 1 ? named(recTpls('item')) : []) }],
  },
  protos: {
    e: 'proto', title: 'Протоколи', add: '+ Новий протокол', first: 'Номер', std: ['name', 'kind', 'item', 'ed', 'at', 'state'],
    cols: () => [
      col('name', 'Назва'), col('kind', 'Тип робіт', (r) => workName(r.f.kind)), col('item', 'Для чого', (r) => subjectOf(r.f)?.f.num ?? ''), col('about', 'Тип або назва', about), col('tpl', 'Шаблон', (r) => r.f.tplName ?? ''), col('note', 'Опис'),
      ...[['filled', 'Заповнив(-ла)'], ['checked', 'Перевірив(-ла)'], ['approved', 'Затвердив(-ла)']].map(([k, name]) => ({ ...col(k, name, (r) => signName(r.f[`sign.${k}`])), who: (r: Rec) => r.f[`sign.${k}`]?.by ?? '' })),
      col('ed', 'Редакція', (r) => String(r.f.ed ?? 1)), { ...MADE, name: 'Дата' }, STATE,
    ],
    drops: [{ k: 'kind', label: 'Усі типи робіт', opts: () => named(works()) }, { k: 'state', label: 'Усі стани', opts: () => STAGES.map(([v, name]) => ({ v, name })), is: stageOf}],
  },
  studies: {
    e: 'study', title: 'Дослідження', add: '+ Нове дослідження', first: 'Номер', std: ['name', 'done', 'lead', 'start', 'state'],
    cols: () => [col('name', 'Назва'), { ...col('done', 'Затверджено протоколів', (r) => String(studyCount(r).ok)), by: (r) => { const n = studyCount(r); return n.all ? n.ok / n.all : -1; }, face: (r) => <Progress r={r} /> }, { ...col('lead', 'Відповідає', (r) => personName(r.f.lead ?? '')), who: (r) => r.f.lead ?? '' }, { ...col('start', 'Почато', (r) => (r.f.start ? date(r.f.start) : '')), by: (r) => r.f.start }, col('goal', 'Мета'), MADE, STATE],
    drops: [{ k: 'state', label: 'Усі стани', opts: () => [{ v: 'go', name: 'Тривають' }, { v: 'end', name: 'Завершені' }, { v: 'draft', name: 'Чернетки' }], is: (r) => (r.f.draft ? 'draft' : r.f.done ? 'end' : 'go') }],
  },
  draws: { e: 'draw', title: 'Креслення', add: '+ Нове креслення', first: 'Номер', std: ['name', 'rev', 'date', 'items', 'state'],
    cols: () => [...thingCols('draw').slice(0, -2), { ...col('items', 'Вироби', (r, all) => String(new Set((all ? revsOf(r) : [r]).flatMap(itemsBy)).size || '')), by: (r) => new Set(revsOf(r).flatMap(itemsBy)).size }, MADE, STATE],
    drops: [{ k: 'group', label: 'Група', tabs: true, opts: () => [], is: (r) => r.f.group || LOOSE }, { k: 'state', label: 'Усі стани', opts: () => [{ v: 'cur', name: 'Чинні' }, { v: 'old', name: 'Замінені' }, { v: 'draft', name: 'Чернетки' }], is: revStage }, { k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('draw')) }] },
  lots: { e: 'lot', title: 'Матеріали', add: '+ Новий матеріал', first: 'Номер', std: ['name', 'maker', 'batch', 'state'], cols: () => thingCols('lot'), drops: [{ k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('lot')) }] },
  tools: { e: 'tool', title: 'Обладнання', add: '+ Нове обладнання', first: 'Номер', std: ['name', 'sort', 'serial', 'state'], cols: () => thingCols('tool'), drops: [{ k: 'tpl', label: 'Усі шаблони', opts: () => named(recTpls('tool')) }] },
  tpls: {
    e: 'tpl', title: 'Шаблони', add: '+ Новий шаблон', first: 'Назва', std: ['for', 'kind', 'rev', 'state'],
    cols: () => [col('for', 'Для чого', (r) => (r.f.for ? card(r).l1 : `Протокол: ${r.f.type ? typeName(r.f.type).toLowerCase() : 'усі типи виробів'}`)), col('kind', 'Тип робіт', (r) => (r.f.for ? '' : workName(r.f.kind))), col('rev', 'Редакція', (r) => String(r.f.rev ?? 1)), MADE, STATE],
    drops: [{ k: 'for', label: 'Для чого шаблон', chips: true, opts: () => [{ v: 'proto', name: 'Протоколи', icon: ICONS.protos }, ...KINDS.map((e) => ({ v: e, name: THING[e].many, icon: REC_ICON[e] }))], is: (r) => r.f.for || 'proto' }, { k: 'kind', label: 'Усі типи робіт', opts: () => named(works()), when: (d) => !d.for || d.for === 'proto' }],
  },
  cmp: { e: 'cmp', title: 'Порівняння', add: '+ Нове порівняння', first: 'Назва', std: ['type', 'items', 'state'], cols: () => [col('type', 'Тип виробу', (r) => typeName(r.f.type)), col('items', 'Вироби', (r) => (r.f.items ?? []).map((i: string) => get('item', i)?.f.num ?? '?').join(', ')), MADE, STATE] },
};

const kept: Record<string, { q: string; show: string; drop: Record<string, string> }> = {};

/** `kids` — скільки записів безпосередньо входить у цей. */
/** Коли запис створено. Нова редакція протоколу лишається на місці першої. */
function bornAt(r: Rec): number {
  let x = r;
  for (let i = 0; i < 99 && x.f.prev; i++) { const p = find(x.f.prev); if (!p) break; x = p; }
  return x.f.at ?? 0;
}

interface Line { r: Rec; depth: number; kids: number; /** Рядок ревізії під її кресленням. */ rev?: boolean; /** Рядок «+ Нова ревізія». */ add?: boolean; /** Місце в дереві: той самий запис може стояти під кількома. */ at: string }

/** `shut` — записи, під якими вкладене згорнуто. Те, що входить у виріб чи обладнання, стоїть одразу під ним; якщо верхнього запису в списку немає, то окремо. Запис, що входить у кілька, стоїть під кожним. */
function nest(rows: Rec[], shut: string[], sorted: boolean): Line[] {
  const here = new Map(rows.map((r) => [r.id, r]));
  const rank = new Map(sorted ? rows.map((r, i) => [r.id, i]) : []);
  // Вкладене лишається під своїм записом, а між собою стоїть у вибраному порядку.
  const kids = new Map(rows.map((r) => [r.id, partsOf(r.f).map((p) => here.get(p.item)).filter((x): x is Rec => !!x).sort((a, b) => (sorted ? rank.get(a.id)! - rank.get(b.id)! : 0))]));
  const inner = new Set([...kids.values()].flat().map((r) => r.id));
  const out: Line[] = [];
  const seen = new Set<string>();
  const add = (r: Rec, above: string[], hidden = false) => {
    if (above.includes(r.id)) return;
    seen.add(r.id);
    const own = kids.get(r.id)!;
    const path = [...above, r.id];
    if (!hidden) out.push({ r, depth: above.length, kids: own.length, at: path.join() });
    own.forEach((x) => add(x, path, hidden || shut.includes(r.id)));
  };
  rows.filter((r) => !inner.has(r.id)).forEach((r) => add(r, []));
  // Після обміну два вироби можуть опинитися один в одному: такі теж не губляться.
  rows.forEach((r) => seen.has(r.id) || add(r, []));
  return out;
}
/** Креслення одним рядком, під ним — його ревізії. `open` — креслення, у яких ревізії розгорнуто. */
function byRevs(rows: Rec[], open: string[], add: boolean): Line[] {
  const groups = new Map<Rec, Rec[]>();
  for (const r of rows) {
    const k = revsOf(r)[0] ?? r;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].flatMap((list): Line[] => {
    const cur = curRev(list[0]);
    const r = list.includes(cur) ? cur : list.sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0))[0];
    const head: Line = { r, depth: 0, kids: list.length > 1 ? list.length : 0, at: r.id };
    if (!head.kids || !list.some((x) => open.includes(x.id))) return [head];
    return [head, ...revsOf(r).filter((x) => list.includes(x)).map((x) => ({ r: x, depth: 1, kids: 0, rev: true, at: `${r.id},${x.id}` })), ...(add ? [{ r, depth: 1, kids: 0, add: true, at: `${r.id}+` }] : [])];
  });
}
/** Відкриває форму нової ревізії; якщо її вже розпочато, то ту саму чернетку. */
function addRev(r: Rec): void {
  const begun = revsOf(r).find((x) => x.f.draft);
  go(begun ? pathOf(begun, '/edit') : newPath('draw', `?prev=${curRev(r).id}`));
}

/** Лінії рівнів, як у бічному меню: кожна йде від середини фото вищого виробу. */
const Lines = ({ depth }: { depth: number }) => <>{Array.from({ length: depth }, (_, i) => <i key={i} class="x-tl" style={{ '--i': i }} aria-hidden="true" />)}</>;

function Row({ r, cols, wide, depth, rev, fold }: { r: Rec; cols: Col[]; wide: boolean; depth: number; rev?: boolean; fold: preact.ComponentChildren }) {
  const a = useActions(r);
  const c = rev ? { ...card(r), title: revName(r), l1: '', l2: [r.f.date && date(r.f.date), r.f.changed].filter(Boolean).join(', ') } : card(r);
  // Назва й ревізія вже стоять у рядку креслення або в першому стовпці.
  const text = (x: Col) => (rev && (x.k === 'rev' || (x.k === 'name' && r.f.name === curRev(r).f.name)) ? '' : x.get(r, !rev));
  const open = () => go(r.f.draft && !(r.e === 'proto' && r.f.back) ? pathOf(r, '/edit') : pathOf(r));
  const state = r.deleted ? { text: 'Видалено', tone: '' as const } : c.state;
  const menu = <Menu plain label={`Дії: ${c.title}`} items={a.menu} />;
  if (!wide) {
    return (
      <>
        <div class="a-rw" data-in={depth ? 'yes' : undefined} style={{ '--d': depth }}><Lines depth={depth} /><button type="button" class="a-row" onClick={r.deleted ? undefined : open}>{!rev && <Thumb c={c} tpl={r.e === 'tpl'} />}<CardText c={c} /><Chip s={state} /></button>{fold}{menu}</div>
        {a.notice}
      </>
    );
  }
  return (
    <>
      <tr>
        <th scope="row" data-in={depth ? 'yes' : undefined} style={{ '--d': depth }}><Lines depth={depth} />{depth > 0 && <span class="a-vh">Входить у запис вище: </span>}<div class="a-tn">{!rev && <Thumb c={c} />}{r.deleted ? c.title : <button type="button" onClick={open}>{c.title}</button>}{fold}</div></th>
        {cols.map((x) => <td key={x.k}>{x.k === 'state' ? <Chip s={state} /> : x.face ? x.face(r) : x.who?.(r) ? <Who id={x.who(r)} name={text(x)} /> : <Long>{text(x)}</Long>}</td>)}
        <td class="a-tm">{menu}{a.notice}</td>
      </tr>
    </>
  );
}

/** Довгий список малюється частинами: наступна з'являється, щойно до неї догортають. */
const PART = 120;
function useParts(total: number) {
  const [max, set] = useState(PART);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (total <= max || !end.current) return;
    const o = new IntersectionObserver((x) => x.some((e) => e.isIntersecting) && set(max + PART), { rootMargin: '1500px' });
    o.observe(end.current);
    return () => o.disconnect();
  }, [total, max]);
  return { max, end: total > max && <div ref={end} aria-hidden="true" /> };
}

const ALL = 'Усі стани';
/** Відкрити список протоколів, звужений до одного стану. */
export const showState = (state: string): void => void (kept.protos = { q: '', show: '', drop: { state } });

export function List({ page, wide }: { page: string; wide: boolean }) {
  useStore();
  const def = LISTS[page];
  const base = def;
  // Вкладку вибрано завжди; решта фільтрів може бути порожня.
  const kinds = def.drops?.find((d) => d.chips);
  const tab = (drop: Record<string, string> = {}) => (kinds ? { [kinds.k]: drop[kinds.k] || kinds.opts()[0].v } : {});
  const clean = () => ({ q: '', show: '', drop: { ...tab(st.drop), ...(st.drop.group && { group: st.drop.group }) } as Record<string, string> });
  const [st, set] = useState(() => kept[page] ?? { q: '', show: '', drop: tab() as Record<string, string> });
  const picked = Object.entries(st.drop).filter(([k, v]) => v && k !== kinds?.k && k !== 'group').length + +!!st.show;
  const grouped = page === 'draws';
  const so = useSort(page);
  const put = (x: Partial<typeof st>) => set((kept[page] = { ...st, ...x }));
  const pool = every(base.e).filter((r) => (st.show === 'gone' ? r.deleted : !r.deleted && (st.show === 'arch' ? r.f.archived : st.show === 'draft' ? r.f.draft : !r.f.archived)));
  const fits = (r: Rec, k: string, v: string) => !v || (base.drops?.find((d) => d.k === k)?.is?.(r) ?? r.f[k]) === v;
  // Групу могли видалити або перейменувати на іншому пристрої.
  const loose = grouped && pool.some((r) => !r.f.group);
  const group = grouped && (drawGroups().includes(st.drop.group) || (st.drop.group === LOOSE && loose && drawGroups().length)) ? st.drop.group : '';
  const found = pool.filter((r) => !group || (r.f.group || LOOSE) === group).filter((r) => Object.entries(st.drop).filter(([k]) => k !== 'group').every(([k, v]) => fits(r, k, v))).map((r) => ({ r, c: card(r) }))
    .filter((x) => !st.q.trim() || matches(x.c, st.q.trim())).sort((a, b) => bornAt(b.r) - bornAt(a.r) || (b.r.f.ed ?? 1) - (a.r.f.ed ?? 1) || b.c.title.localeCompare(a.c.title, 'uk', { numeric: true })).map((x) => x.r);
  // Знайдене пошуком або фільтром видно завжди, навіть якщо верхній запис згорнуто.
  const narrow = !!st.q.trim() || picked > 0;
  const shut = getLocal<string[]>(`fold.${page}`, []);
  // Ревізії згорнуто, доки людина їх не розгорне; пам'ятається будь-яка з них, бо чинна змінюється.
  const opened = getLocal<string[]>('open.draws', []);
  const fold = ({ r, kids }: Line) => {
    if (kids && grouped) {
      const ids = revsOf(r).map((x) => x.id);
      const on = ids.some((x) => opened.includes(x));
      return <button type="button" class="x-fold" aria-expanded={on} aria-label={`${card(r).title}: ${on ? 'згорнути' : 'розгорнути'} ревізії, ${kids}`} title={on ? 'Згорнути ревізії' : 'Розгорнути ревізії'} onClick={() => void setLocal('open.draws', on ? opened.filter((x) => !ids.includes(x)) : [...opened, r.id])}><Icon d={ACT.fold} />{kids}</button>;
    }
    if (!kids || narrow) return null;
    const off = shut.includes(r.id);
    const name = `${card(r).title}: ${off ? 'розгорнути' : 'згорнути'} вкладене, ${kids}`;
    return <button type="button" class="x-fold" aria-expanded={!off} aria-label={name} title={off ? 'Розгорнути вкладене' : 'Згорнути вкладене'} onClick={() => void setLocal(`fold.${page}`, off ? shut.filter((x) => x !== r.id) : [...shut, r.id])}><Icon d={ACT.fold} />{kids}</button>;
  };
  const none = !all(base.e).length;
  const can = def.cols();
  const own = getLocal<string[] | null>(`cols.${page}`, null);
  // Доки стовпців не вибрано, за вибраним шаблоном таблиця показує його поля.
  const byTpl = isThing(base.e) || base.e === 'item' ? cardFields(find(st.drop.tpl ?? '')?.f ?? {}).filter((x) => !x.off && !x.k).slice(0, 5).map((x) => x.id) : [];
  const chosen = own ?? (byTpl.length ? [base.e === 'item' ? 'type' : 'name', ...byTpl, 'state'] : def.std.filter((k) => k !== 'ed' || pool.some((r) => (r.f.ed ?? 1) > 1)));
  const o = useOrder(page, can.map((x) => x.k), (k) => chosen.includes(k));
  const sorted = o.order.map((k) => can.find((x) => x.k === k)!);
  const cols = sorted.filter((x) => chosen.includes(x.k));
  // Стовпець, якого зараз не видно, порядку не змінює.
  const by = so.now?.k === '_' ? titleOf : cols.filter((x) => x.k === so.now?.k).map((x) => x.by ?? x.get).at(0);
  const rows = by ? found.map((r) => ({ r, x: by(r) })).sort((a, b) => compare(a.x, b.x, so.now!.down)).map((x) => x.r) : found;
  const tree: Line[] = grouped ? byRevs(rows, opened, !guest() && !st.show) : base.e === 'item' || base.e === 'tool' ? nest(rows, narrow ? [] : shut, !!by) : rows.map((r) => ({ r, depth: 0, kids: 0, at: r.id }));
  const parts = useParts(tree.length);
  const part = tree.slice(0, parts.max);
  const w = useWidths(page, ['_', ...cols.map((x) => x.k)], 48);
  const columns = (
    <Drop id="cols" kind="a-b a-b2 x-cols-b" label="Стовпці" hint="Стовпці таблиці" pan="x-cols" face={<Icon d={ICONS.gear} />}>{() => (
      <>
        <h2>Стовпці таблиці</h2>
        <div>{sorted.map((x) => <div class="x-colr" key={x.k}><label class="b-ck"><input type="checkbox" checked={chosen.includes(x.k)} onChange={() => void setLocal(`cols.${page}`, chosen.includes(x.k) ? chosen.filter((k) => k !== x.k) : [...chosen, x.k])} /><span>{x.name}</span></label>{chosen.includes(x.k) && ([[-1, 'раніше', ACT.left], [1, 'далі', ACT.right]] as const).map(([by, where, d]) => <button type="button" class="b-i" key={by} aria-label={`${x.name}: ${where}`} title={`Перемістити ${where}`} disabled={cols.at(by < 0 ? 0 : -1) === x} onClick={() => void o.step(x.k, by)}><Icon d={d} size={18} /></button>)}</div>)}</div>
        {(own || o.own || w.on) && <div class="a-cs">{own && <Link onClick={() => void setLocal(`cols.${page}`, null)}>Повернути типові</Link>}{o.own && <Link onClick={() => void o.reset()}>Повернути типовий порядок</Link>}{w.on && <Link onClick={w.reset}>Повернути типову ширину</Link>}</div>}
        <p>{def.first} є завжди. Порядок і ширину можна змінити й у самій таблиці: потягніть заголовок стовпця або його межу. Натискання на заголовок сортує. Вибір діє лише на цьому пристрої.</p>
      </>
    )}</Drop>
  );
  const actions = <div class="a-cs">{wide && columns}{wide && page === 'protos' && !guest() && <Btn second onClick={() => go('/setup/tpls')}>Шаблони</Btn>}{!guest() && <Btn onClick={() => go(newPath(def.e, page === 'tpls' && st.drop.for ? `?for=${st.drop.for}` : page !== 'tpls' && (st.drop.tpl || group.trim()) ? `?${new URLSearchParams({ ...(st.drop.tpl && { tpl: st.drop.tpl }), ...(group.trim() && { group }) })}` : ''))}>{def.add}</Btn>}</div>;
  // Чернетки, архів і видалене — теж стани. У протоколів чернетка вже є серед станів заповнення.
  const stages = def.drops?.find((d) => d.k === 'state')?.opts() ?? [];
  const states = [{ v: '', name: ALL }, ...stages, ...SHOW.filter((x) => x.v && !(x.v === 'draft' && stages.length)).map((x) => ({ v: `show:${x.v}`, name: x.name }))];
  const state = <Select key="state" label={ALL} value={st.show ? `show:${st.show}` : st.drop.state ?? ''} opts={states} onPick={(v) => { const show = v.startsWith('show:') ? v.slice(5) : ''; put({ show, drop: { ...st.drop, state: show ? '' : v } }); }} />;
  const drops = <>{def.drops?.filter((d) => !d.chips && !d.tabs && d.k !== 'state' && (d.when?.(st.drop) ?? true) && d.opts().length > 0).map((d) => <Select key={d.k} label={d.label} value={st.drop[d.k] ?? ''} opts={[{ v: '', name: d.label }, ...d.opts()]} onPick={(v) => put({ drop: { ...st.drop, [d.k]: v } })} />)}{state}</>;
  const tools = (
    <>
      {kinds && <PickTabs label={kinds.label} at={st.drop[kinds.k] ?? ''} tabs={kinds.opts().map((x: Opt) => [x.v, x.name, pool.filter((r) => fits(r, kinds.k, x.v) && (!st.q.trim() || matches(card(r), st.q.trim()))).length, 'calm', x.icon])} onPick={(v) => put({ drop: { [kinds.k]: v } })} />}
      {grouped && !(guest() && !drawGroups().length) && <GroupTabs s={DRAW_SET} at={group} loose={loose} onPick={(g) => put({ drop: { ...st.drop, group: g } })} count={(g) => byRevs(pool.filter((r) => !g || (r.f.group || LOOSE) === g), [], false).length} />}
      <div class="a-flt">
        <div class="x-q"><input class="a-find" type="search" aria-label="Пошук" placeholder="Номер, назва, опис" value={st.q} onInput={(e) => put({ q: e.currentTarget.value })} />
          {!wide && <Drop id="flt" kind="a-b a-b2 x-cols-b" label={`Фільтри й порядок${picked ? `, вибрано: ${picked}` : ''}`} pan="x-flt" face={<><Icon d={ICONS.filter} />{picked > 0 && <i class="x-dot" />}</>}>{() => (
            <div class="x-fs1">{drops}<Select label="Порядок" value={by ? `${so.now!.k}${so.now!.down ? '-' : '+'}` : ''} opts={[{ v: '', name: 'Спершу нові' }, ...[{ k: '_', name: def.first }, ...cols].flatMap((x) => [{ v: `${x.k}+`, name: `${x.name}: за зростанням` }, { v: `${x.k}-`, name: `${x.name}: за спаданням` }])]} onPick={(v) => so.set(v ? { k: v.slice(0, -1), down: v.endsWith('-') } : null)} /></div>
          )}</Drop>}</div>
        {wide && drops}
        {group.trim() && !guest() && <GroupActions s={DRAW_SET} at={group} n={pool.filter((r) => r.f.group === group).length} onGo={(g) => put({ drop: { ...st.drop, group: g } })} />}
      </div>
    </>
  );
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>{def.title}</h1>{actions}</div>{tools}</div>
      {rows.length > 0 && (wide
        ? <div class={w.on ? 'a-box x-fix' : cols.length > 6 ? 'a-box x-many-c' : 'a-box'}><table class="a-t" ref={w.ref} style={w.style}>{w.cols}<thead><tr><th scope="col" {...so.th('_')}>{so.button('_', def.first)}{w.grip('_', def.first)}</th>{cols.map((x) => <th scope="col" key={x.k} {...so.th(x.k)} {...o.head(x.k)}>{o.handle(x.k, x.name, so.face(x.k, x.name), { go: () => so.next(x.k), hint: so.hint(x.k) })}{w.grip(x.k, x.name)}</th>)}<th scope="col" class="a-tm"><span class="a-vh">Дії</span></th></tr></thead><tbody>{part.map((x) => (x.add ? <tr key={x.at}><td class="x-rva" colSpan={cols.length + 2}><Link onClick={() => addRev(x.r)}>+ Нова ревізія {titleOf(x.r)}</Link></td></tr> : <Row key={x.at} r={x.r} cols={cols} wide depth={x.depth} rev={x.rev} fold={fold(x)} />))}</tbody></table></div>
        : <div class="a-box">{part.map((x) => (x.add ? <div class="x-rva" key={x.at}><Link onClick={() => addRev(x.r)}>+ Нова ревізія {titleOf(x.r)}</Link></div> : <Row key={x.at} r={x.r} cols={cols} wide={false} depth={x.depth} rev={x.rev} fold={fold(x)} />))}</div>)}
      {parts.end}
      {!rows.length && ((none || ((kinds || group) && !narrow))
        ? <div class="a-box"><Nothing art={['protos', 'studies', 'tpls', 'draws', 'cmp'].includes(page) ? 'doc' : 'box'} title={page === 'items' ? 'Виробів ще немає' : page === 'protos' ? 'Протоколів ще немає' : page === 'cmp' ? 'Порівнянь ще немає' : page === 'tpls' ? 'Таких шаблонів ще немає' : group.trim() ? 'У групі ще немає креслень' : 'Записів ще немає'} text={guest() ? undefined : `Натисніть «${def.add}» вгорі сторінки.`} /></div>
        : <div class="a-box"><Nothing art="find" title="Нічого не знайдено" text={narrow ? 'Перевірте номер або приберіть фільтри.' : undefined}>{narrow && <Link onClick={() => put(clean())}>Прибрати пошук і фільтри</Link>}</Nothing></div>)}
    </>
  );
}

// ---- історія

const FIELD: Record<string, string> = { num: 'Номер', type: 'Тип', note: 'Опис', drawing: 'Креслення', rev: 'Ревізія', date: 'Дата', author: 'Розробив(-ла)', files: 'Файли', changed: 'Що змінено', group: 'Група', goal: 'Мета', lead: 'Відповідає', start: 'Почато', end: 'Висновок', done: 'Завершення', urls: 'Зовнішні посилання', photos: 'Фото', name: 'Назва', maker: 'Постачальник', batch: 'Партія', left: 'Кількість', sort: 'Вид', serial: 'Заводський №', url: 'Посилання', fields: 'Поля', tpl: 'Шаблон', kind: 'Тип робіт', state: 'Стан', archived: 'Архів', body: 'Кроки й поля', item: 'Виріб' };
export function History({ r, v }: { r: Rec; v: number }) {
  const [rows, set] = useState<[string, string, string, string][]>([]);
  // У людини з доступом до окремих записів історії немає: вона отримує лише поточні значення.
  const off = !!guest();
  useEffect(() => {
    if (off) return;
    void history(r).then((h) => {
      const out: [string, string, string, string][] = [];
      for (const c of h) {
        const what = c.field === '_deleted' ? (c.value ? 'Видалено' : 'Відновлено') : c.field === 'archived' ? (c.value ? 'В архів' : 'З архіву') : c.field.startsWith('part.') ? 'Що входить' : c.field.startsWith('pr.') ? 'Склад серії' : c.field.startsWith('link.') ? 'Прив\'язки' : c.field.startsWith('v.0.x.') ? 'Поля шаблону' : FIELD[c.field];
        if (!what) continue;
        const at = hlcTime(c.hlc);
        const key = when(at);
        const line = `${what}`;
        const who = personName(c.by ?? '');
        const last = out.at(-1);
        const k = `${key}${who ? `, ${who}` : ''}`;
        if (last && last[0] === k) {
          if (!last[1].split(', ').includes(line)) last[1] += `, ${line}`;
        } else out.push([k, line, key, c.by ?? '']);
      }
      set(out);
    });
  }, [r.id, v]);
  if (off) return null;
  return <Sec title="Історія"><div class="a-box">{rows.slice(0, 30).map(([a, b, at, by]) => <div class="a-kv" key={a}><span>{at}<Who id={by} /></span><strong>{b}</strong></div>)}{!rows.length && <Empty>Змін ще немає</Empty>}</div></Sec>;
}

// ---- згадки

/** Усе, що протокол записав саме про цей запис: заміри, рішення, фото. */
const Told = ({ m: { secs, fields } }: { m: Mention }) => (
  <>
          {secs.map((s, n) => (
            <>
              {secs[n - 1]?.gid !== s.gid && <div class="a-kv x-ms"><span>{s.title.split(': ').filter((_, i, a) => i === a.length - 1 || s.title.startsWith('Замір') && !i).join(': ')}</span></div>}
              {[
                ...(s.cells ?? []).map((c) => [c.name || 'Значення', c.value, c.bad] as const),
                ...(s.table?.head[2] === 'Факт' ? s.table.rows.map((x) => [x[0].text, [x[2].text, x[1].text && `(${x[1].text})`].filter(Boolean).join(' '), x[2].bad] as const)
                  : (s.table?.rows ?? []).map((x, i) => [[s.sub, `рядок ${i + 1}`].filter(Boolean).join(', '), x.map((c, j) => c.text && `${s.table!.head[j]}: ${c.text}`).filter(Boolean).join('; '), x.some((c) => c.bad)] as const)),
                ...(s.opts ? [[s.sub || 'Рішення', s.opts.find((o) => o.on)?.name ?? '', false] as const] : []),
                ...(s.text !== undefined ? [[s.sub || 'Примітка', s.text, false] as const] : []),
              ].map(([d, t, bad], i) => <div class="a-kv" key={i}><span>{d}</span><strong class={bad ? 'n-e' : ''}>{t}</strong></div>)}
              {s.photos && <div class="a-phs a-pad">{s.sub && <span class="x-l x-sub">{s.sub}</span>}{s.photos.map((x, i) => <PhotoButton key={x.n} photos={s.photos!} i={i}><img class="a-pic" src={x.t} alt="" /></PhotoButton>)}</div>}
            </>
          ))}
          {fields.length > 0 && <div class="a-kv"><span>Вибрано в полях</span><strong>{fields.join('; ')}</strong></div>}
  </>
);

/** Один рядок на протокол: остання редакція, попередні згорнуто. */
interface Line1 { last: Rec; old: Rec[] }
function linesOf(list: Rec[]): Line1[] {
  const have = new Map(list.map((p) => [p.id, p]));
  const next = new Map(list.filter((p) => have.has(p.f.prev)).map((p) => [p.f.prev as string, p]));
  return list.filter((p) => !next.has(p.id)).map((last) => {
    const old: Rec[] = [];
    for (let p = have.get(last.f.prev); p && !old.includes(p); p = have.get(p.f.prev)) old.push(p);
    return { last, old };
  });
}
const protoRow = (p: Rec, own: boolean, extra = '') => <RecRow key={p.id} r={p} onClick={() => go(pathOf(p, own && p.f.draft && !p.f.back ? '/edit' : extra))} />;

/** Сторінка запису. Вироби, матеріали, обладнання й креслення влаштовано однаково. */
/** Рядок зв'язку. `bad` — застереження біля запису; без `r` видно лише `name` і `note`. */
interface Rel { id: string; r?: Rec | null; kind?: string; name?: string; note?: string; bad?: string }
type Group = [title: string, list: Rel[]];
const TAB: [string, string, string][] = [['', 'Огляд', TAB_ICON.sum], ['protos', 'Протоколи', ICONS.protos], ['log', 'Історія', ICONS.history]];
function RecPage({ r, tab, v, sub, revs, add, why, data, groups, files, url, ver }: { r: Rec; tab: string; v: number; sub: string; /** Перехід між ревізіями. */ revs?: preact.ComponentChildren; add?: preact.ComponentChildren; why?: string; data: [string, preact.ComponentChildren][]; groups: Group[]; files?: preact.ComponentChildren; url?: preact.ComponentChildren; ver: Rec[] }) {
  const a = useActions(r, true);
  const told = new Map(mentions(r).map((m) => [m.p.id, m]));
  const lines = linesOf([...new Set([...ver, ...[...told.values()].map((m) => m.p)])].sort((x, y) => (y.f.at ?? 0) - (x.f.at ?? 0)));
  const mine = new Set(ver.map((p) => p.id));
  const at = TAB.some(([k]) => k === tab) ? tab : '';
  const some = groups.filter(([, list]) => list.length);
  const fresh = a.edit && !guest() && !r.f.draft;
  const made = [find(r.f.tpl ?? '') && `Шаблон «${find(r.f.tpl)!.f.name}»`, r.f.at && `створено ${day(r.f.at)}`].filter(Boolean).join(', ');
  return (
    <>
      <Head title={titleOf(r)} sub={sub} photos={r.f.photos} below={<>{why && <p>{why}</p>}{a.notice}{revs}<Tabs label="Розділи запису" base={pathOf(r).slice(1)} at={at} tabs={TAB.map(([k, name, icon]) => [k, name, k === 'protos' ? lines.length : 0, 'calm', icon])} /></>}>
        <Chip s={card(r).state} />{fresh && <NewProto second go={() => go(newPath('proto', `?item=${r.id}`))} />}{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}{a.edit && add}{!r.deleted && <CopyLink r={r} />}<Menu label="Інші дії" items={a.menu} />
      </Head>
      {at === 'log' ? <div class="a-td a-one"><History r={r} v={v} /></div>
        : at === 'protos' ? (
          <div class="a-td a-one">
            {lines.map(({ last, old }) => {
              const m = told.get(last.id);
              return (
                <div class="a-box x-pl" key={last.id}>
                  {protoRow(last, mine.has(last.id), m && (m.secs.length || m.fields.length) ? `?part=${r.id}` : '')}
                  {m && <Told m={m} />}
                  {old.length > 0 && <details><summary>{`Попередні редакції: ${old.length}`}</summary>{old.map((p) => protoRow(p, false))}</details>}
                </div>
              );
            })}
            {!lines.length && <div class="a-box"><Nothing art="doc" title="Протоколів ще немає" text="Тут з'являться протоколи цього запису й усе, що в них про нього записано." /></div>}
          </div>
        ) : (
          <div class="a-two">
            <div class="a-g x-dl">
              {files}
              {data.some(([, x]) => x) && <Sec title="Дані"><Kv rows={data} /></Sec>}
              {url}
              {made && <p class="x-made">{made[0].toUpperCase() + made.slice(1)}</p>}
              <Trends list={lines.map(({ last: p }) => ({ p, secs: p.f.item === r.id ? sections(p.f) : told.get(p.id)?.secs ?? [] }))} />
            </div>
            <div class="a-g">
              {lines[0] && <Sec title="Останній протокол" action={lines.length > 1 && <Link onClick={() => go(pathOf(r, '/protos'))}>{`Усі протоколи: ${lines.length}`}</Link>}><div class="a-box">{protoRow(lines[0].last, mine.has(lines[0].last.id))}</div></Sec>}
              {some.length > 0 && <Sec title="Зв'язки"><div class="a-box x-rel">{some.map(([t, list]) => <div role="group" aria-label={t} key={t}><h3>{t}</h3>{list.map((x) => (x.r ? <RecRow key={x.id} r={x.r} onClick={() => go(pathOf(x.r!))} extra={x.bad ? <span data-bad="bad">{x.bad}</span> : !guest() && x.r.e === 'draw' && revStage(x.r) === 'old' && <span>Чинна ревізія: {curRev(x.r).f.rev || 'без позначки'}</span>} /> : <div class="a-row" key={x.id}><span class="a-rt">{x.name && <strong>{x.name}</strong>}<span>{x.note}</span></span></div>))}</div>)}</div></Sec>}
            </div>
          </div>
        )}
      {at === '' && <Comments key={r.id} r={r} />}
    </>
  );
}
const LATE = 'Запис ще не отримано з іншого пристрою';
/** `f` — запис, у якому збережено прив'язки: він пам'ятає вид запису, якого ще немає на пристрої. */
const rels = (ids: string[], f: Fields = {}): Rel[] => [...new Set(ids)].map((id) => {
  const r = find(id);
  return r ? { id, r, kind: r.e, bad: r.deleted ? 'Запис видалено' : '' } : { id, kind: f[`link.${id}`], note: LATE };
});
const partRels = (f: Fields, e: 'item' | 'tool'): Rel[] => partsOf(f).map((p) => {
  const r = p.item ? find(p.item) : null;
  if (!r) return { id: p.slot, name: typeName(p.type) || 'Без типу', note: p.item ? LATE : 'Ще не вибрано' };
  return { id: p.slot, r, bad: r.deleted ? 'Запис видалено' : !guest() && e === 'item' && !protosOf(r.id).length && !protosWith(r.id).length ? 'Встановлено без протоколу' : '' };
});
const byKind = (list: Rel[]): Group[] => [...KINDS.map((e): Group => [THING[e].many, list.filter((x) => x.kind === e)]), ['Інші прив\'язки', list.filter((x) => !KINDS.includes(x.kind as Kind) && x.kind !== 'tpl')]];

// ---- виріб

export function ItemPage({ id, tab }: { id: string; tab: string }) {
  const v = useStore();
  const r = get('item', id);
  if (!r) return <Missing />;
  const f = r.f;
  const own = protosOf(id);
  const inside = partsOf(f).map((p) => p.item);
  const uses = [...usesOf(f), ...linkedFrom(id).map((x) => x.id)].filter((x) => !inside.includes(x));
  const through = [...new Set([...own, ...protosWith(id)].flatMap((p) => usesOf(p.f)))].filter((x) => !uses.includes(x) && isThing(find(x)?.e));
  const data: [string, string][] = [...ownFields(f).map((x) => [x.n, ownShow(f, x)] as [string, string]), ['Креслення', f.drawing], ['Ревізія', f.rev]];
  return <RecPage r={r} v={v} tab={tab} ver={own} sub={typeName(f.type) || 'Тип не вказано'} why={itemState(r).why}
    data={data.some(([, x]) => x) ? data : [['Тип', typeName(f.type)]]}
    groups={[['Входить у', rels(parentsOf(id).map((x) => x.id))], ['Складається з', partRels(f, 'item')], ...byKind(rels(uses, f)), ['Використано в протоколах', rels(through)]]} />;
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
    note: numberTaken({ e, id, prev: f.prev }, f.num ?? '') ? 'Такий номер уже є.' : form.auto && !own ? 'Надано за правилом, можна змінити.' : '',
    bad: numberTaken({ e, id, prev: f.prev }, f.num ?? ''),
  };
}

export function ItemForm({ id, query }: { id: string; query: URLSearchParams }) {
  const v = useStore();
  const form = useForm('item', id, () => {
    const asked = find(query.get('tpl') ?? '');
    const type = query.get('type') || asked?.f.type || '';
    const t = asked ?? itemTpls(type)[0] ?? find(STD.item);
    return { type, num: freeNumber('item', get('type', type)?.f.mark, id), drawing: '', rev: '', photos: [], tpl: t?.id ?? STD.item, ...ownStart(t) };
  }, v);
  const { f, set } = form;
  const kind = get('type', f.type);
  const n = useNumber(form, 'item', id);
  const [newType, setNewType] = useState<string | null>(null);
  const [group, setGroup] = useState('');
  const [plan, setPlan] = useState(false);
  // Нові вироби мають прив'язані креслення; введене раніше текстом можна й далі змінити.
  const [typed] = useState(() => !!(f.drawing || f.rev));
  const parts = partsOf(f);
  const cur = find(f.tpl ?? '');
  const tpls = itemTpls(f.type);
  const list = [...tpls, ...(cur && !tpls.includes(cur) ? [cur] : [])];
  const bad = fieldGap(f);
  const choose = (t: string) => applyTpl(set, f, t);
  const pickType = (t: string) => {
    set('type', t);
    // Тип має власний шаблон, або вибраний шаблон призначено іншому типу.
    const fit = itemTpls(t);
    if (form.auto && fit[0] && (fit[0].f.type || !fit.some((x) => x.id === f.tpl))) choose(fit[0].id);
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
                <Chips clear label="Тип виробу" value={f.type ?? ''} opts={typeOpts()} onPick={pickType} />
                {guest() ? null : newType === null ? <Link onClick={() => setNewType('')}>+ Новий тип</Link> : (
                  <div class="a-cs"><input class="a-find" type="text" aria-label="Назва нового типу" placeholder="Назва нового типу" value={newType} onInput={(e) => setNewType(e.currentTarget.value)} />
                    {typeGroups().length > 0 && <Select label="Група нового типу" value={group} opts={[{ v: '', name: 'Без групи' }, ...typeGroups().map((v) => ({ v, name: v }))]} onPick={setGroup} />}
                    <Btn second off={!newType.trim()} onClick={() => { const t = crypto.randomUUID(); void addType(newType.trim(), t, group).then(() => pickType(t)); setNewType(null); }}>Додати тип</Btn></div>
                )}
              </div>
              {list.length > 1 && <div class="n-f"><span>Шаблон</span><Chips label="Шаблон" value={f.tpl ?? ''} opts={list.map((t) => ({ v: t.id, name: t.f.name }))} onPick={choose} /></div>}
              <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
              <ThingFields bare f={f} set={set} />
              {typed && <div class="n-two"><Text name="Креслення" value={f.drawing ?? ''} onInput={(x) => set('drawing', x)} /><Text name="Ревізія" value={f.rev ?? ''} onInput={(x) => set('rev', x)} /></div>}
            </div>
          </Sec>
          {shown(f, 'photos') && <Sec title="Фото"><div class="a-box a-pad"><Photos main value={f.photos ?? []} onChange={(x) => set('photos', x)} /></div></Sec>}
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
          <LinkBox tree="item" f={f} id={id} set={set} canNew={form.auto} />
          {typical.length > 0 && <Link onClick={() => typical.forEach((t) => set(`part.${crypto.randomUUID()}`, { t, i: '' }))}>Додати те, що зазвичай входить: {typical.map(typeName).join(', ')}</Link>}
        </div>
      </div>
      <Bar form={form} go={form.auto ? 'Створити виріб' : 'Зберегти зміни'} off={!f.num?.trim() ? 'Вкажіть номер.' : bad} onSave={() => void save1()} onQuit={() => { if (!form.auto) form.drop(); back('/items'); }} />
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
export const addType = (name: string, id = crypto.randomUUID(), group = '', more: Fields = {}): Promise<void> => save('type', id, { ...more, name, mark: markFor('type', name), kids: [], group, ord: all('type').length + 1 }) as Promise<void>;
export const addWork = (name: string, id = crypto.randomUUID(), more: Fields = {}): Promise<void> => save('work', id, { ...more, name, mark: markFor('work', name), ord: all('work').length + 1 }) as Promise<void>;
/** Новий тип робіт просто у формі: у новій базі довідник порожній. */
export function NewWork({ onAdd }: { onAdd: (id: string) => void }) {
  const [name, set] = useState<string | null>(null);
  if (guest()) return null;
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

export function ThingPage({ e, id, tab }: { e: Thing; id: string; tab: string }) {
  const v = useStore();
  const r = get(e, id);
  if (!r) return <Missing />;
  const used = usedIn(id);
  const inside = e === 'tool' ? partsOf(r.f).map((p) => p.item) : [];
  const up = e === 'tool' ? parentsOf(id).map((x) => x.id) : [];
  const other = rels([...links(r.f), ...linkedFrom(id).map((x) => x.id), ...used.filter((x) => x.e !== 'proto').map((x) => x.id)].filter((x) => !inside.includes(x) && !up.includes(x)), r.f);
  const url = r.f.url as string;
  const draw = e === 'draw';
  const all1 = draw ? [...revsOf(r)].reverse() : [];
  const cur = draw ? curRev(r) : r;
  const old = draw && !r.deleted && revStage(r) === 'old';
  const revs = draw && (
    <>
      {old && <div class="n-note"><p>{guest() ? 'Це замінена ревізія.' : <>Це замінена ревізія. Чинна: <Link onClick={() => go(pathOf(cur))}>{revName(cur)}</Link>. Вироби, зроблені за цією ревізією, лишаються прив'язаними до неї.</>}</p></div>}
      {all1.length > 1 && <div class="x-revs" role="group" aria-label="Ревізії"><span>Ревізії</span>{all1.map((x) => <button type="button" class="a-ch" key={x.id} aria-pressed={x.id === id} onClick={() => x.id !== id && go(pathOf(x, x.f.draft ? '/edit' : ''))}>{[x.f.rev || 'без позначки', x.f.draft ? 'чернетка' : x.f.date && date(x.f.date)].filter(Boolean).join(', ')}</button>)}</div>}
    </>
  );
  return <RecPage r={r} v={v} tab={tab} ver={used.filter((x) => x.e === 'proto' && !x.deleted)} sub={[r.f.name || THING[e].one, draw && r.f.group].filter(Boolean).join(', ')} why={old ? undefined : thingState(r)?.why}
    revs={revs} add={draw && !guest() && !r.f.draft && <Btn second onClick={() => addRev(r)}>+ Нова ревізія</Btn>}
    data={[...ownFields(r.f).map((x) => [x.n, ownShow(r.f, x)] as [string, string]), ['Що змінено', r.f.changed]]}
    groups={[['Входить у', rels(up)], ['Складається з', e === 'tool' ? partRels(r.f, 'tool') : []], ...byKind(other), ['Шаблони', other.filter((x) => x.kind === 'tpl')]]}
    files={e === 'draw' && r.f.files?.length > 0 && <Sec title="Файли"><Files value={r.f.files ?? []} /></Sec>}
    url={url && <Sec title={THING[e].url}><div class="a-box a-pad">{URL_OK.test(url) ? <a class="a-lk" href={url} target="_blank" rel="noopener noreferrer">{host(url)}</a> : <p>{url}</p>}</div></Sec>} />;
}

/** Посилання й фото видно, якщо їх не прибрано в шаблоні або вони вже є. */
const shown = (f: Fields, k: 'url' | 'photos'): boolean => filled(f[k]) || !((f.tpl ? find(f.tpl)?.f.hide : null) ?? []).includes(k);

/** Поля запису за шаблоном. `tpl` — шаблон, який саме редагують. */
export const ThingFields = ({ f, set, tpl, bare }: { /** Без назви: у виробу її немає. */ bare?: boolean; f: Fields; set: (k: string, v: any) => void; tpl?: Fields }) => (
  <>{!bare && <Text name="Назва" value={f.name ?? ''} onInput={(x) => set('name', x)} />}
    {(tpl ? titled(cardFields(tpl)).filter((x) => !x.off) : ownFields(f)).map((x) => <Inputs key={x.id} s={OWN} f={x} scope="0" v={{ f, set }} bare day />)}</>
);
/** Початкові значення полів шаблону. */
export const ownStart = (t: Rec | null): Fields =>
  Object.fromEntries((t ? cardFields(t.f) : []).flatMap(inputs).filter((x) => !x.off && prefill(OWN, x) === 1 && filled(x.v)).map((x) => [ownKey(x), isNumber(OWN, x) ? num(x.v) : x.v]));

/** Змінює шаблон запису; введене лишається, порожні поля отримують початкові значення. */
const applyTpl = (set: (k: string, v: any) => void, f: Fields, t: string): void => {
  set('tpl', t);
  for (const [k, x] of Object.entries(ownStart(find(t)))) if (!filled(f[k])) set(k, x);
};
/** Чому поля шаблону не дають зберегти запис. */
const fieldGap = (f: Fields): string => {
  const own = ownFields(f).filter((x) => !x.off).flatMap(inputs);
  const lack = own.filter((x) => x.req && !filled(f[ownKey(x)]));
  const wrong = own.find((x) => isNumber(OWN, x) && filled(f[ownKey(x)]) && Number.isNaN(num(f[ownKey(x)])));
  return lack.length ? `Заповніть: ${lack.map((x) => x.n).join(', ')}.` : wrong ? `${wrong.n}: введіть число.` : '';
};

/** Нова ревізія: усе, що в попередній, крім того, що в кожної ревізії своє. Вироби лишаються за тією ревізією, за якою зроблені. */
const revisionFrom = (r: Rec): Fields => ({
  num: r.f.num, name: r.f.name ?? '', tpl: r.f.tpl, prev: r.id, url: '', photos: [], ...(r.f.numOwn && { numOwn: true }), ...(r.f.group && { group: r.f.group }),
  ...Object.fromEntries(ownFields(r.f).filter((x) => !['rev', 'date', 'note'].includes(ownKey(x))).map((x) => [ownKey(x), r.f[ownKey(x)]]).filter(([, v]) => filled(v))),
  ...Object.fromEntries(Object.entries(r.f).filter(([k, v]) => k.startsWith('link.') && v && v !== 'item')),
  rev: nextRev(r.f.rev ?? ''),
});

export function ThingForm({ e, id, query }: { e: Thing; id: string; query: URLSearchParams }) {
  const v = useStore();
  const k = THING[e];
  const form = useForm(e, id, (): Fields => {
    const was = e === 'draw' ? get('draw', query.get('prev') ?? '') : null;
    if (was) return revisionFrom(was);
    const list = recTpls(e);
    // Без вибору в списку — шаблон останнього доданого запису.
    const last = live(e).sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0))[0]?.f.tpl;
    const t = list.find((x) => x.id === query.get('tpl')) ?? list.find((x) => x.id === last) ?? find(STD[e]);
    return { num: freeNumber(e, '', id), name: '', url: '', photos: [], tpl: t?.id ?? STD[e], ...(e === 'draw' && query.get('group') && { group: query.get('group') }), ...ownStart(t) };
  }, v);
  const { f, set } = form;
  const n = useNumber(form, e, id);
  const badUrl = !!f.url && !URL_OK.test(f.url);
  const cur = f.tpl ? find(f.tpl) : null;
  const list = [...recTpls(e), ...(cur && !recTpls(e).includes(cur) ? [cur] : [])];
  const choose = (t: string) => applyTpl(set, f, t);
  // Номер і група в усіх ревізій креслення спільні.
  const kin = e === 'draw' ? revsOf({ e, id, f } as unknown as Rec).filter((x) => x.id !== id) : [];
  const done = async () => {
    if (!(await form.finish())) return;
    if (!guest()) for (const x of kin) {
      const more = Object.fromEntries(['num', 'group'].filter((y) => (x.f[y] ?? '') !== (f[y] ?? '')).map((y) => [y, f[y] ?? '']));
      if (Object.keys(more).length) await save('draw', x.id, more);
    }
    go(pathOf({ e, id }));
  };
  const begun = e === 'draw' && form.auto && !!f.prev;
  return (
    <>
      <div class="a-hd"><div class="a-tt"><div><h1>{begun ? `Нова ревізія ${f.num}` : form.isNew ? k.add : `Редагувати ${f.num}`}</h1></div>{form.auto && !form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two">
        <div class="a-g"><Sec title="Дані"><div class="a-box a-pad">
          {list.length > 1 && <div class="n-f"><span>Шаблон</span><Chips label="Шаблон" value={f.tpl ?? ''} opts={list.map((t) => ({ v: t.id, name: t.f.name }))} onPick={choose} /></div>}
          <Text name="Номер" value={n.value} onInput={n.set} note={!n.bad && kin.length ? 'Спільний для всіх ревізій.' : n.note} bad={n.bad} />
          {e === 'draw' && !guest() && <GroupChips s={DRAW_SET} value={f.group ?? ''} onPick={(g) => set('group', g)} />}
          <ThingFields f={f} set={set} />
          {e === 'draw' && !!f.prev && <Text name="Що змінено" area value={f.changed ?? ''} onInput={(x) => set('changed', x)} />}
        </div></Sec></div>
        <div class="a-g">
        {e === 'draw' && <Sec title="Файли"><Files value={f.files ?? []} onChange={(x) => set('files', x)} /></Sec>}
        <LinkBox tree={e === 'tool' ? 'tool' : undefined} kinds={TIES[e]} f={f} id={id} set={set} canNew={form.auto && e !== 'draw'} />
        {(shown(f, 'url') || shown(f, 'photos')) && <Sec title={!shown(f, 'photos') ? 'Посилання' : shown(f, 'url') ? 'Посилання й фото' : 'Фото'}><div class="a-box a-pad">
          {shown(f, 'url') && <Text name={k.url} type="url" mode="url" value={f.url ?? ''} onInput={(x) => set('url', x.trim())} note={badUrl && 'Посилання має починатися з https:// або http://'} bad />}
          {f.url && !badUrl && <a class="a-lk" href={f.url} target="_blank" rel="noopener noreferrer">{e === 'draw' ? 'Відкрити посилання' : 'Відкрити сторінку товару'}</a>}
          {shown(f, 'photos') && <Photos main value={f.photos ?? []} onChange={(x) => set('photos', x)} />}
        </div></Sec>}
        </div>
      </div>
      <Bar form={form} go={begun ? 'Додати ревізію' : form.auto ? k.save : 'Зберегти зміни'} off={!f.num?.trim() ? 'Вкажіть номер.' : !f.name?.trim() ? 'Вкажіть назву.' : badUrl ? 'Виправте посилання.' : fieldGap(f)} onSave={() => void done()} onQuit={() => { if (!form.auto) form.drop(); back(`/${e}s`); }} />
    </>
  );
}
