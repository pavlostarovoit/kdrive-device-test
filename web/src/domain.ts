/** Стани, склад, підписи записів: усе, що виводиться з даних і не зберігається окремо. */
import { markIcon } from './icons.ts';
import { all, canEdit, every, find, get, guest, live, once, org, type Rec } from './store.ts';
import { wall } from './time.ts';
import { OWN, decision, filled, isNumber, key, limits, outside, partOf, places, rows, rowScope, split, isRef, isSpan, showSpan, withTries, inputs, called, titled, list, cardFields, STD_FIELDS, showNum, toneOf, bound, known, tiesOf, tieKey, grouped, isThing, THINGS, type Kind, WHO, whoThing, type Thing, type Body, type Field, type Entity, type Fields, type Photo, type Place, type Section, canSplit, inName, bounds, num, span } from './model.ts';

export type Tone = '' | 'ok' | 'warn' | 'bad';
export interface State {
  text: string;
  tone: Tone;
  why?: string;
}

const two = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'];
export const day = (t: number | string | Date): string => {
  const d = wall(t);
  return Number.isNaN(+d) ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** Дата без часу, записана як 2027-01-31. */
export const date = (t: string): string => day(t);
export const clock = (t: number | string | Date, sec = false): string => {
  const d = wall(t);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${sec ? `:${two(d.getUTCSeconds())}` : ''}`;
};
export const when = (t: number | string | Date): string => (day(t) ? `${day(t)}, ${clock(t)}` : '');
/** Значення для <input type="datetime-local"> у місцевому часі. */
export const localTime = (): string => wall().toISOString().slice(0, 16);
export const plural = (n: number, one: string, few: string, many: string): string => {
  const [a, b] = [n % 10, n % 100];
  return `${n} ${a === 1 && b !== 11 ? one : a > 1 && a < 5 && (b < 12 || b > 14) ? few : many}`;
};

export const byOrder = (a: Rec, b: Rec): number => (a.f.ord ?? 99) - (b.f.ord ?? 99) || String(a.f.name).localeCompare(String(b.f.name), 'uk');
export const types = (): Rec[] => live('type').sort(byOrder);
/** Групи типів виробів: збережений порядок, далі ті, яких у ньому ще немає. Група може бути й порожньою. */
export const typeGroups = (): string[] => [...new Set([...((org().groups as string[] | undefined) ?? []), ...types().map((t) => t.f.group as string | undefined)].filter((x): x is string => !!x))];
/** Групи креслень за тим самим правилом. */
export const drawGroups = (): string[] => [...new Set([...((org().drawGroups as string[] | undefined) ?? []), ...all('draw').map((t) => t.f.group as string | undefined)].filter((x): x is string => !!x))];
/** Типи виробів для вибору: з групами, щойно є хоч одна. */
export const typeOpts = (): { v: string; name: string; group?: string; icon?: string }[] => {
  const groups = typeGroups();
  return types().map((t) => ({ v: t.id, name: t.f.name as string, icon: markIcon(t.f.icon), group: groups.length ? t.f.group || 'Без групи' : undefined }))
    .sort((a, b) => (groups.indexOf(a.group ?? '') + 1 || 999) - (groups.indexOf(b.group ?? '') + 1 || 999));
};
export const works = (): Rec[] => live('work').sort(byOrder);
/** Назва типу виробу або того, чого стосується секція. */
export const typeName = (id: string): string => {
  const e = whoThing(id);
  return e ? THING[e].one : get('type', id)?.f.name ?? '';
};
export const workName = (id: string): string => get('work', id)?.f.name ?? '';
export const personName = (id: string): string => get('person', id)?.f.name ?? '';
/** Підпис зберігає ключ людини, тому її чинний ID видно й у давніх підписах. */
export const signName = (s: any): string => personName(s?.by ?? '') || (s?.name ?? '');

// ---- прив'язки

export const links = (f: Fields): string[] =>
  Object.keys(f).filter((k) => k.startsWith('link.') && f[k]).map((k) => k.slice(5));
/** Записи, вибрані для секцій протоколу. Вилучений замір свої записи забирає з собою. */
export const picked = (f: Fields): string[] => [...new Set(Object.keys(f).filter((k) => {
  const rep = /^ref\.r([^.:]+)/.exec(k)?.[1];
  return k.startsWith('ref.') && f[k] && (!rep || f[`rep.${rep}`]);
}).map((k) => k.split('.')[3]))];
/** Усі матеріали й обладнання протоколу: прив'язані та вибрані для секцій. */
export const usesOf = (f: Fields): string[] => [...new Set([...links(f), ...picked(f), ...bound(f)])];
export interface Part {
  slot: string;
  type: string;
  item: string;
}
export const partsOf = (f: Fields): Part[] => Object.keys(f).filter((k) => k.startsWith('part.') && f[k]?.t !== undefined).map((k) => ({ slot: k.slice(5), type: f[k].t, item: f[k].i ?? '' }));

/** Усе, що входить у виріб або обладнання, на всіх рівнях. */
export function deepParts(f: Fields, seen = new Set<string>()): { id: string; type: string }[] {
  const out: { id: string; type: string }[] = [];
  for (const p of partsOf(f)) {
    if (!p.item || seen.has(p.item)) continue;
    seen.add(p.item);
    const r = find(p.item);
    if (!r || r.deleted) continue;
    out.push({ id: r.id, type: r.f.type ?? '' }, ...deepParts(r.f, seen));
  }
  return out;
}
/** Записи за ключем. `keys` — усе, під чим запис мають знаходити. */
const index = (name: string, from: () => Rec[], keys: (r: Rec) => Iterable<string>): ((id: string) => Rec[]) => (id) => {
  const map = once(name, () => {
    const m = new Map<string, Rec[]>();
    for (const r of from()) for (const k of new Set(keys(r))) {
      const a = m.get(k);
      if (a) a.push(r);
      else m.set(k, [r]);
    }
    return m;
  });
  return [...(map.get(id) ?? [])];
};
/** У що входить запис. Багаторазова річ може входити в кілька виробів. */
export const parentsOf = index('parents', () => [...all('item'), ...all('tool')], (r) => partsOf(r.f).map((p) => p.item));
/** Номери верхніх записів для рядка списку: два перші й кількість решти. */
const within = (id: string): string => {
  const up = parentsOf(id).map(titleOf);
  return up.length ? `у складі ${up.slice(0, 2).join(', ')}${up.length > 2 ? ` і ще ${up.length - 2}` : ''}` : '';
};

// ---- протоколи

export const bodyOf = (p: Rec | { f: Fields }): Body | null => (p.f.body as Body) ?? null;
/** Про що буває протокол. */
export type Subject = 'item' | Thing;
/** Назви видів записів у потрібних формах. */
export const THING: Record<Kind, { one: string; many: string; count: string; add: string; save: string; which: string; none: string; go: string; url: string }> = {
  item: { one: 'Виріб', many: 'Вироби', count: 'Виробів', add: 'Новий виріб', save: 'Створити виріб', which: 'якого виробу', none: 'Виробів для вибору немає.', go: 'Інших виробів ще немає.', url: 'Посилання' },
  draw: { one: 'Креслення', many: 'Креслення', count: 'Креслень', add: 'Нове креслення', save: 'Додати креслення', which: 'якого креслення', none: 'Креслень для вибору немає.', go: 'Креслень ще немає. Додайте їх у розділі «Креслення».', url: 'Посилання' },
  lot: { one: 'Матеріал', many: 'Матеріали', count: 'Матеріалів', add: 'Новий матеріал', save: 'Додати матеріал', which: 'якого матеріалу', none: 'Матеріалів для вибору немає.', go: 'Матеріалів ще немає. Додайте їх у розділі «Матеріали».', url: 'Посилання на товар' },
  tool: { one: 'Обладнання', many: 'Обладнання', count: 'Обладнання', add: 'Нове обладнання', save: 'Додати обладнання', which: 'якого обладнання', none: 'Обладнання для вибору немає.', go: 'Обладнання ще немає. Додайте його в розділі «Обладнання».', url: 'Посилання на товар' },
};
export const SUBJECT: Record<Subject, { one: string; many: string; whole: string; pick: string; empty: string; noTpl: string; page: string; go: string }> = {
  item: { one: 'Виріб', many: 'Вироби', whole: 'Виріб загалом', pick: 'Виберіть виріб.', empty: 'Виробів ще немає. Створіть виріб, а потім протокол до нього.', noTpl: 'Для цього типу робіт і типу виробу шаблону немає.', page: '/items', go: 'Перейти до виробів' },
  draw: { one: 'Креслення', many: 'Креслення', whole: 'Креслення загалом', pick: 'Виберіть креслення.', empty: 'Креслень ще немає. Додайте креслення, а потім протокол до нього.', noTpl: 'Для цього типу робіт немає шаблону для креслень.', page: '/draws', go: 'Перейти до креслень' },
  lot: { one: 'Матеріал', many: 'Матеріали', whole: 'Матеріал загалом', pick: 'Виберіть матеріал.', empty: 'Матеріалів ще немає. Додайте матеріал, а потім протокол до нього.', noTpl: 'Для цього типу робіт немає шаблону для матеріалів.', page: '/lots', go: 'Перейти до матеріалів' },
  tool: { one: 'Обладнання', many: 'Обладнання', whole: 'Обладнання загалом', pick: 'Виберіть обладнання.', empty: 'Обладнання ще немає. Додайте його, а потім протокол до нього.', noTpl: 'Для цього типу робіт немає шаблону для обладнання.', page: '/tools', go: 'Перейти до обладнання' },
};
/** Для чого шаблон або протокол із таким типом. */
export const subjectKind = (type = ''): Subject => whoThing(type) ?? 'item';
export const subjectOf = (f: Fields): Rec | null => (f.item ? find(f.item) : null);
/** Тип основи протоколу для добору шаблону. */
export const subjectType = (r: Rec | null): string => (r && isThing(r.e) ? WHO[r.e] : r?.f.type ?? '');
/** Склад виробу: у чернетці чинний, у заповненому протоколі зафіксований. */
export function protoParts(f: Fields): { id: string; type: string }[] {
  if (f.parts) return f.parts;
  const item = get('item', f.item ?? '');
  return item ? deepParts(item.f) : [];
}
export function protoPlaces(f: Fields): Place[] {
  const b = f.body as Body | undefined;
  return b ? places(b, f, subjectType(subjectOf(f)), protoParts(f)) : [];
}
export const verdict = (f: Fields, part = ''): string => decision(f, protoPlaces(f), part);
export function protoState(p: Rec): State {
  const s = p.f.state ?? 'draft';
  if (s === 'filled') return { text: 'На перевірці', tone: 'warn' };
  if (s === 'checked') return { text: 'Перевірено', tone: 'warn' };
  if (s === 'approved') return { text: 'Затверджено', tone: 'ok' };
  if (s === 'replaced') return { text: 'Замінено новою редакцією', tone: '' };
  if (s === 'cancelled') return { text: 'Скасовано', tone: '' };
  return { text: p.f.back ? 'Повернуто' : 'Чернетка', tone: p.f.back ? 'warn' : '' };
}
export const protoName = (p: Rec): string => p.f.num ?? 'Без номера';
/** Номер у всіх редакцій той самий, тому редакцію названо окремо; першу не називаємо. */
export const edition = (f: Fields): string => ((f.ed ?? 1) > 1 ? `редакція ${f.ed}` : '');
export const protosOf = index('protos', () => all('proto').sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0)), (p) => (p.f.item ? [p.f.item] : []));
/** Чернетка нової редакції цього протоколу. */
export const nextOf = index('next', () => all('proto').filter((p) => p.f.draft), (p) => (p.f.prev ? [p.f.prev] : []));
/**
 * Обчислене з полів підписаного протоколу. Його склад зафіксовано, тому результат залежить лише від самих полів і типу основного запису.
 * Після зміни протоколу його поля — новий об'єкт, і старе забувається само.
 */
const kept = new WeakMap<Fields, { main: Rec | null; got: Map<string, unknown> }>();
function lasting<T>(f: Fields, name: string, make: () => T): T {
  if (f.draft || !f.parts) return make();
  const main = subjectOf(f);
  let c = kept.get(f);
  if (!c || c.main !== main) kept.set(f, (c = { main, got: new Map() }));
  if (!c.got.has(name)) c.got.set(name, make());
  return c.got.get(name) as T;
}
/** Кого, крім основного запису, протокол перевіряє: складники з відповідями й записи, для яких заповнено спільні поля. */
const told = (f: Fields): string[] => lasting(f, 'told', () => {
  const keys = Object.keys(f).filter((k) => k.startsWith('v.') && filled(f[k]));
  const out = new Set(keys.map((k) => partOf(k.split('.')[1])));
  const with_ = new Set([...picked(f), ...bound(f)]);
  if (with_.size) for (const p of protoPlaces(f)) {
    if (p.with?.some((id) => with_.has(id)) && keys.some((k) => k.startsWith(`v.${p.scope}`) && k.includes(`.${p.section.id}.`))) p.with.forEach((id) => with_.has(id) && out.add(id));
  }
  return [...out].filter((id) => id && id !== f.item);
});
/** Чинні протоколи інших виробів, де цей виріб перевірено як складник. */
export const protosWith = index('told', () => all('proto').filter((p) => !['replaced', 'cancelled'].includes(p.f.state)), (p) => told(p.f));

const dead = (p: Rec) => ['replaced', 'cancelled'].includes(p.f.state);

/** Рішення протоколу й колір стану, який воно дає. */
export const judge = (f: Fields, part = ''): { d: string; tone: Tone } => lasting(f, `judge ${part}`, () => {
  const all = protoPlaces(f);
  const d = decision(f, all, part);
  const tone = toneOf(d);
  return { d, tone: tone === 'ok' && !known(all, d) ? '' : tone };
});
/** Рішення протоколів про запис, останнє перше. */
const verdictsOf = (r: Rec) => [...protosOf(r.id).filter((p) => !dead(p) && !p.f.draft).map((p) => ({ p, ...judge(p.f) })), ...protosWith(r.id).filter((p) => !p.f.draft).map((p) => ({ p, ...judge(p.f, r.id) }))]
  .filter((x) => x.d).sort((a, b) => (b.p.f.at ?? 0) - (a.p.f.at ?? 0));
const say = (p: Rec) => `за протоколом ${protoName(p)}`;
/** Матеріал і обладнання мають стан лише тоді, коли про них є рішення. */
export function thingState(r: Rec): State | null {
  const last = verdictsOf(r)[0];
  return last ? { text: last.d, tone: last.tone, why: `Стан визначено ${say(last.p)}.` } : null;
}

/** Стан виробу не вводять: його визначають протоколи. */
export function itemState(r: Rec): State {
  const known = guest()?.states[r.id];
  // Доки людина сама не змінила протоколу, діє стан, який знає власник: решти протоколів вона не бачить.
  if (known && !protosOf(r.id).some((p) => canEdit(p.id))) return { text: known.text, tone: known.tone as State['tone'], why: '' };
  if (r.f.archived) return { text: 'В архіві', tone: '', why: 'Виріб в архіві.' };
  if (r.f.draft) return { text: 'Чернетка', tone: '', why: '' };
  const own = protosOf(r.id).filter((p) => !dead(p));
  const last = verdictsOf(r)[0];
  if (last && last.tone !== 'ok') return { text: last.d, tone: last.tone, why: `Стан визначено ${say(last.p)}.` };
  const open = own.find((p) => p.f.draft);
  if (open) return { text: 'У роботі', tone: '', why: `Протокол ${protoName(open)} ще не заповнено.` };
  const wait = own.find((p) => ['filled', 'checked'].includes(p.f.state));
  if (wait) return { text: 'На перевірці', tone: 'warn', why: `Протокол ${protoName(wait)} ще не затверджено.` };
  if (last) return { text: last.d, tone: 'ok', why: `Стан визначено ${say(last.p)}.` };
  if (own.length) return { text: 'Є протокол', tone: 'ok', why: 'Протоколи затверджено, рішення в них не передбачено.' };
  return { text: 'Без протоколу', tone: '' };
}

// ---- поля записів за шаблоном

/** Шаблон описує поля нового запису, а не протокол. */
export const recTpls = (e: Kind): Rec[] => live('tpl').filter((t) => t.f.for === e).sort(byOrder);
/** Шаблони для виробу цього типу: спершу призначені саме йому, далі спільні. */
export const itemTpls = (type = ''): Rec[] => {
  const t = recTpls('item').filter((x) => !x.f.type || x.f.type === type);
  return [...t.filter((x) => x.f.type), ...t.filter((x) => !x.f.type)];
};
export const ownKey = (x: Field): string => key('0', OWN, x.id);
/** Поля запису за його шаблоном; прибрані з шаблону видно, доки вони заповнені. */
export const ownFields = (f: Fields): Field[] => {
  const t = f.tpl ? find(f.tpl) : null;
  if (t) return titled(cardFields(t.f)).filter((x) => !x.off || inputs(x).some((y) => filled(f[ownKey(y)])));
  // Шаблон ще не отримано з іншого пристрою.
  return [...new Map(Object.values(STD_FIELDS).flat().map((x) => [x.id, x])).values()].filter((x) => filled(f[x.id]));
};
const ownOne = (f: Fields, x: Field): string => (x.ty === 4 && filled(f[ownKey(x)]) ? date(f[ownKey(x)]) : show(OWN, x, f[ownKey(x)]));

/** Значення поля запису; кілька вводів — через крапку з комою, з підписами, якщо їх задано. */
export const ownShow = (f: Fields, x: Field): string => (x.ins?.length
  ? inputs(x).map((y, i) => [x.ins![i]?.n.trim(), ownOne(f, y)]).filter(([, v]) => v).map((a) => a.filter(Boolean).join(': ')).join('; ') : ownOne(f, x));

// ---- короткий опис запису для списків і вибору

export interface Card {
  id: string;
  title: string;
  l1: string;
  l2: string;
  state: State | null;
  pic: string | null;
  /** Ще текст, за яким запис знаходять. */
  more?: string;
  /** У цього виду записів буває фото. */
  hasPic: boolean;
  /** Чия іконка стоїть, поки фото немає. У шаблону це вид запису, для якого він. */
  kind: Entity;
  /** Іконка типу виробу, якщо її вибрали. */
  icon?: string;
}
const join = (...x: unknown[]) => x.filter(Boolean).join(', ');
export const titleOf = (r: Rec): string => {
  if (r.e === 'proto') return protoName(r);
  return r.f.num || r.f.name || 'Без назви';
};
const hasFields = (r: Rec): boolean => r.e === 'item' || isThing(r.e);
/** Картка запису рахується раз на кожну зміну даних: той самий список шукає, сортує й показує її. */
export function card(r: Rec): Card {
  const known = once('cards', () => new Map<Rec, Card>());
  let c = known.get(r);
  if (!c) known.set(r, (c = makeCard(r)));
  return c;
}
function makeCard(r: Rec): Card {
  const f = r.f;
  const base = { id: r.id, title: titleOf(r), pic: (f.photos as Photo[] | undefined)?.[0]?.t ?? null, hasPic: r.e === 'item' || isThing(r.e), kind: (r.e === 'tpl' ? f.for ?? 'proto' : r.e) as Entity, more: hasFields(r) ? ownFields(f).map((x) => ownShow(f, x)).join(' ') : '' };
  const plain = f.archived ? { text: 'В архіві', tone: '' as Tone } : f.draft ? { text: 'Чернетка', tone: '' as Tone } : null;
  if (r.e === 'item') {
    return { ...base, icon: markIcon(get('type', f.type)?.f.icon), l1: join(typeName(f.type), f.note), l2: join(drawing(r) && `кресл. ${drawing(r)}`, revision(r) && `рев. ${revision(r)}`, within(r.id)), state: itemState(r) };
  }
  if (r.e === 'proto') {
    const it = subjectOf(f);
    return { ...base, more: f.note ?? '', l1: join(f.name, workName(f.kind), it && titleOf(it)), l2: join(edition(f), f.tplName, f.at && day(f.at)), state: protoState(r) };
  }
  if (r.e === 'draw') return { ...base, l1: f.name ?? '', l2: join(f.rev && `рев. ${f.rev}`, f.date && date(f.date), f.files?.length && `файлів: ${f.files.length}`), state: plain ?? drawState(r) };
  if (r.e === 'lot') return { ...base, l1: f.name ?? '', l2: join(f.maker, f.batch && `партія ${f.batch}`, f.left), state: plain ?? thingState(r) };
  if (r.e === 'tool') return { ...base, l1: f.name ?? '', l2: join(f.sort, f.serial && `зав. № ${f.serial}`, within(r.id)), state: plain ?? thingState(r) };
  if (r.e === 'study') { const n = studyCount(r); return { ...base, more: f.goal ?? '', l1: f.name ?? '', l2: n.all ? `затверджено ${n.ok} з ${n.all}` : 'протоколів ще немає', state: plain ?? (f.done ? { text: 'Завершено', tone: 'ok' } : { text: 'Триває', tone: '' }) }; }
  if (r.e === 'tpl' && f.for) return { ...base, title: f.name || 'Без назви', l1: join(THING[f.for as Kind].add, f.type && typeName(f.type)), l2: join(`полів: ${cardFields(f).filter((x) => !x.off).length}`, `ред. ${f.rev ?? 1}`), state: plain };
  if (r.e === 'tpl') return { ...base, title: f.name || 'Без назви', l1: join(workName(f.kind), f.type ? typeName(f.type) : 'усі типи виробів'), l2: `ред. ${f.rev ?? 1}`, state: plain };
  return { ...base, title: f.name || 'Без назви', l1: '', l2: '', state: plain };
}
export const matches = (c: Card, q: string): boolean => {
  const text = `${c.title} ${c.l1} ${c.l2} ${c.state?.text ?? ''} ${c.more ?? ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => text.includes(w));
};

/** Креслення, на сторінці яких прив'язано цей запис. */
export const drawsTo = index('draws', () => all('draw'), (r) => links(r.f));
const itemsTo = index('items', () => all('item'), (r) => links(r.f));
const toolsTo = index('tools', () => all('tool'), (r) => links(r.f));
/** Креслення, обладнання, а для виробу й інші вироби, на сторінці яких прив'язано цей запис. */
export const linkedFrom = (id: string): Rec[] => [...(get('item', id) ? itemsTo(id) : []), ...toolsTo(id), ...drawsTo(id)];
/** Креслення, прив'язані до запису з будь-якого боку. */
export const drawsOf = (r: Rec): Rec[] => [...new Set([...links(r.f).map((id) => get('draw', id)).filter((x): x is Rec => !!x && !x.deleted), ...drawsTo(r.id)])];
/** Позначення креслень і ревізії виробу; до версії 0.10 їх вводили у виробі текстом. */
export const drawing = (r: Rec): string => join(r.f.drawing, ...drawsOf(r).map(titleOf));
export const revision = (r: Rec): string => join(r.f.rev, ...drawsOf(r).map((d) => d.f.rev));

// ---- дослідження

/** Чинна редакція протоколу: замінена веде до тієї, що її замінила. */
const after = index('after', () => all('proto').filter((p) => !p.f.draft), (p) => (p.f.prev ? [p.f.prev] : []));
const latest = (p: Rec): Rec => {
  for (let i = 0; i < 99 && p.f.state === 'replaced'; i++) { const n = after(p.id)[0]; if (!n) break; p = n; }
  return p;
};
/** Протоколи серії за часом створення. */
export const protosIn = (s: Rec): Rec[] => [...new Set(Object.entries(s.f).filter(([k, v]) => k.startsWith('pr.') && v).map(([k]) => get('proto', k.slice(3))).filter((p): p is Rec => !!p && !p.deleted).map(latest))].sort((a, b) => (a.f.at ?? 0) - (b.f.at ?? 0));
const inStudies = index('studies', () => all('study'), (s) => protosIn(s).map((p) => p.id));
export const studiesWith = (p: Rec): Rec[] => inStudies(latest(p).id);
/** Скільки протоколів серії затверджено, чекає підписів і заповнюється; скасовані окремо. */
export function studyCount(s: Rec): { all: number; ok: number; mid: number; work: number; off: number } {
  const list = protosIn(s);
  const live1 = list.filter((p) => !dead(p));
  const n = (is: (p: Rec) => boolean) => live1.filter(is).length;
  return { all: live1.length, ok: n((p) => !p.f.draft && p.f.state === 'approved'), mid: n((p) => !p.f.draft && p.f.state !== 'approved'), work: n((p) => !!p.f.draft), off: list.length - live1.length };
}

// ---- ревізії креслень: кожна — окремий запис, пов'язаний із попередньою полем prev

const families = (): Map<string, Rec[]> => once('families', () => {
  const m = new Map<string, Rec[]>();
  for (const r of all('draw')) {
    const k = firstOf(r.id, r.f.prev);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  for (const list of m.values()) list.sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0));
  return m;
});
/** Усі ревізії креслення, остання перша. */
export const revsOf = (r: Rec): Rec[] => families().get(firstOf(r.id, r.f.prev)) ?? [];
const REPLACED = 'Замінена';
/** Людина з доступом бачить не всі ревізії, тому стан їй повідомляє власник бази. */
const replaced = (r: Rec): boolean => (guest() ? guest()!.states[r.id]?.text === REPLACED : curRev(r).id !== r.id);
/** Чинна ревізія: остання, яка вже не чернетка. */
export function curRev(r: Rec): Rec {
  const list = revsOf(r);
  return (guest() ? list.find((x) => !x.f.draft && !replaced(x)) : list.find((x) => !x.f.draft)) ?? list[0] ?? r;
}
export const revStage = (r: Rec): 'draft' | 'cur' | 'old' => (r.f.draft ? 'draft' : replaced(r) ? 'old' : 'cur');
export const revName = (r: Rec): string => (r.f.rev ? `Ревізія ${r.f.rev}` : 'Ревізія без позначки');
export function drawState(r: Rec): State | null {
  const known = guest()?.states[r.id];
  if (known) return { text: known.text, tone: known.tone as State['tone'], why: '' };
  if (guest()) return null;
  return replaced(r) ? { text: REPLACED, tone: '', why: '' } : thingState(r) ?? { text: 'Чинна', tone: 'ok', why: '' };
}
/** Позначка наступної ревізії: A → B, Z → AA, 1 → 2, 09 → 10. */
export const nextRev = (was: string): string => {
  const d = /^(.*?)(\d+)$/.exec(was);
  if (d) return d[1] + String(Number(d[2]) + 1).padStart(d[2].length, '0');
  const w = /^(.*?)([A-Z]+|[a-z]+)$/.exec(was);
  if (!w) return '';
  const a = w[2][0] < 'a' ? 65 : 97;
  let n = 0;
  for (const c of w[2]) n = n * 26 + c.charCodeAt(0) - a + 1;
  let out = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(a + ((n - 1) % 26)) + out;
  return w[1] + out;
};
/** Вироби, зроблені за цією ревізією. */
export const itemsBy = (r: Rec): Rec[] => [...new Set([...links(r.f).map((id) => get('item', id)).filter((x): x is Rec => !!x && !x.deleted), ...itemsTo(r.id)])];

