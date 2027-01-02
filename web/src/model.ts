/** Дані застосунку без інтерфейсу: шаблони, шляхи полів, перевірки, номери. */

export type Fields = Record<string, any>;
/** Сторінки заповнення: усе разом, журнал замірів або по одній на крок. */
export const pagesOf = (b: Body): string[] => (b.look === 1 ? ['Усі дані'] : b.look === 2 && b.steps.length > 1 ? [b.steps[0].t, 'Заміри'] : b.steps.map((s) => s.t));
export const pageAt = (b: Body, step: number): number => (b.look === 1 ? 0 : b.look === 2 && b.steps.length > 1 ? Math.min(step, 1) : step);
export type Entity = 'person' | 'type' | 'work' | 'item' | 'draw' | 'lot' | 'tool' | 'tpl' | 'proto' | 'study' | 'cmp' | 'org';
export const ENTITIES: Entity[] = ['person', 'type', 'work', 'item', 'draw', 'lot', 'tool', 'tpl', 'proto', 'study', 'cmp', 'org'];
/** Спільні налаштування мають сталий id, тож на всіх пристроях це той самий запис. */
export const ORG = '00000000-0000-4000-8000-000000000001';

/** Записи з власним шаблоном полів, які прив'язують до виробів і протоколів. */
export type Thing = 'draw' | 'lot' | 'tool';
export const THINGS: Thing[] = ['lot', 'tool', 'draw'];
/** Записи, до яких прив'язують поля й секції. */
export type Kind = Thing | 'item';
export const KINDS: Kind[] = ['item', ...THINGS];
/** Записи, поля яких задає шаблон. */
export const isKind = (e: unknown): e is Kind => KINDS.includes(e as Kind);
export const isThing = (e: unknown): e is Thing => THINGS.includes(e as Thing);

/** Файл креслення: PDF, зображення або файл САПР. */
export interface Attached {
  /** Ім'я у сховищі. */
  n: string;
  name: string;
  type: string;
  size: number;
}
export interface Photo {
  /** Ім'я фото у сховищі. */
  n: string;
  /** Мініатюра data:-адресою: її видно в списках, навіть якщо саме фото ще не отримано. */
  t: string;
}

// ---- шаблон

/** f поля, t таблиця, g ціль і факт, p фото, d рішення, n примітка */
/** 'm' — секція з будь-якими полями; решта — частини, на які вона ділиться під час показу (так само виглядали секції старих шаблонів). */
export type SecKind = 'm' | 'f' | 't' | 'g' | 'p' | 'd' | 'n' | 'r';
/** Поля, які займають окрему частину секції. */
export type FieldKind = 'n' | 'r' | 'g' | 't' | 'p' | 'd';
export const KIND: Record<FieldKind, string> = { n: 'Текстова область', r: 'Довідковий текст', g: 'Ціль і факт', t: 'Таблиця', p: 'Фото', d: 'Вибір' };
export const FIELD_TYPES = ['Цифрове поле', 'Текстове поле', 'Вибір', 'Так чи ні', 'Дата й час', 'Матеріал', 'Обладнання', 'Таймер', 'Секундомір', 'Виріб', 'Дата', 'Час', 'Креслення'];
/** Поля дати й часу можуть заповнитися самі. */
export const isMoment = (f: Field): boolean => !f.k && [4, 10, 11].includes(f.ty);
/** Порядок типів у конструкторі: номер у FIELD_TYPES або вид складного поля. */
export const TYPE_GROUPS: [string, string[]][] = [
  ['Текст і числа', ['1', '0', 'n', 'r']], ['Час', ['10', '11', '4', '7', '8']], ['Вибір', ['2', '3']], ['Вимірювання', ['g', 't']], ['Записи й фото', ['9', '5', '6', '12', 'p']],
];
/** На який запис посилається поле. */
export const refKind = (f: Field): Kind | null => (f.k ? null : ({ 5: 'lot', 6: 'tool', 9: 'item', 12: 'draw' } as Record<number, Kind>)[f.ty] ?? null);
export const isRef = (f: Field): boolean => refKind(f) !== null;
/** Поле зберігає тривалість у секундах. */
export const isSpan = (f: Field): boolean => !f.k && (f.ty === 7 || f.ty === 8);
export const PREFILL = ['Порожнє', 'З шаблону', 'З попереднього протоколу', 'Теперішній час'];

/** Прив'язка поля до запису. */
export interface Tie {
  /** Вид запису; порожньо — будь-який. */
  k: Kind | '';
  /** Записи, вибрані в шаблоні; до версії 0.15 — один запис в `id`. */
  ids?: string[];
  id?: string;
  /** Під час заповнення запис можна вибрати або змінити. */
  ask?: boolean;
}

