/** Дані застосунку без інтерфейсу: шаблони, шляхи полів, перевірки, номери. */

export type Fields = Record<string, any>;
export type Entity = 'person' | 'type' | 'work' | 'item' | 'lot' | 'tool' | 'tpl' | 'proto' | 'cmp' | 'org';
export const ENTITIES: Entity[] = ['person', 'type', 'work', 'item', 'lot', 'tool', 'tpl', 'proto', 'cmp', 'org'];
/** Спільні налаштування мають сталий id, тож на всіх пристроях це той самий запис. */
export const ORG = '00000000-0000-4000-8000-000000000001';

export interface Photo {
  /** Ім'я фото у сховищі. */
  n: string;
  /** Мініатюра data:-адресою: її видно в списках, навіть якщо саме фото ще не отримано. */
  t: string;
}

// ---- шаблон

/** f поля, t таблиця, g ціль і факт, p фото, d рішення, n примітка */
export type SecKind = 'f' | 't' | 'g' | 'p' | 'd' | 'n';
export const KIND: Record<SecKind, string> = { f: 'Поля', t: 'Таблиця', g: 'Ціль і факт', p: 'Фото', d: 'Рішення', n: 'Примітка' };
export const FIELD_TYPES = ['Число', 'Текст', 'Вибір', 'Так чи ні', 'Дата й час', 'Матеріал', 'Обладнання'];
export const PREFILL = ['Порожнє', 'З шаблону', 'З попереднього протоколу'];

export interface Field {
  id: string;
  n: string;
  /** Індекс у FIELD_TYPES. */
  ty: number;
  u: string;
  /** Найменше значення; у секції «Ціль і факт» — ціль. */
  lo: string;
  /** Найбільше значення; у секції «Ціль і факт» — допуск ±. */
  hi: string;
  /** Варіанти через кому. */
  o: string;
  req: boolean;
  /** Індекс у PREFILL. */
  p: number;
  v: string;
  /** Поле запису прибрали з шаблону: видно лише там, де його вже заповнили. */
  off?: boolean;
}
export interface Section {
  id: string;
  k: SecKind;
  t: string;
  /** Варіант вигляду; залежить від виду секції. */
  sty: number;
  /** Варіанти рішення через кому. */
  o: string;
  /** Чого стосується секція: тип складника, LOT чи TOOL; порожньо — виріб загалом. */
  who: string;
  f: Field[];
}
/** Секція про матеріал або обладнання: конкретні записи вибирають у протоколі. */
export const LOT = '@lot';
export const TOOL = '@tool';
export const isPicked = (s: Section): boolean => s.who === LOT || s.who === TOOL;
export interface Step {
  id: string;
  t: string;
  s: Section[];
}
export interface Body {
  /** 0 покроково, 1 однією сторінкою, 2 журнал замірів */
  look: number;
  tight: boolean;
  sign: boolean;
  steps: Step[];
}

const ABC = '0123456789abcdefghijklmnopqrstuvwxyz';
export const sid = (): string => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ABC[b % 36]).join('');

export const field = (n: string, ty = 0, more: Partial<Field> = {}): Field => ({ id: sid(), n, ty, u: '', lo: '', hi: '', o: '', req: true, p: 0, v: '', ...more });
export const section = (k: SecKind, t: string, f: Field[] = [], sty = 0, o = ''): Section => ({ id: sid(), k, t, sty, o, who: '', f });
/** Умовна секція для власних полів матеріалу чи обладнання: значення лежать за ключами v.0.x.<поле>. */
export const OWN: Section = { id: 'x', k: 'f', t: 'Поля', sty: 0, o: '', who: '', f: [] };
/** Типи полів запису: ті самі, що в протоколі, але дата без часу й без посилань на інші записи. */
export const OWN_TYPES = ['Число', 'Текст', 'Вибір', 'Так чи ні', 'Дата'];
export const step = (t: string, s: Section[]): Step => ({ id: sid(), t, s });
const body = (steps: Step[], look = 0): Body => ({ look, tight: false, sign: true, steps });

/** Новий шаблон порожній: назви, поля й межі вводить людина. */
export const blank = (): Body => body([step('Крок 1', [])]);

export const list = (text: string): string[] => text.split(',').map((x) => x.trim()).filter(Boolean);
/** null — порожньо, NaN — не число. */
export const num = (x: unknown): number | null => {
  if (typeof x === 'number') return x;
  const s = String(x ?? '').trim();
  return s === '' ? null : /^[-−]?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.').replace('−', '-')) : NaN;
};
export const showNum = (x: unknown): string => String(x).replace('.', ',');
export const isNumber = (s: Section, f: Field): boolean => s.k === 'g' || f.ty === 0;

