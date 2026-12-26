import { Clock } from './clockface.tsx';
import { useState } from 'preact/hooks';
import { all, every, find, freeNumber, get, live, me, save, useStore, type Rec } from './store.ts';
import { card, links, progress, verdict, protoName, protoParts, protoPlaces, protoState, subjectOf, subjectType, SUBJECT, type Subject, titleOf, typeName, when, workName, works } from './domain.ts';
import { runsOf } from './clock.ts';
import { THINGS, WHO, isRef, refKind, grouped, mixed, filled, key, missing, prefill, reps, sid, type Body, type Field, type Fields, type Section, type Thing, inputs, split, called } from './model.ts';
import { back, Bar, Btn, Chip, Chips, Empty, Head, go, Link, LinkBox, Menu, pathOf, Picker, RecRow, Sec, signer, Text, useForm, Ask, type Form } from './ui.tsx';
import { Missing, NewWork, tplsFor, useActions, useNumber } from './records.tsx';
import { SectionFill, Steps } from './fill.tsx';
import { Records, Sheet, signs } from './sheet.tsx';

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
export async function startRevision(p: Rec): Promise<void> {
  const open = all('proto').find((x) => x.f.prev === p.id && x.f.draft);
  if (open) return go(pathOf(open, '/edit'));
  const id = crypto.randomUUID();
  const keep = Object.fromEntries(Object.entries(p.f).filter(([k, v]) => (v != null || k.startsWith('ref.')) && !/^(sign\.|pre\.|state$|draft$|back$|parts$|archived$|cancel$)/.test(k)));
  await save('proto', id, { ...keep, draft: true, at: Date.now(), ed: (p.f.ed ?? 1) + 1, prev: p.id });
  go(`/protos/${id}/edit`);
}

function Setup({ form, id }: { form: Form; id: string }) {
  const { f, set } = form;
  const [pick, setPick] = useState(!f.item);
  const [asked, setAsked] = useState<Subject>('item');
  const n = useNumber(form, 'proto', id);
  const item = subjectOf(f);
  const what = item ? item.e as Subject : asked;
  const say = SUBJECT[what];
  const tpls = f.kind ? tplsFor(f.kind, subjectType(item) || (what === 'item' ? '' : WHO[what as Thing])) : [];
  const chosen = tpls.find((t) => t.id === f.tpl) ?? (tpls.length === 1 ? tpls[0] : null);
  const start = () => form.finish({ draft: true, at: f.at ?? Date.now(), ...fromTemplate(chosen!, f.item) });
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>Новий протокол</h1>{!form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two">
        <div class="a-g">
          <Sec title="Дані"><div class="a-box a-pad">
            <div class="n-f"><span>Тип робіт</span><Chips label="Тип робіт" value={f.kind ?? ''} opts={works().map((w) => ({ v: w.id, name: w.f.name }))} onPick={(k) => { set('kind', k); set('tpl', ''); n.follow(get('work', k)?.f.mark ?? ''); }} /><NewWork onAdd={(k) => { set('kind', k); set('tpl', ''); n.follow(get('work', k)?.f.mark ?? ''); }} /></div>
            <Text name="Номер" value={n.value} onInput={n.set} note={n.note} bad={n.bad} />
          </div></Sec>
          <Sec title="Про що протокол" action={item && <Link onClick={() => setPick(!pick)}>{pick ? 'Готово' : 'Змінити'}</Link>}>
            <div class="a-box">
              {item && <RecRow r={item} />}
              {(pick || !item) && <div class="a-pad x-line">
                <Chips label="Про що протокол" value={what} opts={Object.entries(SUBJECT).map(([v, x]) => ({ v, name: x.one }))} onPick={(x) => { setAsked(x as Subject); setPick(true); if (item && item.e !== x) { set('item', ''); set('tpl', ''); } }} />
                <Picker key={what} label={say.many} from={live(what)} onPick={(r) => { set('item', r.id); setPick(false); }} empty={say.empty} />
                {!live(what).length && <Link onClick={() => go(say.page)}>{say.go}</Link>}</div>}
            </div>
          </Sec>
        </div>
        <div class="a-g">
          <Sec title="Шаблон">
            {!f.kind ? <p>Спершу виберіть тип робіт.</p> : tpls.length ? (
              <div class="a-box"><div class="a-pk x-flat" role="group" aria-label="Шаблони">{tpls.map((t) => (
                <button type="button" class="a-row" key={t.id} aria-pressed={chosen?.id === t.id} onClick={() => set('tpl', t.id)}><span class="a-rt"><strong>{t.f.name}</strong><span>{(t.f.body as Body).steps.map((s) => s.t).join(', ')}</span><span>{card(t).l2}{t.f.type ? `, ${typeName(t.f.type)}` : ''}</span></span></button>
              ))}</div></div>
            ) : <><p>{say.noTpl}</p><Link onClick={() => go('/settings/tpls')}>Перейти до шаблонів</Link></>}
          </Sec>
          <LinkBox items f={f} set={set} note="Прив'язане в шаблоні додасться саме." />
        </div>
      </div>
      <Bar form={form} go="Почати заповнення" off={!f.kind ? 'Виберіть тип робіт.' : !item ? say.pick : !chosen ? 'Виберіть шаблон.' : !f.num?.trim() ? 'Вкажіть номер.' : ''} onSave={() => void start()} onQuit={() => back('/protos')} />
    </>
  );
}