/** Повторні спроби таймера: чи пояснюють їх і як підписано пояснення. */
export interface Again {
  /** Без текстової області. */
  off?: boolean;
  n: string;
  /** Підказка під назвою. */
  hint: string;
  req: boolean;
}

/** Один із кількох вводів поля: підпис і власне початкове значення. */
export interface In {
  id: string;
  n: string;
  v: string;
}

export interface Field {
  id: string;
  n: string;
  /** Місце в секції, наприклад «поле 2»: так називають поле без назви там, де його інакше не впізнати. */
  no?: string;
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
  /** Скільки відраховує таймер, наприклад 5:00. */
  dur?: string;
  /** Кілька вводів в одному полі. У першого `id` порожній: його значення лежить там само, де значення звичайного поля. */
  ins?: In[];
  /** Таймер або секундомір можна запустити ще раз окремою спробою. */
  again?: Again;
  /** «Вибір» приймає й власну відповідь. */
  any?: boolean;
  tie?: Tie;
  /** Складне поле; без нього вид визначає `ty`. 'd' — вибір, що визначає стан виробу. */
  k?: FieldKind;
  /** Варіант вигляду складного поля. */
  sty?: number;
  /** Стовпці таблиці. */
  f?: Field[];
}
export interface Section {
  id: string;
  k: SecKind;
  t: string;
  /** Варіант вигляду; залежить від виду секції. */
  sty: number;
  /** Варіанти рішення через кому. */
  o: string;
  /** Чого стосується секція: тип складника або вид запису з WHO; порожньо — виріб загалом. */
  who: string;
  /** Записи, вибрані в шаблоні для секції з WHO. */
  pre?: string[];
  /** Кожен вибраний запис має власні поля; інакше поля спільні для всіх. */
  each?: boolean;
  /** Під час заповнення вибрані в шаблоні записи не змінюють. */
  lock?: boolean;
  f: Field[];
  /** Для частини, утвореної з одного поля: його прив'язка, id і своя відповідь у виборі. */
  tie?: Tie;
  tid?: string;
  any?: boolean;
  /** Частину, утворену з одного поля, треба заповнити. */
  req?: boolean;
}
/** Секція про вибраний запис: конкретні записи вибирають у протоколі. */
export const LOT = '@lot';
export const TOOL = '@tool';
export const DRAW = '@draw';
export const WHO: Record<Kind, string> = { item: '@item', draw: DRAW, lot: LOT, tool: TOOL };
export const whoThing = (who = ''): Kind | null => KINDS.find((e) => WHO[e] === who) ?? null;
export const isPicked = (s: Section): boolean => whoThing(s.who) !== null;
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
export const OWN_TYPES = ['Цифрове поле', 'Текстове поле', 'Вибір', 'Так чи ні', 'Дата'];
/** Стандартні поля виробу, креслення, матеріалу й обладнання. Їхні значення лежать у записі під цими самими ключами. */
export const STD_FIELDS: Record<Kind, Field[]> = {
  item: [field('Опис', 1, { id: 'note', k: 'n', req: false })],
  draw: [field('Ревізія', 1, { id: 'rev', req: false }), field('Дата', 4, { id: 'date', req: false }), field('Розробив(-ла)', 1, { id: 'author', req: false }), field('Примітка', 1, { id: 'note', k: 'n', req: false })],
  lot: [field('Постачальник', 1, { id: 'maker', req: false }), field('Партія', 1, { id: 'batch', req: false }), field('Кількість', 1, { id: 'left', req: false }), field('Примітка', 1, { id: 'note', k: 'n', req: false })],
  tool: [field('Вид', 1, { id: 'sort', req: false }), field('Заводський №', 1, { id: 'serial', req: false }), field('Примітка', 1, { id: 'note', k: 'n', req: false })],
};
const STD_IDS = new Set(Object.values(STD_FIELDS).flat().map((x) => x.id));
/** Поля шаблону запису. Доки шаблон не змінювали, стандартні поля беруться звідси; `hide` — позначки шаблонів до версії 0.8. */
export const cardFields = (t: Fields): Field[] => {
  const own = (t.fields ?? []) as Field[];
  if (t.std) return own;
  const std = (STD_FIELDS[t.for as Kind] ?? []).map((x) => ((t.hide ?? []).includes(x.id) ? { ...x, off: true } : x));
  return [...std.filter((x) => x.id !== 'note'), ...own, ...std.filter((x) => x.id === 'note')];
};
export const step = (t: string, s: Section[]): Step => ({ id: sid(), t, s });
const body = (steps: Step[], look = 0): Body => ({ look, tight: false, sign: true, steps });