/** Звідки поле може отримати початкове значення: факт вимірюють, час ставлять під час роботи, рядки таблиці щоразу нові. */
export const prefills = (s: Section, f: Field): number[] => (s.k === 'g' ? [0] : [0, ...(f.ty < 4 ? [1] : []), ...(s.k === 'f' ? [2] : [])]);
export const prefill = (s: Section, f: Field): number => (prefills(s, f).includes(f.p) ? f.p : 0);

export interface Problem {
  text: string;
  step?: number;
  /** id поля, яке треба відкрити. */
  field?: string;
}

export function checkTemplate(name: string, b: Body): Problem[] {
  const out: Problem[] = [];
  if (!name.trim()) out.push({ text: 'Немає назви шаблону' });
  b.steps.forEach((k, i) => {
    const where = k.t.trim() || `Крок ${i + 1}`;
    const at = (text: string, id?: string) => out.push({ text, step: i, field: id });
    if (!k.t.trim()) at(`Крок ${i + 1}: немає назви`);
    if (!k.s.length) at(`${where}: немає секцій`);
    k.s.forEach((s, j) => {
      const v = `${where}, ${s.t.trim() || `секція ${j + 1}`}`;
      const seen = new Set<string>();
      if (!s.t.trim()) at(`${v}: немає назви`);
      if (s.k === 'd' && list(s.o).length < 2) at(`${v}: потрібні щонайменше два варіанти`);
      if ('ftg'.includes(s.k) && !s.f.length) at(`${v}: немає полів`);
      s.f.forEach((f, n) => {
        const a = f.n.trim();
        const [lo, hi, isNum] = [num(f.lo), num(f.hi), isNumber(s, f)];
        if (!a) at(`${v}: поле ${n + 1} без назви`, f.id);
        else if (seen.has(a)) at(`${v}: поле «${a}» повторюється`, f.id);
        seen.add(a);
        if (s.k !== 'g' && f.ty === 2 && list(f.o).length < 2) at(`${v}, ${a}: потрібні щонайменше два варіанти`, f.id);
        if (isNum && (Number.isNaN(lo) || Number.isNaN(hi))) at(`${v}, ${a}: межа має бути числом`, f.id);
        else if (s.k === 'g' && s.sty === 0 && (lo == null || hi == null || hi < 0)) at(`${v}, ${a}: потрібні ціль і допуск`, f.id);
        else if (s.k !== 'g' && isNum && lo != null && hi != null && lo > hi) at(`${v}, ${a}: найменше більше за найбільше`, f.id);
        if (prefill(s, f) === 1) {
          const z = num(f.v);
          if (!f.v.trim()) at(`${v}, ${a}: немає початкового значення`, f.id);
          else if (isNum && Number.isNaN(z)) at(`${v}, ${a}: початкове значення має бути числом`, f.id);
          else if (f.ty === 2 && !list(f.o).includes(f.v)) at(`${v}, ${a}: початкового значення немає серед варіантів`, f.id);
        }
      });
    });
  });
  return out;
}

/** Перевірка шаблону полів запису. */
export const checkFields = (name: string, fields: Field[]): Problem[] =>
  checkTemplate(name, { look: 0, tight: false, sign: false, steps: [step('-', [{ ...OWN, f: fields.filter((x) => !x.off) }])] })
    .filter((p) => !p.text.endsWith('немає полів')).map((p) => ({ ...p, text: p.text.replace('-, Поля, ', '').replace('-, Поля: ', '') }));

// ---- значення протоколу

/*
 * Поля протоколу:
 *   v.<місце>.<секція>.<поле>    значення
 *   row.<місце>.<секція>.<рядок> порядок рядка таблиці, null — вилучений
 *   rep.<замір>                  порядок заміру в журналі
 *   ref.<місце>.<секція>.<uuid>  порядок матеріалу чи обладнання, якого стосується секція
 *   link.<uuid>                  прив'язаний матеріал або обладнання ('lot' | 'tool')
 *   pre.<поле>                   true — заповнене наперед ще не перевірено
 *   parts                        склад виробу, зафіксований під час заповнення
 * Місце: 0, c<uuid складника, матеріалу чи обладнання>, r<замір>, через двокрапку w<рядок>.
 */
export const key = (scope: string, s: Section, f: string): string => `v.${scope}.${s.id}.${f}`;

const ordered = (f: Fields, prefix: string): string[] =>
  Object.keys(f).filter((k) => k.startsWith(prefix) && f[k] != null).sort((a, b) => f[a] - f[b] || (a < b ? -1 : 1)).map((k) => k.slice(prefix.length));

