import { InStudies, useSeries } from './studies.tsx';
import { Comments } from './comments.tsx';
import { Clock } from './clockface.tsx';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { all, canEdit, guest, codeRule, every, find, freeNumber, get, getLocal, live, setLocal, me, save, org, useStore, type Rec } from './store.ts';
import { card, deepParts, links, nextOf, progress, verdict, edition, protoName, protoParts, protoPlaces, protoState, subjectOf, subjectType, SUBJECT, type Subject, titleOf, typeName, when, workName, works } from './domain.ts';
import { runsOf } from './clock.ts';
import { pageAt, pagesOf, partOf, THINGS, WHO, isRef, refKind, grouped, mixed, filled, key, missing, prefill, reps, sid, type Body, type Field, type Fields, type Section, type Thing, inputs, split, called } from './model.ts';
import { markIcon, TAB_ICON } from './icons.ts';
import { Done, Measures, TabStrip } from './viz.tsx';
import { CopyLink, back, Bar, Btn, Chip, Chips, Empty, Head, go, Icon, ICONS, Link, LinkBox, Menu, Modal, pathOf, Picker, RecRow, Sec, signer, Text, useForm, type Form } from './ui.tsx';
import { Missing, NewWork, tplsFor, useActions, useNumber } from './records.tsx';
import { SectionFill, Steps } from './fill.tsx';
import { Basis, Records, Sheet, signs, stepsIn } from './sheet.tsx';
import { upgrade } from './upgrade.ts';
import { snapshot } from './used.tsx';
import { External } from './external.tsx';
import { Who } from './person.tsx';
import { Annexes, shownFiles } from './pages.tsx';

// ---- створення

/** Значення з попереднього протоколу. Поле могли перенести в іншу секцію, тоді його впізнають за id. */
const before = (p: Rec | undefined, s: Section, f: Field) => p?.f[key('0', s, f.id)] ?? p?.f[Object.keys(p.f).find((k) => k.startsWith('v.0.') && k.endsWith(`.${f.id}`)) ?? ''];

/** Поля протоколу, які одразу дає шаблон: кроки, прив'язки, початкові значення. */
export function fromTemplate(t: Rec, item: string): Fields {
  const body = t.f.body as Body;
  const out: Fields = { tpl: t.id, tplName: t.f.name, tplRev: t.f.rev ?? 1, body, kind: t.f.kind };
  for (const id of links(t.f)) out[`link.${id}`] = t.f[`link.${id}`];
  const prev = all('proto').filter((p) => p.f.tpl === t.id && !p.f.draft && p.f.state !== 'cancelled').sort((a, b) => (b.f.at ?? 0) - (a.f.at ?? 0))[0];
  const type = subjectType(find(item));
  mixed(body).steps.forEach((st, i) => {
    if (body.look === 2 && i > 0 && body.steps.length > 1) return; // повторні заміри завжди порожні
    for (const s of st.s) {
      if (s.who && s.who !== type) continue;
      for (const f of s.f.flatMap(inputs)) {
        if (f.k) continue;
        const w = prefill(s, f);
        const v = w === 1 ? (f.ty === 0 && f.v.trim() ? Number(f.v.replace(',', '.')) : f.v) : w === 2 ? before(prev, s, f) : null;
        if (!filled(v)) continue;
        out[key('0', s, f.id)] = v;
        out[`pre.${f.id}`] = true;
        if (isRef(f)) out[`link.${v}`] = refKind(f);
      }
    }
  });
  if (body.look === 2 && body.steps.length > 1) out[`rep.${sid()}`] = Date.now();
  return out;
}

/** Чернетка протоколу за шаблоном, створена з форми виробу. */
export async function newProto(id: string, item: string, tpl: string): Promise<void> {
  const t = get('tpl', tpl)!;
  await save('proto', id, { num: freeNumber('proto', get('work', t.f.kind)?.f.mark, id), item, draft: true, at: Date.now(), ...fromTemplate(t, item) });
}

/** Підписаний протокол не змінюють: правки йдуть у нову редакцію з тим самим номером. */
export function startRevision(p: Rec): void {
  const open = nextOf(p.id)[0];
  if (open) return go(pathOf(open, '/edit'));
  const id = crypto.randomUUID();
  viewed.set(id, -1);
  go(`/protos/${id}/edit?of=${p.id}`);
}
/** Поля нової редакції: відповіді лишаються, підписи й коментарі ні. */
function revisionOf(p: Rec): Fields {
  const keep = Object.fromEntries(Object.entries(p.f).filter(([k, v]) => (v != null || k.startsWith('ref.')) && !/^(sign\.|c\.|pre\.|was\.|state$|draft$|back$|parts$|seen$|archived$|cancel$)/.test(k)));
  return { ...keep, draft: true, at: Date.now(), ed: (p.f.ed ?? 1) + 1, prev: p.id };
}