/** Новий шаблон порожній: назви, поля й межі вводить людина. */
export const blank = (): Body => body([step('Крок 1', [])]);

/** Варіанти: по одному в рядку; у старих шаблонах — через кому. */
export const list = (text: string): string[] => text.split(text.includes('\n') ? '\n' : ',').map((x) => x.trim()).filter(Boolean);
/** null — порожньо, NaN — не число. */
export const num = (x: unknown): number | null => {
  if (typeof x === 'number') return x;
  const s = String(x ?? '').trim();
  return s === '' ? null : /^[-−]?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.').replace('−', '-')) : NaN;
};
/** Тривалість у секундах: «5» — хвилини, «5:30» — хвилини й секунди, «1:05:30» — з годинами. */
export const span = (x: unknown): number | null => {
  if (typeof x === 'number') return x;
  const s = String(x ?? '').trim().replace(',', '.');
  if (!s) return null;
  if (!/^\d+(:[0-5]?\d){0,2}(\.\d+)?$/.test(s) || (s.includes('.') && !s.includes(':'))) return NaN;
  const a = s.split(':').map(Number);
  return a.length === 1 ? a[0] * 60 : a.reduce((n, y) => n * 60 + y, 0);
};
export const showSpan = (x: unknown): string => {
  if (typeof x !== 'number') return String(x ?? '');
  const t = Math.round(x * 10);
  const [h, m, s] = [Math.floor(t / 36000), Math.floor(t / 600) % 60, Math.floor(t / 10) % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}${t % 10 ? `,${t % 10}` : ''}`;
};
/** Чи може поле мати кілька вводів: таймер має повторні спроби, решта складних полів і так приймає кілька значень. */
export const canSplit = (f: Field): boolean => (f.k ? f.k === 'n' : !isSpan(f));
export const inName = (x: In, i: number): string => x.n.trim() || `Ввід ${i + 1}`;
/** Кожен ввід окремим полем; звичайне поле лишається собою. */
export const inputs = (f: Field): Field[] => (!f.ins?.length || !canSplit(f) ? [f]
  : f.ins.map((x, i) => ({ ...f, ins: undefined, id: x.id ? `${f.id}_${x.id}` : f.id, n: [f.n, inName(x, i)].filter(Boolean).join(': '), v: x.v, ...(f.k ? { ty: 1 } : {}) })));
export const showNum = (x: unknown): string => String(x).replace('.', ',');
export const isNumber = (s: Section, f: Field): boolean => s.k === 'g' || f.k === 'g' || (!f.k && f.ty === 0);

/** Звідки поле може отримати початкове значення: факт вимірюють, час ставлять під час роботи, рядки таблиці щоразу нові. */
export const prefills = (s: Section, f: Field): number[] => (s.k === 'g' || f.k ? [0] : [0, ...(f.ty < 4 ? [1] : []), ...(isMoment(f) && s.id !== OWN.id ? [3] : []), ...((s.k === 'f' || s.k === 'm') && !isMoment(f) && !isSpan(f) ? [2] : [])]);
export const prefill = (s: Section, f: Field): number => (prefills(s, f).includes(f.p) ? f.p : 0);

// ---- секції з різними полями

const mixedCache = new WeakMap<Body, Body>();
const toMixed = (s: Section): Section => {
  if (s.k === 'm') return s;
  const f = s.k === 'f' ? s.f : s.k === 'g' ? s.f.map((x) => ({ ...x, k: 'g' as const, sty: s.sty }))
    // id поля збігається з id секції, тому значення старих протоколів лишаються на своїх місцях.
    : [field(s.t, 1, { id: s.id, k: s.k, sty: s.sty, o: s.o, f: s.f, req: s.k === 'd' || (s.k === 't' && s.f.some((x) => x.req)) })];
  return { id: s.id, k: 'm', t: s.t, sty: s.k === 'f' ? s.sty : 1, o: '', who: s.who, f };
};
/** Шаблон, у якому кожна секція приймає будь-які поля. Старі шаблони перетворюються тут. */
export function mixed(b: Body): Body {
  const known = mixedCache.get(b);
  if (known) return known;
  const m = b.steps.every((x) => x.s.every((s) => s.k === 'm')) ? b : { ...b, steps: b.steps.map((x) => ({ ...x, s: x.s.map(toMixed) })) };
  mixedCache.set(b, m);
  return m;
}
/** Єдине поле секції без власної назви: його підписує назва секції. */
const nameless = (s: Section): boolean => s.f.length === 1 && s.f[0].k !== 'g' && (!s.f[0].n.trim() || s.f[0].n.trim() === s.t.trim());
/** Назва для повідомлень і порівняння; у поля без назви — його місце в секції. */
export interface Split { v: Section; sub: string; /** Місце поля без назви. */ no: string }
export const called = (f: Field): string => [f.no, f.n].filter(Boolean).join(', ');
/** Поля з назвами для карток записів: без назви значення там не пояснити. */
export const titled = (a: Field[]): Field[] => a.map((x, i) => (x.n.trim() ? x : { ...x, n: `Поле ${i + 1}` }));
/** Частини секції в порядку показу: сусідні прості поля разом, кожне складне окремо. */
export function split(s: Section): Split[] {
  const out: Split[] = [];
  const solo = nameless(s);
  s.f.forEach((y, i) => {
    const no = solo || y.n.trim() || y.k === 'r' ? '' : `поле ${i + 1}`;
    // У таблиці «Ціль і факт» назва поля підписує рядок, тому порожньою не буває.
    const x = !no ? y : y.k === 'g' ? { ...y, n: `Поле ${i + 1}` } : { ...y, n: '', no };
    const k = x.k === 'n' && x.ins?.length ? 'f' : x.k ?? 'f';
    const last = out.at(-1)?.v;
    // Поле з прив'язкою стоїть окремою частиною: так видно, до чого вона належить.
    const own = x.tie ? { tie: x.tie, tid: x.id } : {};
    if (k === 'f' || k === 'g') {
      const sty = k === 'f' ? s.sty : x.sty ?? 0;
      if (last?.k === k && last.sty === sty && !last.tie && !x.tie) last.f.push(x);
      else out.push({ v: { id: s.id, k, t: s.t, sty, o: '', who: s.who, f: [solo ? { ...x, n: '' } : x], ...own }, sub: '', no: '' });
    } else out.push({ v: { id: x.id, k, t: x.n || s.t, sty: x.sty ?? 0, o: k === 'r' ? x.v : x.o, who: s.who, f: (x.f ?? []).map((c, n) => (c.n.trim() ? c : { ...c, n: `Стовпець ${n + 1}` })), req: x.req, any: x.any, ...own }, sub: solo ? '' : x.n, no });
  });
  return out;
}
/** Сусідні частини однієї секції разом; секція з вибраними записами теж одна. */
export const grouped = <T extends { gid: string; host?: string }>(a: T[]): T[][] => {
  const at = (x: T) => x.host ?? x.gid;
  const out: T[][] = [];
  for (const x of a) {
    const last = out.at(-1)?.[0];
    if (last && at(last) === at(x)) out.at(-1)!.push(x);
    else out.push([x]);
  }
  return out;
};

export interface Problem {
  text: string;
  step?: number;
  /** id поля, яке треба відкрити. */
  field?: string;
}

export function checkTemplate(name: string, b: Body): Problem[] {
  const out: Problem[] = [];
  if (!name.trim()) out.push({ text: 'Немає назви шаблону' });
  mixed(b).steps.forEach((k, i) => {
    const where = k.t.trim() || `Крок ${i + 1}`;
    const at = (text: string, id?: string) => out.push({ text, step: i, field: id });
    if (!k.t.trim()) at(`Крок ${i + 1}: немає назви`);
    if (!k.s.length) at(`${where}: немає секцій`);
    k.s.forEach((s, j) => {
      const v = `${where}, ${s.t.trim() || `секція ${j + 1}`}`;
      if (!s.t.trim()) at(`${v}: немає назви`, s.id);
      if (!s.f.length) at(`${v}: немає полів`, s.id);
      if (isPicked(s) && s.lock && !s.pre?.length) at(`${v}: виберіть запис або дозвольте вибір у протоколі`, s.id);
      // Назви необов'язкові, але однакових бути не може.
      const names = (fs: Field[], w: string, one: string, open?: string) => {
        const seen = new Set<string>();
        fs.forEach((f) => {
          const a = f.n.trim();
          if (!a) return;
          if (seen.has(a)) at(`${w}: ${one} «${a}» повторюється`, open ?? f.id);
          seen.add(a);
        });
      };
      const check = (f: Field, w: string, open: string) => {
        const [lo, hi, isNum] = [num(f.lo), num(f.hi), isNumber(s, f)];
        if (!f.k && f.ty === 2 && !list(f.o).length) at(`${w}: потрібен щонайменше один варіант`, open);
        if (isNum && (Number.isNaN(lo) || Number.isNaN(hi))) at(`${w}: межа має бути числом`, open);
        else if (f.k === 'g' && !f.sty && (lo == null || hi == null || hi < 0)) at(`${w}: потрібні ціль і допуск`, open);
        else if (f.k !== 'g' && isNum && lo != null && hi != null && lo > hi) at(`${w}: найменше більше за найбільше`, open);
        if (!f.k && f.ty === 7 && f.dur && !(span(f.dur)! > 0)) at(`${w}: тривалість має бути часом, наприклад 5:00`, open);
        if (f.again && !f.again.off && !f.again.n.trim()) at(`${w}: назвіть текстову область для повторної спроби`, open);
        const ins = f.ins?.map((x) => x.n.trim()).filter(Boolean) ?? [];
        if (new Set(ins).size < ins.length) at(`${w}: підписи вводів повторюються`, open);
        if (prefill(s, f) === 1) {
          const all = inputs(f).map((x) => x.v).filter((x) => x.trim());
          if (!all.length) at(`${w}: немає початкового значення`, open);
          else if (isNum && all.some((x) => Number.isNaN(num(x)))) at(`${w}: початкове значення має бути числом`, open);
          else if (f.ty === 2 && all.some((x) => !list(f.o).includes(x))) at(`${w}: початкового значення немає серед варіантів`, open);
        }
      };
      names(s.f, v, 'поле');
      for (const [i, f] of s.f.entries()) {
        const w = `${v}, ${f.n.trim() || `поле ${i + 1}`}`;
        if (f.tie && !f.tie.ask && !tieIds(f.tie).length) at(`${w}: виберіть запис або дозвольте вибір у протоколі`, f.id);
        if (f.k === 'r' && !f.v.trim()) at(`${v}, довідковий текст ${f.n.trim()}: немає тексту`, f.id);
        if (f.k === 'd' && !list(f.o).length) at(`${w}: потрібен щонайменше один варіант`, f.id);
        else if (f.k === 't') {
          if (!f.f?.length) at(`${w}: немає стовпців`, f.id);
          names(f.f ?? [], w, 'стовпець', f.id);
          for (const [n, c] of (f.f ?? []).entries()) check(c, `${w}, ${c.n.trim() || `стовпець ${n + 1}`}`, f.id);
        } else if (!f.k || f.k === 'g') check(f, w, f.id);
      }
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
 *                                інші вводи того самого поля — у <поле>_<ввід>
 *   try.<місце>.<поле>.<спроба>  порядок повторної спроби; її час і пояснення — у полях <поле>_<спроба> і <поле>_<спроба>_n
 *   rep.<замір>                  порядок заміру в журналі
 *   ref.<місце>.<секція>.<uuid>  порядок матеріалу чи обладнання, якого стосується секція
 *   tie.<місце>.<поле>           записи, до яких прив'язано поле (до версії 0.15 — один); порожньо — прив'язку з шаблону прибрано
 *   link.<uuid>                  прив'язаний запис ('draw' | 'lot' | 'tool' | 'item')
 *   pre.<поле>                   true — заповнене наперед ще не перевірено
 *   parts                        склад виробу, зафіксований під час заповнення
 * Місце: 0, c<uuid складника, матеріалу чи обладнання>, r<замір>, через двокрапку w<рядок>.
 */
export const key = (scope: string, s: Section, f: string): string => (s.id === OWN.id && STD_IDS.has(f) ? f : `v.${scope}.${s.id}.${f}`);

const ordered = (f: Fields, prefix: string): string[] =>
  Object.keys(f).filter((k) => k.startsWith(prefix) && f[k] != null).sort((a, b) => f[a] - f[b] || (a < b ? -1 : 1)).map((k) => k.slice(prefix.length));

export const rows = (f: Fields, scope: string, s: Section): string[] => [...(s.sty === 1 ? ['1', '2', '3'] : []), ...ordered(f, `row.${scope}.${s.id}.`)];
/** Спершу записи з шаблону, яких не прибрали, далі вибрані в протоколі. */
export const refs = (f: Fields, scope: string, s: Section): string[] => {
  const at = `ref.${scope}.${s.id}.`;
  return [...(s.pre ?? []).filter((id) => f[at + id] === undefined), ...ordered(f, at)];
};
export const tieKey = (scope: string, s: Section): string => `tie.${scope}.${s.tid}`;
export const tieIds = (t?: Tie): string[] => t?.ids ?? (t?.id ? [t.id] : []);
export const tiesOf = (f: Fields, scope: string, s: Section): string[] => (s.tie ? [f[tieKey(scope, s)] ?? tieIds(s.tie)].flat().filter(Boolean) : []);
/** Записи, до яких протокол або шаблон прив'язує поля й секції. */
export function bound(f: Fields): string[] {
  const out = Object.keys(f).filter((k) => k.startsWith('tie.') && f[k]).flatMap((k) => f[k] as string | string[]);
  if (f.body) for (const st of mixed(f.body as Body).steps) for (const s of st.s) {
    if (isPicked(s)) out.push(...(s.pre ?? []).filter((id) => f[`ref.0.${s.id}.${id}`] === undefined));
    for (const x of s.f) if (x.tie && f[`tie.0.${x.id}`] === undefined) out.push(...tieIds(x.tie));
  }
  return [...new Set(out)];
}
export const AGAIN: Again = { n: 'Що пішло не так і що змінено перед новою спробою', hint: '', req: false };
export const tryKey = (scope: string, f: Field, id: string): string => `try.${scope}.${f.id}.${id}`;
export interface Attempt { id: string; why?: Field; time: Field }
/** Повторні спроби після першої. Обов'язковою лишається тільки остання. */
export const attempts = (v: Fields, scope: string, f: Field): Attempt[] => {
  if (!f.again) return [];
  const ids = ordered(v, tryKey(scope, f, ''));
  return ids.map((id, i) => ({
    id,
    why: f.again!.off ? undefined : { ...field(f.again!.n, 1, { id: `${f.id}_${id}_n`, req: f.again!.req }), k: 'n' },
    time: { ...f, id: `${f.id}_${id}`, n: [f.n, `спроба ${i + 2}`].filter(Boolean).join(', '), req: f.req && i === ids.length - 1 },
  }));
};
export const firstTry = (v: Fields, scope: string, f: Field): Field => (attempts(v, scope, f).length ? { ...f, req: false } : f);
/** Поле з усіма спробами в порядку показу. */
export const withTries = (v: Fields, scope: string, f: Field): Field[] => (!f.again ? inputs(f)
  : [firstTry(v, scope, f), ...attempts(v, scope, f).flatMap((a) => [...(a.why ? [{ ...a.why, n: `${a.time.n}: ${a.why.n}` }] : []), a.time])]);
export const reps = (f: Fields): string[] => ordered(f, 'rep.');
export const rowScope = (scope: string, row: string): string => `${scope}:w${row}`;
export const partOf = (scope: string): string => /(?:^|:)c([0-9a-f-]{36})/.exec(scope)?.[1] ?? '';

export interface Place {
  /** Частини однієї секції мають той самий ключ. */
  gid: string;
  /** Ключ місця вибору, до якого належать поля вибраного запису. */
  host?: string;
  /** Назва секції та, якщо частина має власну, назва поля. */
  title: string;
  sub: string;
  /** Місце поля без назви, якщо частину утворено з нього. */
  no?: string;
  step: Step;
  index: number;
  section: Section;
  scope: string;
  /** Номер заміру в журналі, від 1. */
  rep?: number;
  /** id складника, матеріалу або обладнання. */
  part?: string;
  /** Записи, для яких поля спільні. */
  with?: string[];
  /** Місце вибору записів для секції; самі записи йдуть окремими місцями після нього. */
  pick?: string[];
  /** Заповнювати нічого: складника такого типу у виробі немає або це місце вибору. */
  gap?: boolean;
}

/** Секції протоколу в порядку заповнення з урахуванням складників і повторних замірів. */
export function places(b: Body, f: Fields, type: string, parts: { id: string; type: string }[]): Place[] {
  const out: Place[] = [];
  b = mixed(b);
  const put = (st: Step, index: number, s: Section, scope: string, rep?: number, more: Partial<Place> = {}) => {
    for (const { v, sub, no } of split(s)) out.push({ gid: `${scope}.${s.id}`, title: s.t, sub, no, step: st, index, section: v, scope, rep, ...more });
  };
  const add = (st: Step, index: number, base: string, rep?: number) => {
    for (const s of st.s) {
      if (!s.who || s.who === type) {
        put(st, index, s, base || '0', rep);
        continue;
      }
      if (isPicked(s)) {
        const own = refs(f, base || '0', s);
        const host = `pick.${base}.${s.id}`;
        out.push({ gid: host, title: s.t, sub: '', step: st, index, section: s, scope: base || '0', rep, gap: true, pick: own });
        const at = (id: string) => [base, `c${id}`].filter(Boolean).join(':');
        // До версії 0.15 кожен запис мав власні поля. Якщо їх уже почали заповнювати, протокол лишається таким.
        const keys = split(s).map(({ v }) => `.${v.id}.`);
        const begun = own.some((id) => Object.keys(f).some((k) => k.startsWith(`v.${at(id)}`) && keys.some((x) => k.includes(x)) && filled(f[k])));
        if (s.each || begun) for (const id of own) put(st, index, s, at(id), rep, { part: id, host });
        else if (own.length) put(st, index, s, base || '0', rep, { with: own, host });
        continue;
      }
      const own = parts.filter((p) => p.type === s.who);
      if (!own.length) put(st, index, s, '', rep, { gap: true });
      for (const p of own) put(st, index, s, [base, `c${p.id}`].filter(Boolean).join(':'), rep, { part: p.id });
    }
  };
  if (b.look === 2 && b.steps.length > 1) {
    add(b.steps[0], 0, '');
    reps(f).forEach((id, i) => b.steps.slice(1).forEach((st, n) => add(st, n + 1, `r${id}`, i + 1)));
  } else b.steps.forEach((st, i) => add(st, i, ''));
  return out;
}

export const filled = (v: unknown): boolean => v != null && v !== '' && !(Array.isArray(v) && !v.length);

/** Межі поля числами; null — межі немає. */
export function bounds(s: Section, f: Field, v: Fields = {}, scope = '0'): [number | null, number | null] {
  const ok = (x: unknown) => { const n = num(x); return n == null || Number.isNaN(n) ? null : n; };
  if (s.k !== 'g') return f.ty === 0 && !f.k ? [ok(f.lo), ok(f.hi)] : [null, null];
  const [t, d] = s.sty === 0 ? [f.lo, f.hi] : [v[key(scope, s, `${f.id}_t`)], v[key(scope, s, `${f.id}_d`)]];
  const at = ok(t);
  return at == null ? [null, null] : [at - (ok(d) ?? 0), at + (ok(d) ?? 0)].map((x) => Number(x.toPrecision(12))) as [number, number];
}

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
  for (const { step: st, index, section: s, scope, rep, gap, part, pick, title, sub, no } of all) {
    if (gap && !pick) continue;
    const at = [st.t, rep && `замір ${rep}`, title, sub || no].filter(Boolean).join(', ');
    if (pick) {
      if (!pick.length && s.f.some((f) => f.req)) out.push({ text: `${at}: виберіть ${{ item: 'виріб', draw: 'креслення', lot: 'матеріал', tool: 'обладнання' }[whoThing(s.who)!]}`, index });
      continue;
    }
    const need = (sc: string, f: Field, where: string) => {
      const x = v[key(sc, s, f.id)];
      if (f.req && !filled(x)) out.push({ text: `${where}${called(f) && `: ${called(f)}`}`, index, part });
      else if (isNumber(s, f) && Number.isNaN(num(x))) out.push({ text: `${where}: ${called(f) || 'значення'} має бути числом`, index, part });
      else if (!f.k && f.ty === 4 && filled(x) && !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(x))) out.push({ text: `${where}: ${called(f) && `${called(f)}, `}вкажіть і дату, і час`, index, part });
      else if (isSpan(f) && Number.isNaN(span(x))) out.push({ text: `${where}: ${called(f) || 'значення'} має бути часом, наприклад 5:00`, index, part });
      if (s.k === 'g' && s.sty === 1 && f.req && !filled(v[key(sc, s, `${f.id}_t`)])) out.push({ text: `${where}: ${f.n}, ціль`, index, part });
    };
    if (s.k === 't') {
      const rs = rows(v, scope, s);
      if (!rs.length && s.req) out.push({ text: `${at}: немає рядків`, index, part });
      rs.forEach((r, i) => s.f.forEach((f) => need(rowScope(scope, r), f, `${at}, рядок ${i + 1}`)));
    } else if (s.k === 'd') {
      if (s.req && !filled(v[key(scope, s, 'd')])) out.push({ text: at, index, part });
    } else if (s.k === 'p' || s.k === 'n') {
      if (s.req && !filled(v[key(scope, s, s.k === 'p' ? 'ph' : 'n')])) out.push({ text: at, index, part });
    } else s.f.flatMap((f) => withTries(v, scope, f)).forEach((f) => need(scope, f, at));
  }
  const open = new Set(Object.keys(v).filter((k) => k.startsWith('pre.') && v[k] === true).map((k) => k.slice(4)));
  mixed(b).steps.forEach((st, index) => {
    if (st.s.some((s) => s.f.some((f) => inputs(f).some((x) => open.has(x.id))))) out.push({ text: `${st.t}: перевірте заповнене наперед`, index });
  });
  return out;
}

/** Рішення протоколу: про виріб загалом або про складник. Діє останнє за порядком. */
export function decision(v: Fields, all: Place[], part = ''): string {
  const d = all.filter((p) => p.section.k === 'd' && !p.gap && (p.with ? p.with.includes(part) : (p.part ?? '') === part)).map((p) => v[key(p.scope, p.section, 'd')]).filter(filled);
  return d.at(-1) ?? '';
}
/** Власна відповідь не з переліку сама не робить виріб придатним. */
export const known = (all: Place[], text: string): boolean => all.some((p) => p.section.k === 'd' && list(p.section.o).includes(text));
export const toneOf = (text: string): '' | 'ok' | 'warn' | 'bad' => (!text ? '' : /брак|непридат|не придат/i.test(text) ? 'bad' : /доопрац|умовн/i.test(text) ? 'warn' : 'ok');

// ---- номери

export interface CodeRule {
  parts: { k: 'text' | 'mark' | 'year' | 'month' | 'day' | 'count'; v?: string }[];
  sep: string;
  digits: number;
  /** true — лічба одна на всі позначки й дати; інакше вона починається знову, щойно зміниться будь-яка частина номера. */
  through: boolean;
}
export type Coded = 'item' | 'proto' | 'study' | Thing;
export const CODE_PARTS = { text: 'Свій текст', mark: 'Позначка', year: 'Рік', month: 'Місяць', day: 'День', count: 'Лічильник' };
const rule = (...parts: CodeRule['parts']): CodeRule => ({ parts, sep: '-', digits: 4, through: false });
export const CODES: Record<Coded, CodeRule> = {
  item: rule({ k: 'mark' }, { k: 'count' }),
  proto: rule({ k: 'text', v: 'ПР' }, { k: 'year' }, { k: 'count' }),
  study: rule({ k: 'text', v: 'Д' }, { k: 'count' }),
  draw: rule({ k: 'text', v: 'КР' }, { k: 'count' }),
  lot: rule({ k: 'text', v: 'М' }, { k: 'count' }),
  tool: rule({ k: 'text', v: 'ОБ' }, { k: 'count' }),
};
const DATES = ['year', 'month', 'day'];
/** Нова частина стає перед лічильником, а частина дати — після більшої частини дати. */
export function addPart(r: CodeRule, k: CodeRule['parts'][number]['k']): void {
  const bigger = DATES.slice(0, Math.max(0, DATES.indexOf(k)));
  const after = r.parts.findLastIndex((p) => bigger.includes(p.k));
  const count = r.parts.findIndex((p) => p.k === 'count');
  r.parts.splice(after >= 0 ? after + 1 : count >= 0 ? count : r.parts.length, 0, { k });
}
/** Коли лічба починається знову, якщо вона не наскрізна. */
export const countsBy = (r: CodeRule): string => {
  const has = (k: string) => r.parts.some((p) => p.k === k);
  const date = has('day') ? 'дня' : has('month') ? 'місяця' : has('year') ? 'року' : '';
  if (has('mark')) return `Окремо для кожної позначки${date && ` і ${date}`}`;
  return date ? `Окремо для кожного ${date}` : 'Окремо за рештою номера';
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Наступний вільний номер. `used` — номери всіх записів, зокрема чернеток і вилучених. */
export function nextNumber(r: CodeRule, mark: string, used: string[], /** Місцевий час у полях UTC. */ now: Date): string {
  const fixed = (p: CodeRule['parts'][number]) =>
    p.k === 'text' ? p.v ?? '' : p.k === 'mark' ? mark : p.k === 'year' ? String(now.getUTCFullYear()) : p.k === 'month' ? String(now.getUTCMonth() + 1).padStart(2, '0') : p.k === 'day' ? String(now.getUTCDate()).padStart(2, '0') : '';
  const parts = r.parts.filter((p) => p.k === 'count' || fixed(p));
  const any = { mark: '.+?', year: '\\d{4}', month: '\\d{2}', day: '\\d{2}' } as Record<string, string>;
  const re = new RegExp(`^${parts.map((p) => (p.k === 'count' ? '(\\d+)' : r.through && any[p.k] ? any[p.k] : esc(fixed(p)))).join(esc(r.sep))}$`);
  const top = used.reduce((m, n) => Math.max(m, Number(re.exec(n)?.[1] ?? 0)), 0);
  return parts.map((p) => (p.k === 'count' ? String(top + 1).padStart(r.digits, '0') : fixed(p))).join(r.sep);
}