/** Записи, у яких прив'язано це креслення, матеріал або обладнання. */
export const usedIn = index('used', () => [...all('item'), ...THINGS.flatMap((e) => all(e)), ...all('proto'), ...all('tpl')], (r) => [
  ...links(r.f), ...picked(r.f), ...(r.f.body ? bound(r.f) : []),
  ...(r.e === 'proto' ? [r.f.item ?? '', ...Object.keys(r.f).filter((k) => k.startsWith('v.') && typeof r.f[k] === 'string' && ID.test(r.f[k])).map((k) => r.f[k] as string)] : []),
]);
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const duplicates = (): Rec[] => {
  const out: Rec[] = [];
  for (const e of ['item', 'proto', 'study', ...THINGS] as const) {
    const seen = new Map<string, Rec>();
    for (const r of all(e)) {
      if (!r.f.num || dead(r)) continue;
      const k = `${r.f.num}`;
      const other = seen.get(k);
      if (other && !((e === 'proto' || e === 'draw') && (r.f.prev || other.f.prev))) out.push(r);
      else seen.set(k, r);
    }
  }
  return out;
};
/** Редакції одного протоколу мають спільний номер, тому впізнаються за першою з них. */
const firstOf = (id: string, prev?: string): string => {
  for (let i = 0; i < 99 && prev; i++) { id = prev; prev = find(id)?.f.prev; }
  return id;
};
export const numberTaken = (r: { e: Rec['e']; id: string; prev?: string }, n: string): boolean => {
  const same = every(r.e).filter((x) => x.id !== r.id && !x.deleted && x.f.num === n);
  return same.length > 0 && same.some((x) => firstOf(x.id, x.f.prev) !== firstOf(r.id, r.prev));
};

