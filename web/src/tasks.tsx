/** Завдання: що чекає на людину. Кожен запис названо один раз, поруч дія. Що змінилося, показують сповіщення. */
import { isSay, toComments } from './comments.tsx';
import { useEffect, useState } from 'preact/hooks';
import { all, canEdit, conflicts, every, events, find, get, getLocal, guest, hasOlder, cmpOn, org, setLocal, syncState, useStore, type Event, type Rec } from './store.ts';
import { day, duplicates, personName, plural, progress, protoPlaces, signName, subjectOf, titleOf } from './domain.ts';
import { missing, type Body, type Entity, type Fields } from './model.ts';
import { Btn, go, Icon, ICONS, Link, KIND_ICON, newPath, NewProto, pathOf, RecRow, Sec } from './ui.tsx';
import { clashes, unsent } from './guest.ts';
import { Done, Nothing, Stages } from './viz.tsx';
import { showState } from './records.tsx';

const LATE = { draft: 24, sync: 24 };
/** Через скільки годин нагадувати, 0 — ніколи. Кожна людина задає це в профілі; доти діє значення, збережене в базі раніше. */
export const lateRule = (): typeof LATE => ({ ...LATE, ...(org().late ?? {}), ...getLocal('late', {}) });
export interface Todo {
  key: string;
  e: Entity;
  title: string;
  sub: string;
  /** Другий рядок: що саме не так або хто й коли заповнив. */
  why?: string;
  act: string;
  bad?: boolean;
  go: () => void;
}
const KIND_NAME: Record<string, string> = { item: 'Виріб', proto: 'Протокол', study: 'Дослідження', draw: 'Креслення', lot: 'Матеріал', tool: 'Обладнання', tpl: 'Шаблон', cmp: 'Порівняння' };
const open = (r: Rec) => go(pathOf(r, r.f.draft ? '/edit' : ''));
export const about = (p: Rec): string => [p.f.name || p.f.tplName, subjectOf(p.f) && titleOf(subjectOf(p.f)!)].filter(Boolean).join(', ');

/** Журнал подій читається з бази окремо, решту видно з даних у пам'яті. */
export function useInbox() {
  const v = useStore();
  const [ev, setEv] = useState<Event[]>([]);
  useEffect(() => {
    let on = true;
    void events().then((e) => on && setEv(e));
    return () => {
      on = false;
    };
  }, [v]);
  const late = lateRule();
  const mine = all('proto').filter((x) => !x.f.archived && canEdit(x.id));
  const drafts = (['proto', 'study', 'item', 'draw', 'lot', 'tool', 'tpl', ...(cmpOn() ? ['cmp'] : [])] as Entity[]).flatMap((e) => all(e).filter((r) => r.f.draft && !r.f.archived).sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0)));
  /** Останній розпочатий протокол: його найімовірніше й відкриють. */
  const first = drafts.find((r) => r.e === 'proto' && !r.f.back);
  const todo: Todo[] = [];
  for (const r of conflicts()) todo.push({ key: `c${r.id}`, e: r.e, title: titleOf(r), sub: 'Різні значення з двох пристроїв', act: 'Узгодити', go: () => go(`/conflict/${r.id}`) });
  // Правки людини з доступом, які суперечать нашим.
  for (const id of new Set(guest() ? [] : clashes().map((c) => c.id))) {
    const r = find(id);
    if (r && !r.deleted) todo.push({ key: `g${id}`, e: r.e, title: titleOf(r), sub: `${personName(clashes().find((c) => c.id === id)!.by)}: інші значення`, act: 'Узгодити', go: () => go(`/conflict/${id}`) });
  }
  for (const r of duplicates()) todo.push({ key: `n${r.id}`, e: r.e, title: titleOf(r), sub: `${KIND_NAME[r.e]}: такий номер має ще один запис`, act: 'Змінити', go: () => go(pathOf(r, r.e === 'proto' && !r.f.draft ? '' : '/edit')) });
  const old = (p: Rec) => late.draft > 0 && Date.now() - (p.f.at ?? 0) > late.draft * 3_600_000;
  for (const p of mine) {
    if (p.f.draft && p.f.back) todo.push({ key: `b${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: `Повернуто: ${p.f.back}`, act: 'Виправити', go: () => open(p) });
    else if (p.f.draft && p !== first && old(p)) todo.push({ key: `d${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: `Не заповнено з ${day(p.f.at)}`, act: 'Заповнити', bad: true, go: () => open(p) });
  }
  const sign: Todo[] = mine.filter((p) => p.f.state === 'filled' || p.f.state === 'checked').map((p) => {
    const s = p.f.state === 'filled' ? p.f['sign.filled'] : p.f['sign.checked'];
    return { key: `s${p.id}`, e: p.e, title: titleOf(p), sub: about(p), why: s && `${p.f.state === 'filled' ? 'Заповнено' : 'Перевірено'}: ${signName(s)}, ${day(s.at)}`, act: p.f.state === 'filled' ? 'Перевірити' : 'Затвердити', go: () => open(p) };
  });
  const rest = drafts.filter((r) => r !== first && !(r.e === 'proto' && canEdit(r.id) && (r.f.back || old(r))));
  const read = getLocal<Record<string, boolean>>('read', {});
  const from = getLocal<Record<string, number>>('newsFrom', {});
  const isNew = (e: Event) => !e.own && +e.key.slice(e.key.lastIndexOf(':') + 1) > (from[e.key.slice(0, e.key.lastIndexOf(':'))] ?? 0);
  // Коментар стає подією один раз: правки тексту й заміна ID у ньому нових подій не дають. Журнал іде від найновіших.
  const said = new Map(ev.filter((e) => isSay(e.field)).map((e) => [`${e.id} ${e.field}`, e.key]));
  const news = guest() ? [] : ev.filter((e) => KIND_NAME[e.e] && (!isSay(e.field) || said.get(`${e.id} ${e.field}`) === e.key)).map((e) => ({ e, text: tell(e), quote: isSay(e.field) ? (get(e.e, e.id)?.f[e.field]?.t as string) : '', fresh: read[e.key] === undefined ? isNew(e) : !read[e.key] })).filter((x) => x.text);
  const s = syncState();
  const lateSync = !guest() && late.sync > 0 && !!s.oldest && Date.now() - s.oldest > late.sync * 3_600_000;
  const n = { sync: guest() ? new Set(unsent().map((c) => c.id)).size : s.unsaved, todo: todo.length + sign.length };
  const older = hasOlder() ? () => void events(true).then(setEv) : null;
  const over = mine.filter((p) => p.f.draft && !p.f.back && old(p)).sort((a, b) => (a.f.at ?? 0) - (b.f.at ?? 0));
  return { first, late: !!first && old(first), todo, sign, drafts: rest, news, older, n, over, lateSync, oldest: s.oldest ?? 0 };
}
export type Inbox = ReturnType<typeof useInbox>;