const ANSWER = /^(v|ref|tie|try|pre|rep)\./;
const partsIn = (item: string): Set<string> => new Set(deepParts(get('item', item)?.f ?? {}).map((p) => p.id));
/** Відповіді про складники виробу, яких у новому виробі немає. */
const strayed = (was: Fields, item: string): string[] => {
  const [old, now] = [partsIn(was.item), partsIn(item)];
  return Object.keys(was).filter((k) => ANSWER.test(k) && was[k] != null).filter((k) => { const p = partOf(k.split('.')[1]); return !!p && old.has(p) && !now.has(p); });
};
const answers = (f: Fields): string[] => Object.keys(f).filter((k) => ANSWER.test(k) && f[k] != null);

/**
 * Нові початкові дані протоколу, який уже заповнюють. `t` — інший шаблон, якщо його змінено.
 * Відповіді, які більше нікуди показати, відкладаються в `was.…` і повертаються разом зі своїм шаблоном або виробом.
 */
export function changeData(was: Fields, next: Fields, t: Rec | null): Fields {
  const out: Fields = {};
  const hide = (to: string, keys: string[]) => {
    if (!keys.length) return;
    out[`was.${to}`] = Object.fromEntries(keys.map((k) => [k, was[k]]));
    for (const k of keys) out[k] = null;
  };
  const show = (from: string): boolean => {
    const kept = was[`was.${from}`] as Fields | null | undefined;
    if (!kept) return false;
    Object.assign(out, kept, { [`was.${from}`]: null });
    return true;
  };
  const item = next.item as string;
  if (t) {
    hide(was.tpl, answers(was));
    const fresh = fromTemplate(t, item);
    // Повернутий шаблон бере свої відповіді, а не початкові значення.
    const back = show(t.id);
    for (const [k, v] of Object.entries(fresh)) if (!back || !ANSWER.test(k)) out[k] = v;
  } else if (item !== was.item) {
    hide(was.item, strayed(was, item));
    show(item);
  }
  return { ...out, ...next };
}

/** Шаблон чернетки, якщо відтоді він має новішу редакцію. */
export function newerTpl(f: Fields): Rec | null {
  const t = f.draft && f.body ? get('tpl', f.tpl ?? '') : null;
  return t && !t.deleted && !t.f.draft && t.f.body && (t.f.rev ?? 1) > (f.tplRev ?? 1) ? t : null;
}

/** Пропозиція перейти на нову редакцію шаблону. Сама редакція не міняється: людина бачить, які відповіді сховаються. */
function NewRevision({ form, f, id, always }: { form: Form; f: Fields; id: string; always: boolean }) {
  const t = newerTpl(f);
  const [busy, setBusy] = useState(false);
  if (!t || (!always && getLocal(`keep.${id}`, 0) === t.f.rev)) return null;
  const { put, lost } = upgrade(f, fromTemplate(t, f.item));
  const runs = runsOf(id).length > 0;
  const go = async () => {
    setBusy(true);
    await form.finish({ draft: true, ...put });
    setBusy(false);
  };
  return (
    <div class="n-note"><p>Шаблон змінено: зараз редакція {t.f.rev}, а протокол заповнюють за редакцією {f.tplRev ?? 1}. {lost.length ? `Сховаються відповіді, для яких у новій редакції немає місця: ${lost.join(', ')}. Решта залишиться.` : 'Усі введені відповіді залишаться.'}</p>
      {runs && <p>Спершу зупиніть таймер або секундомір у протоколі.</p>}
      <div class="a-cs"><Btn second off={busy || runs} onClick={() => void go()}>Оновити до редакції {t.f.rev}</Btn>{!always && <Link onClick={() => void setLocal(`keep.${id}`, t.f.rev)}>Лишити редакцію {f.tplRev ?? 1}</Link>}</div></div>
  );
}

/** Відкладені відповіді: за яким шаблоном або про який виріб. */
const hidden = (f: Fields): Rec[] => Object.keys(f).filter((k) => k.startsWith('was.') && f[k]).map((k) => find(k.slice(4))).filter((x): x is Rec => !!x);