// ---- показ значень

export function show(s: Section, f: Field, v: unknown): string {
  if (!filled(v)) return '';
  if (isNumber(s, f)) return `${showNum(v)}${f.u ? ` ${f.u}` : ''}`;
  if (f.ty === 3) return v === true || v === 'Так' ? 'Так' : 'Ні';
  if (f.ty === 4) {
    const [d, t] = String(v).split('T');
    return d && t ? when(String(v)) : d ? date(d) : t ?? '';
  }
  if (f.ty === 10) return date(String(v));
  if (isSpan(f)) return showSpan(v);
  if (isRef(f)) {
    const r = find(String(v));
    return r ? [r.f.num, r.f.name, r.e === 'draw' && r.f.rev && `рев. ${r.f.rev}`].filter(Boolean).join(', ') : 'Запис ще не отримано';
  }
  return String(v);
}

const refOf = (f: Field, v: unknown): string | undefined => (isRef(f) && filled(v) ? String(v) : undefined);
/** Варіанти вибору; власна відповідь стоїть останньою. */
const chosen = (all: string[], v: string) => [...all, ...(v && !all.includes(v) ? [v] : [])].map((name) => ({ name, on: name === v }));

/** Число з межами: для шкал і графіків. */
export interface Num { x: number | null; lo: number | null; hi: number | null; u?: string }
const numOf = (s: Section, f: Field, v: Fields, scope: string): Num | undefined => {
  const time = isSpan(f);
  if (!time && !isNumber(s, f)) return undefined;
  const raw = v[key(scope, s, f.id)];
  const x = time ? span(raw) : num(raw);
  const [lo, hi] = time ? [null, null] : bounds(s, f, v, scope);
  return { x: x == null || Number.isNaN(x) ? null : x, lo, hi, u: time ? 'с' : f.u };
};
interface Cell { text: string; bad: boolean; ref?: string; n?: Num; /** Тривалість: вона може бути лише віссю графіка. */ time?: boolean }
export interface DocSec {
  id: string;
  title: string;
  /** Назва секції без запису, якого вона стосується. */
  head?: string;
  index: number;
  /** Складник, матеріал або обладнання, якого стосується розділ. */
  part: string;
  who: string;
  /** Записи, для яких поля розділу спільні. */
  with: string[];
  /** Записи, до яких прив'язано поле. */
  ties: string[];
  /** Прив'язку вибрано в самому протоколі, а не взято з шаблону. */
  tied: boolean;
  /** Записи, вибрані в полях розділу. */
  refs: { id: string; field: string }[];
  /** Частини однієї секції мають той самий ключ; `sub` — назва поля, з якого утворено частину. */
  gid: string;
  sub: string;
  /** Місце поля без назви. */
  no: string;
  cols: number;
  cells?: { name: string; /** Назва або місце поля без назви. */ called: string; value: string; note: string; bad: boolean; n?: Num; path: string; /** Запис, вибраний у полі. */ ref?: string; /** Поле з кількома вводами: його назва й підпис цього вводу. */ of?: { id: string; name: string; input: string } }[];
  table?: { head: string[]; rows: Cell[][] };
  /** Таблиця «ціль і факт»: рядок заповнено, коли є факт. */
  goal?: boolean;
  photos?: Photo[];
  text?: string;
  /** Готовий текст шаблону: його читають, а не заповнюють. */
  note?: string;
  opts?: { name: string; on: boolean }[];
  /** Чому розділ порожній. */
  gap?: string;
}