function tell(e: Event): string {
  const r = get(e.e, e.id);
  if (!r) return '';
  const n = `${KIND_NAME[e.e]} ${titleOf(r)}`;
  if (isSay(e.field)) return r.f[e.field]?.t ? `${n}: новий коментар` : '';
  if (e.field === '_deleted') return `${n}: ${e.value ? 'видалено' : 'відновлено'}`;
  if (e.field === 'archived') return `${n}: ${e.value ? 'в архіві' : 'повернуто з архіву'}`;
  if (e.field === 'draft') return e.value || e.e === 'proto' ? '' : `${n}: додано`;
  return { filled: `${n}: заповнено`, checked: `${n}: перевірено`, approved: `${n}: затверджено`, cancelled: `${n}: скасовано`, draft: `${n}: повернуто до заповнення` }[e.value as string] ?? '';
}
export const mark = (keys: string[], to: boolean) => setLocal('read', { ...getLocal('read', {}), ...Object.fromEntries(keys.map((k) => [k, to])) });
export const visit = ({ e }: Inbox['news'][number]) => {
  const r = get(e.e, e.id);
  if (!r) return;
  go(pathOf(r));
  if (isSay(e.field)) toComments();
};

/** Затверджене зникає зі списку не відразу: спершу галочка, потім рядок згортається. */
const Gone = ({ t }: { t: Todo }) => <div class="z-fo" aria-hidden="true"><div><div class="a-row"><Icon d={ICONS.protos} /><span class="a-rt"><strong>{t.title}</strong>{t.sub && <span>{t.sub}</span>}</span><b><Done />Затверджено</b></div></div></div>;
const Todos = ({ title, list, gone = [] }: { title: string; list: Todo[]; gone?: Todo[] }) => (
  <Sec title={title}><div class="a-box">{gone.map((t) => <Gone key={t.key} t={t} />)}{list.map((t) => (
    <button type="button" class="a-row" key={t.key} data-k={t.e} onClick={t.go}><Icon d={KIND_ICON[t.e] ?? ICONS.protos} /><span class="a-rt"><strong>{t.title}</strong>{t.sub && <span>{t.sub}</span>}{t.why && <span data-bad={t.bad ? 'bad' : undefined}>{t.why}</span>}</span><span class="a-lk x-lk">{t.act}</span></button>
  ))}</div></Sec>
);