/** Крок 0 протоколу, який уже заповнюють. */
interface Again {
  was: Fields;
  /** Вибір, якого ще замало для зміни: наприклад, інший тип робіт без шаблону. */
  own: Fields;
  setOwn: (fn: (x: Fields) => Fields) => void;
  /** Назва наступного кроку. */
  next: string;
  onNext: () => void;
  onQuit: () => void;
  status: string;
}
const WHAT = ['kind', 'item', 'tpl'];

/** Початкові дані: сторінка нового протоколу або крок 0 розпочатого. */
function Setup({ form: base, id, again }: { form: Form; id: string; again?: Again }) {
  const { was, own = {}, setOwn } = again ?? {};
  const put = (x: Fields) => (setOwn ? setOwn((o) => ({ ...o, ...x })) : Object.entries(x).forEach(([k, v]) => base.set(k, v)));
  const set = (k: string, v: any) => {
    if (setOwn && WHAT.includes(k)) return put({ [k]: v });
    setOwn?.(({ [k]: _, ...x }) => x);
    base.set(k, v);
  };
  const form: Form = { ...base, f: { ...base.f, ...own }, set };
  const { f } = form;
  const [pick, setPick] = useState(!f.item);
  const [asked, setAsked] = useState<Subject>('item');
  const n = useNumber(form, 'proto', id);
  const item = subjectOf(f);
  const what = item ? item.e as Subject : asked;
  const say = SUBJECT[what];
  const fits = f.kind ? tplsFor(f.kind, subjectType(item) || (what === 'item' ? '' : WHO[what as Thing])) : [];
  // Шаблон, відповіді за яким сховано, можна повернути, навіть якщо він в архіві.
  const tpls = [...fits, ...hidden(f).filter((t) => t.e === 'tpl' && !t.deleted && !fits.includes(t) && t.f.kind === f.kind && (!t.f.type || t.f.type === subjectType(item)))];
  // Шаблон розпочатого протоколу могли змінити або прибрати: протокол і далі тримається своєї редакції.
  const same = !!was && !!item && f.kind === was.kind && subjectType(item) === subjectType(subjectOf(was));
  const chosen = tpls.find((t) => t.id === f.tpl) ?? (tpls.length === 1 && !same ? tpls[0] : null);
  const stays = !!was && !!item && (chosen ? chosen.id === was.tpl : same && f.tpl === was.tpl);
  const touched = Object.keys(own).length > 0;
  const busy = touched && runsOf(id).length > 0 && (!stays || f.item !== was!.item);
  const ready = touched && !busy && !!f.kind && !!item && (!!chosen || stays);
  const working = useRef(false);
  useEffect(() => {
    if (!ready || working.current) return;
    working.current = true;
    void form.finish({ draft: true, ...changeData(was!, { ...own, item: f.item, kind: f.kind, tpl: stays ? was!.tpl : chosen!.id }, stays ? null : chosen) }).then((ok) => {
      working.current = false;
      if (ok) setOwn!((x) => Object.fromEntries(Object.entries(x).filter(([k, v]) => own[k] !== v)));
    });
  }, [own, ready]);
  const ofKind = (k: string) => {
    if (!was) {
      put({ kind: k, tpl: '' });
      return n.follow(get('work', k)?.f.mark ?? '');
    }
    const home = k === was.kind;
    // Номер розпочатого протоколу міняється, лише якщо в ньому є позначка типу робіт.
    const marked = !home && !was.numOwn && !was.prev && codeRule('proto').parts.some((p) => p.k === 'mark');
    setOwn!(({ num: _, ...x }) => ({ ...x, kind: k, tpl: home ? was.tpl : '', ...(marked ? { num: freeNumber('proto', get('work', k)?.f.mark ?? '', id) } : {}) }));
  };
  const pickItem = (r: Rec) => {
    set('item', r.id);
    if (was && r.id === was.item && f.kind === was.kind) set('tpl', was.tpl);
    setPick(false);
  };
  const need = busy ? 'Спершу зупиніть таймер або секундомір у протоколі.' : !f.kind ? 'Виберіть тип робіт.' : !item ? say.pick : !chosen && !stays ? 'Виберіть шаблон.' : !f.num?.trim() ? 'Вкажіть номер.' : '';
  const kept = hidden(f);
  const start = () => form.finish({ draft: true, at: f.at ?? Date.now(), ...fromTemplate(chosen!, f.item) });
  return (
    <>
      {!again && <div class="a-hd"><div class="a-tt"><h1>Новий протокол</h1>{!form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>}
      <div class="a-two">
        <div class="a-g">
          <Sec title="Дані"><div class="a-box a-pad">
            <div class="n-f"><span>Тип робіт</span><Chips label="Тип робіт" value={f.kind ?? ''} opts={works().map((w) => ({ v: w.id, name: w.f.name, icon: markIcon(w.f.icon) }))} onPick={ofKind} /><NewWork onAdd={ofKind} /></div>
            <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
            <Text name="Назва" opt value={f.name ?? ''} onInput={(x) => set('name', x)} />
            <Text name="Опис" opt area value={f.note ?? ''} onInput={(x) => set('note', x)} />
          </div></Sec>
          <Sec title="Про що протокол" action={item && <Link onClick={() => setPick(!pick)}>{pick ? 'Готово' : 'Змінити'}</Link>}>
            <div class="a-box">
              {item && <RecRow r={item} />}
              {(pick || !item) && <div class="a-pad x-line">
                <Chips label="Про що протокол" value={what} opts={Object.entries(SUBJECT).map(([v, x]) => ({ v, name: x.one }))} onPick={(x) => { setAsked(x as Subject); setPick(true); if (item && item.e !== x) { set('item', ''); set('tpl', ''); } }} />
                <Picker key={what} label={say.many} from={live(what)} onPick={pickItem} empty={say.empty} />
                {!live(what).length && <Link onClick={() => go(say.page)}>{say.go}</Link>}</div>}
            </div>
          </Sec>
        </div>
        <div class="a-g">
          <Sec title="Шаблон">
            {!f.kind ? <p>Спершу виберіть тип робіт.</p> : tpls.length || same ? (
              <div class="a-box"><div class="a-pk x-flat" role="group" aria-label="Шаблони">{same && !tpls.some((t) => t.id === was!.tpl) && (
                <button type="button" class="a-row" aria-pressed={stays} onClick={() => set('tpl', was!.tpl)}><span class="a-rt"><strong>{was!.tplName}</strong><span>Редакція {was!.tplRev}, за якою протокол уже заповнюють</span></span></button>
              )}{tpls.map((t) => (
                <button type="button" class="a-row" key={t.id} aria-pressed={chosen?.id === t.id} onClick={() => set('tpl', t.id)}><span class="a-rt"><strong>{t.f.name}</strong><span>{(t.f.body as Body).steps.map((s) => s.t).join(', ')}</span><span>{t.id === was?.tpl && t.f.rev !== was!.tplRev ? `у протоколі ред. ${was!.tplRev ?? 1}, зараз ${card(t).l2}` : card(t).l2}{t.f.type ? `, ${typeName(t.f.type)}` : ''}</span></span></button>
              ))}</div></div>
            ) : <><p>{say.noTpl}</p><Link onClick={() => go('/setup/tpls')}>Перейти до шаблонів</Link></>}
            {kept.length > 0 && <p>Є сховані відповіді: {kept.map((r) => (r.e === 'tpl' ? `шаблон «${r.f.name}»` : titleOf(r))).join(', ')}. Виберіть цей запис знову, і вони повернуться.</p>}
          </Sec>
          <LinkBox items f={f} set={set} note={was ? undefined : "Прив'язане в шаблоні додасться саме."} />
          <External f={f} set={set} />
        </div>
      </div>
      {again ? (
        <div class="a-bar">
          <Btn off={touched || !f.num?.trim()} onClick={again.onNext}>Далі: {again.next}</Btn>
          {touched && !ready ? <Btn second onClick={() => setOwn!(() => ({}))}>Скасувати зміну</Btn> : <Btn second onClick={again.onQuit}>Закрити</Btn>}
          <p role="status" class={form.error ? 'n-e' : ''}>{form.error || need || again.status}</p>
        </div>
      ) : <Bar form={form} go="Почати заповнення" off={need} onSave={() => void start()} onQuit={() => back('/protos')} />}
    </>
  );
}

// ---- підписи

/** Наступний підпис за станом протоколу. */
export const SIGN: Record<string, string> = { filled: 'Позначити перевіреним', checked: 'Затвердити' };
export async function signNext(r: Rec): Promise<void> {
  if (r.f.state === 'filled') return save('proto', r.id, { state: 'checked', 'sign.checked': signer() });
  const old = get('proto', r.f.prev ?? '');
  await save('proto', r.id, { state: 'approved', 'sign.approved': signer() });
  if (old && old.f.state !== 'cancelled' && canEdit(old.id)) await save('proto', old.id, { state: 'replaced' });
}
/** Заповнений або перевірений протокол знову стає чернеткою. */
const REOPEN: Fields = { state: 'draft', draft: true, back: '', parts: null, seen: null, 'sign.filled': null, 'sign.checked': null, 'sign.approved': null };
export const reopen = (r: Rec, why: string): Promise<void> => save('proto', r.id, { ...REOPEN, back: why });

// ---- заповнення

export function ProtoForm({ id, query }: { id: string; query: URLSearchParams }) {
  const v = useStore();
  const r = get('proto', id);
  // Готовий протокол відкрито для правок: підписи знімає, а нову редакцію створює лише перша зміна.
  const was = r ? null : get('proto', query.get('of') ?? '');
  const signed = !!r && !r.f.draft && query.has('re') && ['filled', 'checked'].includes(r.f.state) && canEdit(id);
  useSeries(id, query);
  const form = useForm('proto', id, () => (was ? revisionOf(was) : { num: freeNumber('proto', '', id), item: query.get('item') ?? '', kind: '' }), v, signed ? REOPEN : undefined);
  if (r && !r.f.draft && !signed) return <ProtoPage id={id} query={query} />;
  if (was?.f.body) return <Fill key="fill" form={form} r={{ ...was, id, f: form.f }} was={was} />;
  if (signed) return <Fill key="fill" form={form} r={r} was={r} />;
  if (!r?.f.body) return <Setup key="setup" form={form} id={id} />;
  return <Fill key="fill" form={form} r={r} />;
}

/** Відкритий крок (-1 — початкові дані) переживає перезавантаження сторінки, але не закриття вкладки. */
const viewed = {
  get: (id: string) => Number(sessionStorage.getItem(`step.${id}`) ?? 0),
  set: (id: string, i: number) => sessionStorage.setItem(`step.${id}`, String(i)),
};

/** Редагування починається з кроку 0, продовження — з останнього відкритого. */
export const startAt = (id: string): void => viewed.set(id, -1);

function Fill({ form, r, was }: { form: Form; r: Rec; /** Готовий протокол, у якому ще нічого не змінено. */ was?: Rec }) {
  // Поля, щойно записані кроком «Почати заповнення», уже є в базі, але форма могла їх ще не прочитати.
  const f: Fields = { ...(form.f.body ? form.f : { ...form.f, ...r.f }), draft: true };
  const { set } = form;
  const body = f.body as Body;
  const one = body.look === 1;
  const log = body.look === 2 && body.steps.length > 1;
  const pages = pagesOf(body);
  const [opened, setAt] = useState(viewed.get(r.id));
  // У новій редакції шаблону кроків може бути менше.
  const at = Math.min(opened, pages.length - 1);
  const [show, setShow] = useState(false);
  const [own, setOwn] = useState<Fields>({});
  const pageOf = (i: number) => pageAt(body, i);
  const pick = (i: number) => {
    // Доки вибір на кроці 0 не завершено, решта кроків ще не відома.
    if (Object.keys(own).length) return;
    viewed.set(r.id, i);
    setAt(i);
    scrollTo(0, 0);
  };
  const places = protoPlaces(f);
  const left = [...missing(body, f, places), ...runsOf(r.id).map((x) => ({ text: `${x.name}: відлік ще триває, зупиніть його`, index: places.find((p) => x.k.startsWith(`v.${p.scope}`) && x.k.includes(`.${p.section.id}.`))?.index ?? 0, part: undefined }))];
  // Частка кроку: скільки обов'язкових відповідей уже є з тих, які потрібні.
  const need = missing(body, Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('v.'))), places);
  const share = pages.map((_, i) => { const [n, m] = [need, left].map((a) => a.filter((x) => pageOf(x.index) === i).length); return m ? Math.max(0, 1 - m / Math.max(n, m)) : 1; });
  const here = places.filter((p) => pageOf(p.index) === at);
  const item = subjectOf(f);
  const last = at === pages.length - 1;
  const steps = mixed(body).steps.filter((_, i) => pageOf(i) === at);
  const pre = steps.flatMap((s) => s.s.flatMap((x) => split(x).flatMap((y) => y.v.f).flatMap(inputs).map((y) => (y.n && !y.no ? y : { ...y, n: [x.t, called(y)].filter(Boolean).join(', ') })))).filter((x) => f[`pre.${x.id}`] === true);
  const finish = async () => {
    if (was && !form.dirty) return go(pathOf(was));
    if (left.length || !item || !f.num?.trim()) {
      setShow(true);
      setTimeout(() => document.querySelector('.x-miss')?.scrollIntoView({ block: 'center' }), 50);
      return;
    }
    const ok = await form.finish({ state: 'filled', back: '', parts: protoParts(f), seen: snapshot(f), 'sign.filled': signer(), 'sign.checked': null, 'sign.approved': null });
    if (ok) go(pathOf(r));
  };
  const act = useActions(was ? null : r, true);
  const quit = () => { const same = was && !form.dirty; void form.flush().then(() => go(same ? pathOf(was) : '/protos')); };
  const status = form.dirty ? 'Зберігаю…' : form.savedAt ? `Збережено ${when(form.savedAt)}` : was ? (was.id === r.id ? 'Змін ще немає, підписи на місці.' : 'Змін ще немає, нову редакцію не створено.') : progress(f, left.length);
  return (
    <>
      <div class="a-hd">
        <div class="a-tt"><div><h1>{protoName(r)}</h1><p>{[f.name, workName(f.kind), item && titleOf(item), edition(f)].filter(Boolean).join(', ')}</p></div>
          <div class="a-cs a-ac"><Chip s={protoState(r)} /><Btn second onClick={() => { const to = was && !form.dirty ? was : r; void form.flush().then(() => go(pathOf(to))); }}>Переглянути</Btn>{!was && <Menu label="Інші дії" items={act.menu.filter((m) => m.name !== 'Редагувати')} />}</div></div>
        {act.notice}
        {f.back && <div class="n-note"><p>Повернуто: {f.back}</p></div>}
        <NewRevision form={form} f={f} id={r.id} always={at < 0} />
        <Steps zero names={['Дані', ...(one || pages.length > 1 ? pages : [pages[0] || 'Заповнення'])]} at={at + 1} part={[+(!!item && !!f.num?.trim() && !Object.keys(own).length), ...share]} done={[!!item && !!f.num?.trim() && !Object.keys(own).length, ...pages.map((_, i) => !left.some((m) => pageOf(m.index) === i))]} onPick={(i) => pick(i - 1)} />
      </div>
      {/* На телефоні бічного меню немає, тому час закріплено вгорі. */}
      <div class="x-now"><span>{at < 0 ? '0. Дані' : pages.length > 1 ? `${at + 1}. ${pages[at]}` : protoName(r)}</span><Clock /></div>
      {at < 0 ? <Setup form={form} id={r.id} again={{ was: f, own, setOwn, next: pages[0] || 'Заповнення', onNext: () => pick(0), onQuit: quit, status }} /> : <>
      {!item && <Sec title="Про що протокол"><div class="a-box a-pad"><p>Без цього протокол не можна позначити заповненим.</p><Picker label="Записи" from={[...live('item'), ...THINGS.flatMap((e) => live(e))]} onPick={(x) => set('item', x.id)} /></div></Sec>}
      {pre.length > 0 && <div class="n-note"><p>Частину полів заповнено наперед: {pre.map((x) => x.n).join(', ')}.</p><div class="a-cs"><Btn second onClick={() => pre.forEach((x) => set(`pre.${x.id}`, false))}>Усе правильно</Btn></div></div>}
      <div class="a-g x-fill" key={f.tplRev}>
        {grouped(here).map((ps, i, all) => {
          const p = ps[0];
          return (
          <>
            {p.rep && all[i - 1]?.[0].rep !== p.rep && <div class="a-sh"><h2>Замір {p.rep}</h2><Link label={`Прибрати замір ${p.rep}`} onClick={() => set(`rep.${reps(f)[p.rep! - 1]}`, null)}>Прибрати</Link></div>}
            <SectionFill key={`${p.gid}.${p.rep}`} ps={ps} v={{ f, set, rec: r.id }} />
          </>
          );
        })}
        {log && at === 1 && <Btn second onClick={() => set(`rep.${sid()}`, Date.now())}>+ Новий замір</Btn>}
        {last && <><LinkBox items f={f} set={set} /><External f={f} set={set} /></>}
      </div>
      {show && at >= 0 && (left.length > 0 || !item || !f.num?.trim()) && (
        <div class="n-note" role="alert"><p>Щоб позначити протокол заповненим, додайте:</p>
          <ul class="x-miss">{!item && <li><Link onClick={() => pick(-1)}>Про що протокол</Link></li>}{!f.num?.trim() && <li><Link onClick={() => pick(-1)}>Номер</Link></li>}{left.slice(0, 20).map((m, i) => <li key={i}><Link onClick={() => pick(pageOf(m.index))}>{m.text}{m.part && ` (${find(m.part)?.f.num ?? 'виріб'})`}</Link></li>)}{left.length > 20 && <li>і ще {left.length - 20}</li>}</ul></div>
      )}
      <div class="a-bar">
        {last ? <Btn onClick={() => void finish()}>Позначити заповненим</Btn> : <Btn onClick={() => pick(at + 1)}>Далі: {pages[at + 1]}</Btn>}
        <Btn second onClick={() => pick(at - 1)}>Назад</Btn>
        <Btn second onClick={quit}>Закрити</Btn>
        <p role="status" class={form.error ? 'n-e' : ''}>{form.error || status}</p>
      </div>
      </>}
    </>
  );
}