/** Протокол у вигляді розділів: для перегляду, аркуша A4, порівняння й сторінки складника. `blank` — бланк: порожні розділи з усіма полями. */
export function sections(f: Fields, blank = false): DocSec[] {
  // Пропущена секція потрібна один раз, а в бланку — з усіма частинами.
  const all = protoPlaces(f).filter((p) => !p.pick?.length).flatMap((p) => (p.pick && blank ? split(p.section).map(({ v, sub, no }) => ({ ...p, section: v, sub, no })) : [p]))
    .filter((p, i, a) => blank || !p.gap || a[i - 1]?.gid !== p.gid);
  return all.map((p, n) => {
    const { section: s, scope, part, rep } = p;
    const who = part ? find(part) : null;
    const gap = p.pick ? `${typeName(s.who)} не вибрано` : p.gap ? 'Такого виробу в складі немає, розділ пропущено' : undefined;
    const at = s.k === 't' ? rows(f, scope, s).map((r) => rowScope(scope, r)) : [scope];
    const refs = at.flatMap((sc) => s.f.flatMap(inputs).filter((x) => isRef(x)).map((x) => ({ id: String(f[key(sc, s, x.id)] ?? ''), field: called(x) }))).filter((x) => x.id);
    const base = {
      id: `${p.gid}.${n}`, gid: p.gid, sub: p.sub, no: p.no ?? '', index: p.index, part: part ?? '', who: s.who, with: p.with ?? [], ties: gap ? [] : tiesOf(f, scope, s), tied: !gap && filled([f[tieKey(scope, s)]].flat()[0]), refs, cols: 1, gap,
      head: [rep && `Замір ${rep}`, p.title].filter(Boolean).join(': '),
      title: [rep && `Замір ${rep}`, part && `${typeName(s.who)} ${who ? titleOf(who) : ''}`.trim(), p.with && `${typeName(s.who)} ${p.with.map((id) => find(id)).map((r) => (r ? titleOf(r) : 'ще не отримано')).join(', ')}`, gap && typeName(s.who), p.title].filter(Boolean).join(': '),
    };
    if (gap && !blank) return base;
    const ofField = (x: Field, i: number) => (x.ins && x.ins.length > 1 && canSplit(x) ? { id: x.id, name: x.n, input: inName(x.ins[i], i) } : undefined);
    if (s.k === 't') {
      return {
        ...base,
        table: {
          head: s.f.map((x) => `${x.n}${isNumber(s, x) && x.u ? `, ${x.u}` : ''}`),
          rows: rows(f, scope, s).map((r) => s.f.map((x) => ({ ref: refOf(x, f[key(rowScope(scope, r), s, x.id)]), text: show(s, { ...x, u: '' }, f[key(rowScope(scope, r), s, x.id)]), bad: outside(s, x, f, rowScope(scope, r)), n: numOf(s, x, f, rowScope(scope, r)), time: isSpan(x) }))),
        },
      };
    }
    if (s.k === 'g') {
      return {
        ...base,
        goal: true,
        table: {
          head: ['Параметр', 'Ціль і допуск', 'Факт'],
          rows: s.f.map((x) => [{ text: `${x.n}${x.u ? `, ${x.u}` : ''}`, bad: false }, { text: limits(s, x, f, scope), bad: false }, { text: show(s, { ...x, u: '' }, f[key(scope, s, x.id)]), bad: outside(s, x, f, scope), n: numOf(s, x, f, scope) }]),
        },
        cells: undefined,
      };
    }
    if (s.k === 'p') return { ...base, cols: [1, 2, 4][s.sty] ?? 2, photos: (f[key(scope, s, 'ph')] as Photo[]) ?? [] };
    if (s.k === 'd') return { ...base, opts: chosen(list(s.o), String(f[key(scope, s, 'd')] ?? '')) };
    if (s.k === 'r') return { ...base, note: s.o };
    if (s.k === 'n') return { ...base, text: f[key(scope, s, 'n')] ?? '' };
    return { ...base, cells: s.f.flatMap((y) => withTries(f, scope, y).map((x, i) => ({ x, of: ofField(y, i) }))).map(({ x, of }) => ({ of, name: x.n, called: called(x), value: show(s, x, f[key(scope, s, x.id)]), note: limits(s, x), bad: outside(s, x, f, scope), n: isSpan(x) ? undefined : numOf(s, x, f, scope), path: key(scope, s, x.id), ref: refOf(x, f[key(scope, s, x.id)]) })) };
  });
}