/** `unread` — скільки сповіщень не прочитано: на телефоні дзвіночок стоїть тут, бо хедера немає. */
export function Tasks({ box, wide, unread, onSeek }: { box: Inbox; wide: boolean; unread: number; onSeek: () => void }) {
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>Завдання</h1><div class="a-cs">{!wide && <button type="button" class="a-b a-b2 x-cols-b" aria-label="Знайти запис" title="Знайти запис" onClick={onSeek}><Icon d={ICONS.find} size={24} /></button>}{!wide && <button type="button" class="a-b a-b2 x-cols-b x-be" aria-label={unread ? `Сповіщення, непрочитаних: ${unread}` : 'Сповіщення'} title="Сповіщення" onClick={() => go('/notices')}><Icon d={ICONS.bell} size={24} />{unread > 0 && <b class="a-n">{unread > 99 ? '99+' : unread}</b>}</button>}{!guest() && <NewProto second={!!box.first} go={() => go(newPath('proto'))} />}</div></div></div>
      <ToDo box={box} wide={wide} />
    </>
  );
}

/** Поступ за кроками протоколу. */
function Way({ f }: { f: Fields }) {
  const b = f.body as Body;
  if (b.look || b.steps.length < 2) return null;
  const at = protoPlaces(f);
  const [need, left] = [Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('v.'))), f].map((v) => missing(b, v, at));
  return <div class="z-bars" aria-hidden="true">{b.steps.map((s, i) => { const [n, m] = [need, left].map((a) => a.filter((x) => x.index === i).length); return <div key={i}><span class="z-b" style={{ margin: 0 }}><i data-full={m ? undefined : 'yes'} style={{ width: m ? `${Math.round(Math.max(0, 1 - m / Math.max(n, m)) * 100)}%` : '100%' }} /></span><span>{s.t}</span></div>; })}</div>;
}

let waited: Todo[] = [];
function ToDo({ box, wide }: { box: Inbox; wide: boolean }) {
  const { first, todo, sign, drafts } = box;
  const left = first?.f.body ? missing(first.f.body as Body, first.f, protoPlaces(first.f)).length : 0;
  const none = !first && !todo.length && !sign.length && !drafts.length;
  // Людина з доступом сама записів не створює: без виданих їй записів починати ні з чого.
  const has = every('item').length > 0 || (!!guest() && (['proto', 'lot', 'tool', 'draw'] as Entity[]).some((e) => every(e).length > 0));
  // Що людина затвердила, відколи востаннє бачила цей список.
  const [gone] = useState(() => waited.filter((t) => get('proto', t.key.slice(1))?.f.state === 'approved'));
  useEffect(() => void (waited = sign), [sign]);
  const main = first || todo.length > 0 || none;
  const more = drafts.length > 0 || sign.length > 0 || gone.length > 0;
  return (
    <>
      {!wide && box.n.sync > 0 && <div class="x-strip" data-bad={box.lateSync ? 'bad' : undefined}><Icon d={ICONS.base} /><span>{plural(box.n.sync, 'запис', 'записи', 'записів')} не збережено у файл</span><Link onClick={() => go('/file')}>Зберегти</Link></div>}
      <Stages onPick={(k) => { showState(k); go('/protos'); }} />
      <div class={main && more ? 'a-td x-two' : 'a-td a-one'}>
        {main && <div class="a-col">
          {first && (
            <Sec title="Продовжити"><div class="a-box a-pad a-hero">
              <div class="a-rt"><strong>{titleOf(first)}</strong><span>{about(first)}</span>{box.late && <span data-bad="bad">Не заповнено з {day(first.f.at)}</span>}</div>
              {first.f.body && <Way f={first.f} />}
              <p>{progress(first.f, left)}</p>
              <Btn onClick={() => open(first)}>Продовжити заповнення</Btn>
            </div></Sec>
          )}
          {todo.length > 0 && <Todos title="Потребує уваги" list={todo} />}
          {none && <Sec title={has ? 'Усе зроблено' : guest() ? 'Записів ще немає' : 'З чого почати'}><div class="a-box"><Nothing art={has ? 'done' : 'box'} title={has ? 'Усе зроблено' : guest() ? 'Записів ще немає' : 'Створіть перший виріб'} text={has ? 'Незавершених протоколів і записів немає.' : guest() ? 'Вам ще не надали жодного запису. Коли нададуть, додайте новий файл у розділі «База».' : 'Почніть із виробу: створіть його, а потім додайте протокол за шаблоном.'}>{!has && !guest() && <Btn second onClick={() => go(newPath('item'))}>+ Новий виріб</Btn>}</Nothing></div></Sec>}
        </div>}
        {more && <div class="a-col">
          {(sign.length > 0 || gone.length > 0) && <Todos title="Перевірити й затвердити" list={sign} gone={gone} />}
          {drafts.length > 0 && <Sec title={first ? 'Інші чернетки' : 'Чернетки'}><div class="a-box">{drafts.map((r) => <RecRow key={r.id} r={r} onClick={() => open(r)} />)}</div></Sec>}
        </div>}
      </div>
    </>
  );
}