export const rows = (f: Fields, scope: string, s: Section): string[] => [...(s.sty === 1 ? ['1', '2', '3'] : []), ...ordered(f, `row.${scope}.${s.id}.`)];
export const refs = (f: Fields, scope: string, s: Section): string[] => ordered(f, `ref.${scope}.${s.id}.`);
export const reps = (f: Fields): string[] => ordered(f, 'rep.');
export const rowScope = (scope: string, row: string): string => `${scope}:w${row}`;
export const partOf = (scope: string): string => /(?:^|:)c([0-9a-f-]{36})/.exec(scope)?.[1] ?? '';

export interface Place {
  step: Step;
  index: number;
  section: Section;
  scope: string;
  /** Номер заміру в журналі, від 1. */
  rep?: number;
  /** id складника, матеріалу або обладнання. */
  part?: string;
  /** Місце вибору записів для секції; самі записи йдуть окремими місцями після нього. */
  pick?: string[];
  /** Заповнювати нічого: складника такого типу у виробі немає або це місце вибору. */
  gap?: boolean;
}

/** Секції протоколу в порядку заповнення з урахуванням складників і повторних замірів. */
export function places(b: Body, f: Fields, type: string, parts: { id: string; type: string }[]): Place[] {
  const out: Place[] = [];
  const add = (st: Step, index: number, base: string, rep?: number) => {
    for (const s of st.s) {
      if (!s.who || s.who === type) {
        out.push({ step: st, index, section: s, scope: base || '0', rep });
        continue;
      }
      if (isPicked(s)) {
        const own = refs(f, base || '0', s);
        out.push({ step: st, index, section: s, scope: base || '0', rep, gap: true, pick: own });
        for (const id of own) out.push({ step: st, index, section: s, scope: [base, `c${id}`].filter(Boolean).join(':'), rep, part: id });
        continue;
      }
      const own = parts.filter((p) => p.type === s.who);
      if (!own.length) out.push({ step: st, index, section: s, scope: '', rep, gap: true });
      for (const p of own) out.push({ step: st, index, section: s, scope: [base, `c${p.id}`].filter(Boolean).join(':'), rep, part: p.id });
    }
  };
  if (b.look === 2 && b.steps.length > 1) {
    add(b.steps[0], 0, '');
    reps(f).forEach((id, i) => b.steps.slice(1).forEach((st, n) => add(st, n + 1, `r${id}`, i + 1)));
  } else b.steps.forEach((st, i) => add(st, i, ''));
  return out;
}

export const filled = (v: unknown): boolean => v != null && v !== '' && !(Array.isArray(v) && !v.length);

/** Допустиме значення поля або порожній рядок. */
export function limits(s: Section, f: Field, v: Fields = {}, scope = '0'): string {
  if (s.k === 'g') {
    const [t, d] = s.sty === 0 ? [f.lo, f.hi] : [v[key(scope, s, `${f.id}_t`)], v[key(scope, s, `${f.id}_d`)]];
    return filled(t) ? `${showNum(t)} ± ${showNum(filled(d) ? d : 0)}` : '';
  }
  return f.ty === 0 ? [f.lo && `від ${showNum(f.lo)}`, f.hi && `до ${showNum(f.hi)}`].filter(Boolean).join(' ') : '';
}

/** Відхилення від межі: true, якщо число поза допуском. */
export function outside(s: Section, f: Field, v: Fields, scope: string): boolean {
  if (!isNumber(s, f)) return false;
  const x = num(v[key(scope, s, f.id)]);
  if (x == null || Number.isNaN(x)) return false;
  const eps = 1e-9;
  if (s.k === 'g') {
    const t = num(s.sty === 0 ? f.lo : v[key(scope, s, `${f.id}_t`)]);
    const d = num(s.sty === 0 ? f.hi : v[key(scope, s, `${f.id}_d`)]) ?? 0;
    return t != null && !Number.isNaN(t) && !Number.isNaN(d) && Math.abs(x - t) > d + eps;
  }
  const [lo, hi] = [num(f.lo), num(f.hi)];
  return (lo != null && x < lo - eps) || (hi != null && x > hi + eps);
}

export interface Missing {
  text: string;
  index: number;
  /** Складник, якого стосується поле. */
  part?: string;
}