/** Лише заповнене: без порожніх полів, рядків і стовпців, а секція без жодної відповіді зникає вся. */
export function filledOnly(all: DocSec[]): DocSec[] {
  const trim = (s: DocSec): DocSec | null => {
    if (s.gap) return null;
    if (s.note !== undefined) return s;
    const cells = s.cells?.filter((c) => c.value);
    let table = s.table;
    if (table) {
      const goal = s.goal;
      const rows = table.rows.filter((r) => (goal ? r[2].text : r.some((c) => c.text)));
      const keep = table.head.map((_, i) => goal || rows.some((r) => r[i].text));
      table = rows.length ? { head: table.head.filter((_, i) => keep[i]), rows: rows.map((r) => r.filter((_, i) => keep[i])) } : undefined;
    }
    const some = cells?.length || table || s.photos?.length || s.text || s.opts?.some((o) => o.on);
    return some || s.tied ? { ...s, cells: cells?.length ? cells : undefined, table, photos: s.photos?.length ? s.photos : undefined, text: s.text || undefined, opts: s.opts?.some((o) => o.on) ? s.opts : undefined } : null;
  };
  return grouped(all).flatMap((g) => {
    const left = g.map(trim).filter((s): s is DocSec => !!s);
    // Довідковий текст сам нічого не каже про незаповнену секцію.
    return left.some((s) => s.note === undefined) || g.every((s) => s.note !== undefined) ? left : [];
  });
}