// ---- перегляд

const PATH = [['draft', 'Заповнення'], ['filled', 'Перевірка'], ['checked', 'Затвердження'], ['approved', 'Затверджено']];
/** Браузер називає файл PDF за заголовком сторінки. */
const paperOf = (r: Rec, annex: ComponentChildren, anon: boolean, marks?: number) => <table class="d-w" role="presentation"><thead><tr><td /></tr></thead><tbody><tr><td><Sheet r={r} f={r.f} title={r.f.name || r.f.tplName || 'Протокол'} marks={marks} anon={anon}>{annex}</Sheet></td></tr></tbody><tfoot><tr><td /></tr></tfoot></table>;
const fileTitle = (r: Rec): string => `${protoName(r)} ${r.f.name ?? ''}`.replace(/[\\/:*?"<>|\s]+/g, ' ').trim();

export function ProtoPage({ id, query }: { id: string; query: URLSearchParams }) {
  useStore();
  const r = get('proto', id);
  const hit = query.get('part') ?? '';
  // -1 — огляд, далі кроки шаблону.
  const steps = r ? stepsIn(r.f, hit) : [];
  const [picked, setView] = useState(() => steps.find((s) => s.hit)?.at ?? -1);
  const view = steps.some((s) => s.at === picked) ? picked : -1;
  const [a4, setA4] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const a = useActions(r, true);
  const paper = r && a4 ? fileTitle(r) : '';
  useEffect(() => {
    if (!paper) return;
    const old = document.title;
    document.title = paper;
    return () => void (document.title = old);
  }, [paper]);
  if (!r) return <Missing />;
  const f = r.f;
  const annexes = shownFiles(f).length;
  const named = !!(org().company || org().logo);
  const anon = getLocal('a4anon', false);
  const state = f.draft ? 'draft' : f.state;
  const item = subjectOf(f);
  const places = protoPlaces(f);
  const sg = signs(f);
  const same = sg.every((s) => s.id) && new Set(sg.map((s) => s.id)).size === 1;
  const old = get('proto', f.prev ?? '');
  const newer = every('proto').find((x) => x.f.prev === id && !x.deleted);
  const live1 = !r.deleted && !f.archived;
  const may = canEdit(id);
  const verdicts = f.body ? [['', verdict(f)] as const, ...[...new Set(places.flatMap((p) => p.with ?? [p.part]).filter(Boolean))].map((p) => [p!, verdict(f, p)] as const)].filter(([, d]) => d) : [];
  const step = PATH.findIndex(([k]) => k === state);
  return (
    <>
      <Head title={protoName(r)} sub={[f.name, workName(f.kind), item && titleOf(item), edition(f)].filter(Boolean).join(', ')} below={
        <>
          {step >= 0 && <ol class="a-st">{PATH.map(([k, n], i) => <li key={k} data-on={i <= step ? 'yes' : undefined}>{n}</li>)}</ol>}
          {a.notice}
          {f.cancel && <div class="n-note"><p>Скасовано: {f.cancel}</p></div>}
          {f.back && f.draft && <div class="n-note"><p>Повернуто: {f.back}</p></div>}
          <TabStrip label="Перегляд протоколу"><button type="button" aria-current={view < 0} onClick={() => setView(-1)}><Icon d={TAB_ICON.sum} size={18} /><span>Огляд</span></button>{steps.map((s) => <button type="button" key={s.at} aria-current={view === s.at} onClick={() => setView(s.at)}><span>{s.at + 1}. {s.name}</span></button>)}</TabStrip>
        </>
      }>
        <Chip s={protoState(r)} />
        {live1 && may && state === 'draft' && <Btn onClick={() => go(pathOf(r, '/edit'))}>Продовжити заповнення</Btn>}
        {live1 && may && SIGN[state] && <Btn onClick={() => void signNext(r)}>{SIGN[state]}</Btn>}
        {a.edit && (state !== 'draft' || f.body) && <Btn second onClick={a.edit}>Редагувати</Btn>}
        {f.body && <button type="button" class="a-b a-b2 x-cols-b" aria-label="Друк" title="Друк або PDF" onClick={() => { setDrawn(false); setA4(true); }}><Icon d={ICONS.print} /></button>}
        {!r.deleted && <CopyLink r={r} />}
        <Menu label="Інші дії" items={a.menu} />
      </Head>
      {view >= 0 && <Records key={view} f={f} at={view} hit={hit} />}
      {a4 && (
        <>
          <Modal wide title="Документ A4" onClose={() => setA4(false)}><div class="x-pap">{paperOf(r, annexes > 0 && <Annexes f={f} />, anon, 80 + annexes * 240)}</div>{named && <label class="b-ck x-anon"><input type="checkbox" checked={!anon} onChange={(e) => void setLocal('a4anon', !e.currentTarget.checked)} /><span>Назва й логотип компанії</span></label>}<div class="a-cs" data-no><Btn off={annexes > 0 && !drawn} onClick={() => print()}>{annexes > 0 && !drawn ? 'Готую додатки…' : 'Друк або PDF'}</Btn><Btn second onClick={() => setA4(false)}>Закрити</Btn></div></Modal>
          {/* Друкується ця копія: вміст вікна браузери ділять на сторінки ненадійно. */}
          <div class="x-prn" aria-hidden="true">{paperOf(r, annexes > 0 && <Annexes f={f} width={1240} onReady={() => setDrawn(true)} />, anon)}</div>
        </>
      )}
      {view < 0 && (
        <div class="a-two">
          <div class="a-g">
            {f.note && <Sec title="Опис"><div class="a-box a-pad"><p class="x-pre">{f.note}</p></div></Sec>}
            {verdicts.length > 0 && <Sec title="Рішення"><div class="a-box">{verdicts.map(([p, d]) => <div class="a-kv" key={p}><span>{p ? titleOf(find(p) ?? ({ e: 'item', f: {} } as Rec)) : SUBJECT[(item?.e ?? 'item') as Subject].whole}</span><strong>{d}</strong></div>)}</div></Sec>}
            <Measures f={f} />
            {f.draft && f.body && <Sec title="Хід заповнення"><div class="a-box a-pad"><p>{progress(f, missing(f.body as Body, f, places).length)}</p></div></Sec>}
            <Sec title="Підписи"><div class="a-box">{sg.map((s) => <div class="z-sg" key={s.name}>{s.who ? <Done /> : <i />}<span>{s.name}</span><div>{s.who ? <><strong><Who id={s.id} name={s.who} /></strong><small>{s.at}</small></> : <small>Ще немає</small>}</div></div>)}</div>{same && <p>Усі три підписи поставила одна людина.</p>}{live1 && may && (state === 'filled' || state === 'checked') && <div class="a-sh"><p class="x-sgn">Підписує <Who id={me()?.id ?? ''} /></p>{!guest() && <Link onClick={() => go('/profile')}>Змінити</Link>}</div>}</Sec>
            {(old || newer) && <Sec title="Редакції"><div class="a-box">{[old, newer].filter((x): x is Rec => !!x).map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}</div></Sec>}
          </div>
          <div class="a-g">
            <Sec title={SUBJECT[(item?.e ?? 'item') as Subject].one}><div class="a-box">{item ? <RecRow r={item} onClick={() => go(pathOf(item))} /> : <Empty>Не вибрано</Empty>}{protoParts(f).map((p) => get('item', p.id)).filter((x): x is Rec => !!x).map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}</div></Sec>
            {!guest() && <InStudies p={r} />}
            <LinkBox items f={f} set={() => {}} fixed />
            <External f={f} />
            <Sec title="Шаблон"><div class="a-box"><button type="button" class="a-row" disabled={!get('tpl', f.tpl ?? '')} onClick={() => go(`/tpls/${f.tpl}`)}><span class="a-rt"><strong>{f.tplName ?? 'Не вибрано'}</strong>{f.tplRev && <span>Редакція {f.tplRev}. {newerTpl(f) ? `Уже є редакція ${newerTpl(f)!.f.rev}: оновити можна під час заповнення.` : f.draft ? 'Це остання редакція.' : 'Пізніші зміни шаблону протоколу не торкаються.'}</span>}</span></button></div></Sec>
          </div>
        </div>
      )}
      {view < 0 && <Basis f={f} />}
      {view < 0 && <Comments key={r.id} r={r} />}
    </>
  );
}