/** Чого бракує, щоб позначити протокол заповненим. */
export function missing(b: Body, v: Fields, all: Place[]): Missing[] {
  const out: Missing[] = [];
  if (b.look === 2 && b.steps.length > 1 && !reps(v).length) out.push({ text: 'Немає жодного заміру', index: 1 });
  for (const { step: st, index, section: s, scope, rep, gap, part, pick } of all) {
    if (gap && !pick) continue;
    const at = `${st.t}${rep ? `, замір ${rep}` : ''}, ${s.t}`;
    if (pick) {
      if (!pick.length && (s.k === 'd' || s.f.some((f) => f.req))) out.push({ text: `${at}: виберіть ${s.who === LOT ? 'матеріал' : 'обладнання'}`, index });
      continue;
    }
    const need = (sc: string, f: Field, where: string) => {
      const x = v[key(sc, s, f.id)];
      if (f.req && !filled(x)) out.push({ text: `${where}: ${f.n}`, index, part });
      else if (isNumber(s, f) && Number.isNaN(num(x))) out.push({ text: `${where}: ${f.n} має бути числом`, index, part });
      if (s.k === 'g' && s.sty === 1 && f.req && !filled(v[key(sc, s, `${f.id}_t`)])) out.push({ text: `${where}: ${f.n}, ціль`, index, part });
    };
    if (s.k === 't') {
      const rs = rows(v, scope, s);
      if (!rs.length && s.f.some((f) => f.req)) out.push({ text: `${at}: немає рядків`, index, part });
      rs.forEach((r, i) => s.f.forEach((f) => need(rowScope(scope, r), f, `${at}, рядок ${i + 1}`)));
    } else if (s.k === 'd') {
      if (!filled(v[key(scope, s, 'd')])) out.push({ text: at, index, part });
    } else s.f.forEach((f) => need(scope, f, at));
  }
  const open = new Set(Object.keys(v).filter((k) => k.startsWith('pre.') && v[k] === true).map((k) => k.slice(4)));
  b.steps.forEach((st, index) => {
    if (st.s.some((s) => s.f.some((f) => open.has(f.id)))) out.push({ text: `${st.t}: перевірте заповнене наперед`, index });
  });
  return out;
}

/** Рішення протоколу: про виріб загалом або про складник. Діє останнє за порядком. */
export function decision(v: Fields, all: Place[], part = ''): string {
  const d = all.filter((p) => p.section.k === 'd' && !p.gap && (p.part ?? '') === part).map((p) => v[key(p.scope, p.section, 'd')]).filter(filled);
  return d.at(-1) ?? '';
}
export const toneOf = (text: string): '' | 'ok' | 'warn' | 'bad' => (!text ? '' : /брак|непридат|не придат/i.test(text) ? 'bad' : /доопрац|умовн/i.test(text) ? 'warn' : 'ok');

// ---- номери

export interface CodeRule {
  parts: { k: 'text' | 'mark' | 'year' | 'month' | 'count'; v?: string }[];
  sep: string;
  digits: number;
  /** true — лічба одна на всі позначки й роки. */
  through: boolean;
}
export type Coded = 'item' | 'proto' | 'lot' | 'tool';
export const CODE_PARTS = { text: 'Свій текст', mark: 'Позначка', year: 'Рік', month: 'Місяць', count: 'Лічильник' };
const rule = (...parts: CodeRule['parts']): CodeRule => ({ parts, sep: '-', digits: 4, through: false });
export const CODES: Record<Coded, CodeRule> = {
  item: rule({ k: 'mark' }, { k: 'count' }),
  proto: rule({ k: 'text', v: 'ПР' }, { k: 'year' }, { k: 'count' }),
  lot: rule({ k: 'text', v: 'М' }, { k: 'count' }),
  tool: rule({ k: 'text', v: 'ОБ' }, { k: 'count' }),
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Наступний вільний номер. `used` — номери всіх записів, зокрема чернеток і вилучених. */
export function nextNumber(r: CodeRule, mark: string, used: string[], now = new Date()): string {
  const fixed = (p: CodeRule['parts'][number]) =>
    p.k === 'text' ? p.v ?? '' : p.k === 'mark' ? mark : p.k === 'year' ? String(now.getFullYear()) : p.k === 'month' ? String(now.getMonth() + 1).padStart(2, '0') : '';
  const parts = r.parts.filter((p) => p.k === 'count' || fixed(p));
  const any = { mark: '.+?', year: '\\d{4}', month: '\\d{2}' } as Record<string, string>;
  const re = new RegExp(`^${parts.map((p) => (p.k === 'count' ? '(\\d+)' : r.through && any[p.k] ? any[p.k] : esc(fixed(p)))).join(esc(r.sep))}$`);
  const top = used.reduce((m, n) => Math.max(m, Number(re.exec(n)?.[1] ?? 0)), 0);
  return parts.map((p) => (p.k === 'count' ? String(top + 1).padStart(r.digits, '0') : fixed(p))).join(r.sep);
}