/** Де протоколи про щось інше говорять саме про цей запис. */
export interface Mention {
  p: Rec;
  /** Заповнені розділи про нього. */
  secs: DocSec[];
  /** Розділи про нього є, але їх ще не заповнено. */
  empty: boolean;
  /** Поля, у яких його вибрано. */
  fields: string[];
}
/** Скасовані й замінені протоколи не враховано; складник без жодного введеного значення теж. */
export function mentions(r: Rec): Mention[] {
  const from = [...new Set([...(r.e === 'item' ? protosWith(r.id) : []), ...usedIn(r.id).filter((p) => p.e === 'proto' && p.f.item !== r.id && !dead(p))])];
  return from.sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0)).map((p) => {
    const all = sections(p.f);
    const mine = (s: DocSec) => (s.part === r.id || s.with.includes(r.id) || s.ties.includes(r.id)) && !s.gap && s.note === undefined;
    const secs = filledOnly(all).filter((s) => mine(s) && (s.cells || s.table || s.photos || s.text || s.opts));
    return { p, secs, empty: !secs.length && all.some(mine), fields: [...new Set(all.flatMap((s) => [...s.refs.filter((x) => x.id === r.id).map((x) => [s.title, x.field].filter(Boolean).join(', ')), ...(s.ties.includes(r.id) && s.note !== undefined ? [`${s.title}, ${s.sub || 'довідковий текст'}`] : [])]))] };
  });
}

export const progress = (f: Fields, left: number): string => {
  const b = f.body as Body | undefined;
  if (!b) return 'Основу й шаблон ще не вибрано';
  return left ? `Лишилося заповнити: ${left}` : 'Усе заповнено, можна передати на перевірку';
};