// ---- заповнення

export function ProtoForm({ id, query }: { id: string; query: URLSearchParams }) {
  const v = useStore();
  const r = get('proto', id);
  const form = useForm('proto', id, () => ({ num: freeNumber('proto', '', id), item: query.get('item') ?? '', kind: '' }), v);
  if (r && !r.f.draft) return <ProtoPage id={id} query={query} />;
  if (!r?.f.body) return <Setup key="setup" form={form} id={id} />;
  return <Fill key="fill" form={form} r={r} />;
}

/** Відкритий крок переживає перезавантаження сторінки, але не закриття вкладки. */
const viewed = {
  get: (id: string) => Number(sessionStorage.getItem(`step.${id}`) ?? 0),
  set: (id: string, i: number) => sessionStorage.setItem(`step.${id}`, String(i)),
};

function Fill({ form, r }: { form: Form; r: Rec }) {
  // Поля, щойно записані кроком «Почати заповнення», уже є в базі, але форма могла їх ще не прочитати.
  const f = form.f.body ? form.f : { ...form.f, ...r.f };
  const { set } = form;
  const body = f.body as Body;
  const one = body.look === 1;
  const log = body.look === 2 && body.steps.length > 1;
  const pages = one ? ['Усі дані'] : log ? [body.steps[0].t, 'Заміри'] : body.steps.map((s) => s.t);
  const [at, setAt] = useState(Math.min(viewed.get(r.id), pages.length - 1));
  const [show, setShow] = useState(false);
  const pageOf = (i: number) => (one ? 0 : log ? Math.min(i, 1) : i);
  const pick = (i: number) => {
    viewed.set(r.id, i);
    setAt(i);
    scrollTo(0, 0);
  };
  const places = protoPlaces(f);
  const left = [...missing(body, f, places), ...runsOf(r.id).map((x) => ({ text: `${x.name}: відлік ще триває, зупиніть його`, index: places.find((p) => x.k.startsWith(`v.${p.scope}`) && x.k.includes(`.${p.section.id}.`))?.index ?? 0, part: undefined }))];
  const here = places.filter((p) => pageOf(p.index) === at);
  const item = subjectOf(f);
  const last = at === pages.length - 1;
  const steps = mixed(body).steps.filter((_, i) => pageOf(i) === at);
  const pre = steps.flatMap((s) => s.s.flatMap((x) => split(x).flatMap((y) => y.v.f).flatMap(inputs).map((y) => (y.n && !y.no ? y : { ...y, n: [x.t, called(y)].filter(Boolean).join(', ') })))).filter((x) => f[`pre.${x.id}`] === true);
  const finish = async () => {
    if (left.length || !item) {
      setShow(true);
      setTimeout(() => document.querySelector('.x-miss')?.scrollIntoView({ block: 'center' }), 50);
      return;
    }
    const ok = await form.finish({ state: 'filled', back: '', parts: protoParts(f), 'sign.filled': signer(), 'sign.checked': null, 'sign.approved': null });
    if (ok) go(pathOf(r));
  };
  const act = useActions(r, true);
  return (
    <>
      <div class="a-hd">
        <div class="a-tt"><div><h1>{protoName(r)}</h1><p>{[workName(f.kind), item && titleOf(item)].filter(Boolean).join(', ')}</p></div>
          <div class="a-cs a-ac"><Chip s={protoState(r)} /><Btn second onClick={() => void form.flush().then(() => go(pathOf(r)))}>Переглянути</Btn><Menu label="Інші дії" items={act.menu.filter((m) => m.del)} /></div></div>
        {act.notice}
        {f.back && <div class="n-note"><p>Повернуто: {f.back}</p></div>}
        {pages.length > 1 && <Steps names={pages} at={at} done={pages.map((_, i) => !left.some((m) => pageOf(m.index) === i))} onPick={pick} />}
      </div>
      {/* На телефоні бічного меню немає, тому час закріплено вгорі. */}
      <div class="x-now"><span>{pages.length > 1 ? `${at + 1}. ${pages[at]}` : protoName(r)}</span><Clock /></div>
      {!item && <Sec title="Про що протокол"><div class="a-box a-pad"><p>Без цього протокол не можна позначити заповненим.</p><Picker label="Записи" from={[...live('item'), ...THINGS.flatMap((e) => live(e))]} onPick={(x) => set('item', x.id)} /></div></Sec>}
      {pre.length > 0 && <div class="n-note"><p>Частину полів заповнено наперед: {pre.map((x) => x.n).join(', ')}.</p><div class="a-cs"><Btn second onClick={() => pre.forEach((x) => set(`pre.${x.id}`, false))}>Усе правильно</Btn></div></div>}
      <div class="a-g x-fill">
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
        {last && <LinkBox items f={f} set={set} />}
      </div>
      {show && (left.length > 0 || !item) && (
        <div class="n-note" role="alert"><p>Щоб позначити протокол заповненим, додайте:</p>
          <ul class="x-miss">{!item && <li>Про що протокол</li>}{left.slice(0, 20).map((m, i) => <li key={i}><Link onClick={() => pick(pageOf(m.index))}>{m.text}{m.part && ` (${find(m.part)?.f.num ?? 'виріб'})`}</Link></li>)}{left.length > 20 && <li>і ще {left.length - 20}</li>}</ul></div>
      )}
      <div class="a-bar">
        {last ? <Btn onClick={() => void finish()}>Позначити заповненим</Btn> : <Btn onClick={() => pick(at + 1)}>Далі: {pages[at + 1]}</Btn>}
        {at > 0 && <Btn second onClick={() => pick(at - 1)}>Назад</Btn>}
        <Btn second onClick={() => void form.flush().then(() => go('/protos'))}>Закрити</Btn>
        <p role="status" class={form.error ? 'n-e' : ''}>{form.error || (form.dirty ? 'Зберігаю…' : form.savedAt ? `Збережено ${when(form.savedAt)}` : progress(f, left.length))}</p>
      </div>
    </>
  );
}

// ---- перегляд

const PATH = [['draft', 'Заповнення'], ['filled', 'Перевірка'], ['checked', 'Затвердження'], ['approved', 'Затверджено']];
const VIEWS = ['Огляд', 'Усі записи', 'Документ A4'];

export function ProtoPage({ id, query }: { id: string; query: URLSearchParams }) {
  useStore();
  const r = get('proto', id);
  const hit = query.get('part') ?? '';
  const [view, setView] = useState(hit ? 1 : 0);
  const [ret, setRet] = useState(false);
  const a = useActions(r, true);
  if (!r) return <Missing />;
  const f = r.f;
  const state = f.draft ? 'draft' : f.state;
  const item = subjectOf(f);
  const places = protoPlaces(f);
  const sg = signs(f);
  const same = sg.every((s) => s.id) && new Set(sg.map((s) => s.id)).size === 1;
  const old = get('proto', f.prev ?? '');
  const newer = every('proto').find((x) => x.f.prev === id && !x.deleted);
  const live1 = !r.deleted && !f.archived;
  const next = async () => {
    if (state === 'filled') return save('proto', id, { state: 'checked', 'sign.checked': signer() });
    await save('proto', id, { state: 'approved', 'sign.approved': signer() });
    if (old && old.f.state !== 'cancelled') await save('proto', old.id, { state: 'replaced' });
  };
  const verdicts = f.body ? [['', verdict(f)] as const, ...[...new Set(places.flatMap((p) => p.with ?? [p.part]).filter(Boolean))].map((p) => [p!, verdict(f, p)] as const)].filter(([, d]) => d) : [];
  const step = PATH.findIndex(([k]) => k === state);
  return (
    <>
      <Head title={protoName(r)} sub={[workName(f.kind), item && titleOf(item)].filter(Boolean).join(', ')} below={
        <>
          {step >= 0 && <ol class="a-st">{PATH.map(([k, n], i) => <li key={k} data-on={i <= step ? 'yes' : undefined}>{n}</li>)}</ol>}
          {a.notice}
          {f.cancel && <div class="n-note"><p>Скасовано: {f.cancel}</p></div>}
          {f.back && f.draft && <div class="n-note"><p>Повернуто: {f.back}</p></div>}
          {ret && <Ask text="Протокол повернеться до заповнення, підписи буде знято." why="Що виправити" yes="Повернути" no="Не змінювати" onNo={() => setRet(false)} onYes={(why) => { setRet(false); void save('proto', id, { state: 'draft', draft: true, back: why, parts: null, 'sign.filled': null, 'sign.checked': null, 'sign.approved': null }); }} />}
          <nav class="a-tb" aria-label="Перегляд протоколу">{VIEWS.map((n, i) => <button type="button" key={n} aria-current={view === i} onClick={() => setView(i)}><span>{n}</span></button>)}</nav>
        </>
      }>
        <Chip s={protoState(r)} />
        {live1 && state === 'draft' && <Btn onClick={() => go(pathOf(r, '/edit'))}>Продовжити заповнення</Btn>}
        {live1 && (state === 'filled' || state === 'checked') && !ret && <><Btn onClick={() => void next()}>{state === 'filled' ? 'Позначити перевіреним' : 'Затвердити'}</Btn><Btn second onClick={() => setRet(true)}>Повернути</Btn></>}
        {live1 && state === 'approved' && a.edit && <Btn second onClick={a.edit}>Нова редакція</Btn>}
        {view === 2 && <Btn second onClick={() => print()}>Друк або PDF</Btn>}
        <Menu label="Інші дії" items={a.menu} />
      </Head>
      {view === 1 && (f.body ? <Records f={f} hit={hit} /> : <p>Шаблон ще не вибрано.</p>)}
      {view === 2 && <div class="d-w"><Sheet r={r} f={f} title={f.tplName || 'Протокол'} /></div>}
      {view === 0 && (
        <div class="a-two">
          <div class="a-g">
            {verdicts.length > 0 && <Sec title="Рішення"><div class="a-box">{verdicts.map(([p, d]) => <div class="a-kv" key={p}><span>{p ? titleOf(find(p) ?? ({ e: 'item', f: {} } as Rec)) : SUBJECT[(item?.e ?? 'item') as Subject].whole}</span><strong>{d}</strong></div>)}</div></Sec>}
            {f.draft && f.body && <Sec title="Хід заповнення"><div class="a-box a-pad"><p>{progress(f, missing(f.body as Body, f, places).length)}</p></div></Sec>}
            <Sec title="Підписи"><div class="a-box">{sg.map((s) => <div class="a-kv" key={s.name}><span>{s.name}</span><strong>{s.who ? `${s.who}, ${s.at}` : 'Ще немає'}</strong></div>)}</div>{same && <p>Усі три підписи поставила одна людина.</p>}{live1 && (state === 'filled' || state === 'checked') && <div class="a-sh"><p>Підписує {me()?.f.name}</p><Link onClick={() => go('/settings')}>Змінити</Link></div>}</Sec>
            {(old || newer) && <Sec title="Редакції"><div class="a-box">{[old, newer].filter((x): x is Rec => !!x).map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}</div></Sec>}
          </div>
          <div class="a-g">
            <Sec title={SUBJECT[(item?.e ?? 'item') as Subject].one}><div class="a-box">{item ? <RecRow r={item} onClick={() => go(pathOf(item))} /> : <Empty>Не вибрано</Empty>}{protoParts(f).map((p) => get('item', p.id)).filter((x): x is Rec => !!x).map((x) => <RecRow key={x.id} r={x} onClick={() => go(pathOf(x))} />)}</div></Sec>
            <LinkBox items f={f} set={() => {}} fixed />
            <Sec title="Шаблон"><div class="a-box"><button type="button" class="a-row" disabled={!get('tpl', f.tpl ?? '')} onClick={() => go(`/tpls/${f.tpl}`)}><span class="a-rt"><strong>{f.tplName ?? 'Не вибрано'}</strong>{f.tplRev && <span>Редакція {f.tplRev}. Пізніші зміни шаблону протоколу не торкаються.</span>}</span></button></div></Sec>
          </div>
        </div>
      )}
    </>
  );
}
