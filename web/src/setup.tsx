/** Шаблони, типи, номери й вигляд документа: однакові на всіх пристроях, бо зберігаються в самій базі. */
import type * as preact from 'preact';
import { wall } from './time.ts';
import { useEffect, useState } from 'preact/hooks';
import { addPhoto, all, CanvasBlocked, codeRule, every, org, save, useStore, type Rec } from './store.ts';
import { plural, typeGroups, types, typeName, works } from './domain.ts';
import { addPart, CODE_PARTS, countsBy, nextNumber, ORG, type Coded, type CodeRule } from './model.ts';
import { ACT, markIcon, TAB_ICON } from './icons.ts';
import { IconPick } from './iconpick.tsx';
import { useDrag } from './sort.ts';
import { type Tab, Ask, BLOCKED, Btn, Chips, Empty, Icon, ICONS, Link, Menu, type MenuItem, Modal, PickTabs, REC_ICON, Sec, Text } from './ui.tsx';
import { addType, addWork, List, useActions } from './records.tsx';

const setOrg = (f: Record<string, any>) => save('org', ORG, f);
/** Поле налаштувань записується після виходу з нього, а не на кожну літеру. */
function Lazy({ name, value, onSave, note, mode }: { name: string; value: string; onSave: (v: string) => void; note?: string; mode?: string }) {
  const [t, set] = useState(value);
  useEffect(() => set(value), [value]);
  return <label class="n-f"><span>{name}</span><input type="text" inputMode={mode as any} autocomplete="off" value={t} onInput={(e) => set(e.currentTarget.value)} onBlur={() => t !== value && onSave(t.trim())} />{note && <small>{note}</small>}</label>;
}

/** Довідник: типи виробів і типи робіт. */
function Dict({ r, onEdit, first, extra = [], row, grip }: { r: Rec; onEdit: () => void; first?: string; extra?: MenuItem[]; row?: object; grip?: preact.ComponentChildren }) {
  const a = useActions(r);
  return (
    <div class="x-line" {...row}>
      <div class="a-rw">{grip}<button type="button" class="a-row" onClick={onEdit}><i class="x-mk" title={markIcon(r.f.icon) ? undefined : 'Позначка для номера'}>{markIcon(r.f.icon) ? <Icon d={markIcon(r.f.icon)!} /> : r.f.mark || '?'}</i><span class="a-rt"><strong>{r.f.name}</strong><span>{[markIcon(r.f.icon) && r.f.mark && `позначка ${r.f.mark}`, first].filter(Boolean).join(', ')}</span></span></button>
        <Menu plain label={`Дії: ${r.f.name}`} items={[{ name: 'Редагувати', go: onEdit }, ...extra, ...a.menu.filter((m) => !['Редагувати', 'Архівувати'].includes(m.name))]} /></div>
      {a.notice}
    </div>
  );
}
/** Поля типу у вікні. Вікно стоїть поза списком: зміна групи пересуває рядок, а вікно лишається відкритим. */
function Edit({ r, onClose, children }: { r: Rec; onClose: () => void; children?: preact.ComponentChildren }) {
  // Поле зберігається, коли з нього виходять, тому Escape спершу виходить з поля.
  const shut = () => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); };
  return <Modal title={r.f.name} onClose={shut}><Lazy name="Назва" value={r.f.name} onSave={(name) => name && void save(r.e, r.id, { name })} />{children}<div class="a-cs" data-no><Btn onClick={shut}>Готово</Btn></div></Modal>;
}
/** Новий тип у вікні. `group` — відкрита група; undefined, якщо груп у цьому довіднику немає. */
function NewOne({ title, yes, group, onAdd, onClose }: { title: string; yes: string; group?: string; onAdd: (name: string, icon: string, group: string) => void; onClose: () => void }) {
  const [t, set] = useState('');
  const [icon, setIcon] = useState('');
  const [g, setG] = useState(group ?? '');
  const name = t.trim();
  return (
    <Modal title={title} onClose={onClose}><form class="a-g" onSubmit={(e) => { e.preventDefault(); if (!name) return; onAdd(name, icon, g); onClose(); }}>
      <Text name="Назва" value={t} onInput={set} note="Позначка для номера надається за назвою, її можна змінити потім." />
      {group !== undefined && typeGroups().length > 0 && <div class="n-f"><span>Група</span><Chips label="Група" value={g} opts={[{ v: '', name: 'Без групи' }, ...typeGroups().map((v) => ({ v, name: v, icon: groupIcon(v) }))]} onPick={setG} /></div>}
      <IconPick value={icon} plain={['Без іконки', 'АБ']} onPick={setIcon} />
      <div class="a-cs" data-no><button type="submit" class="a-b" disabled={!name}>{yes}</button><Btn second onClick={onClose}>Скасувати</Btn></div>
    </form></Modal>
  );
}
/** Іконки груп зберігаються поруч із їхнім порядком. */
const groupIcons = (): Record<string, string> => (org().groupIcons as Record<string, string> | undefined) ?? {};
const groupIcon = (g: string): string => markIcon(Object.hasOwn(groupIcons(), g) ? groupIcons()[g] : '') ?? TAB_ICON.group;

const CODED: [Coded, string][] = [['item', 'Вироби'], ['proto', 'Протоколи'], ['lot', 'Матеріали'], ['tool', 'Обладнання'], ['draw', 'Креслення']];
const codeIcon = (k: Coded): string => (k === 'proto' ? ICONS.protos : REC_ICON[k]);
/** Усі п'ять правил видно разом із наступним номером; розгортається те, яке змінюють. */
const Codes = () => {
  const [open, set] = useState<Coded | ''>('');
  return <Sec title="Наступні номери"><div class="a-box">{CODED.map(([k, name]) => <Code key={k} k={k} name={name} open={open === k} onOpen={() => set(open === k ? '' : k)} />)}</div><p>Правило діє для нових записів, наявні номери не зміняться.</p></Sec>;
};
function Code({ k, name, open, onOpen }: { k: Coded; name: string; open: boolean; onOpen: () => void }) {
  const saved = codeRule(k);
  const [own, set] = useState<CodeRule | null>(null);
  const r = own ?? saved;
  const put = (fn: (x: CodeRule) => void) => {
    const x = structuredClone(r);
    fn(x);
    set(x);
  };
  const marks = k === 'item' ? types() : k === 'proto' ? works() : [];
  const hasCount = r.parts.some((p) => p.k === 'count');
  const hasMark = r.parts.some((p) => p.k === 'mark');
  const same = JSON.stringify(r) === JSON.stringify(saved);
  // Наступний номер рахується за правилом, яке ще редагують.
  const used = every(k).map((x) => x.f.num ?? '');
  const next = (m: string) => nextNumber(r, m, used, wall());
  return (
    <div class="x-line x-codes">
      <button type="button" class="a-row" aria-expanded={open} onClick={onOpen}><Icon d={codeIcon(k)} /><span class="a-rt"><strong>{name}</strong></span><b class="x-next">{hasCount ? next(marks[0]?.f.mark ?? '') : 'Додайте лічильник'}</b><Icon d={ACT.fold} /></button>
      {open && <div class="x-rule"><div>{r.parts.map((p, i) => (
        <div class="a-row" key={i}><span class="a-rt"><strong>{CODE_PARTS[p.k]}</strong>{p.k === 'text' && <input class="a-find" type="text" aria-label="Свій текст" value={p.v ?? ''} onInput={(e) => { const v = e.currentTarget.value; put((x) => { x.parts[i].v = v; }); }} />}{p.k === 'mark' && <span>{k === 'item' ? 'Позначка типу виробу' : 'Позначка типу робіт'}</span>}</span>
          <span><button type="button" class="a-ib" aria-label="Раніше" disabled={!i} onClick={() => put((x) => x.parts.splice(i - 1, 0, ...x.parts.splice(i, 1)))}>↑</button><button type="button" class="a-ib" aria-label="Пізніше" disabled={i === r.parts.length - 1} onClick={() => put((x) => x.parts.splice(i + 1, 0, ...x.parts.splice(i, 1)))}>↓</button><button type="button" class="a-ib" aria-label="Прибрати" onClick={() => put((x) => x.parts.splice(i, 1))}>✕</button></span></div>
      ))}</div>
      <div class="a-pad">
        <div class="n-f"><span>Додати частину</span><div class="a-cs">{(Object.keys(CODE_PARTS) as (keyof typeof CODE_PARTS)[]).filter((p) => p === 'text' || (!r.parts.some((x) => x.k === p) && (p !== 'mark' || marks.length))).map((p) => <button type="button" class="a-ch" key={p} onClick={() => put((x) => addPart(x, p))}>+ {CODE_PARTS[p]}</button>)}</div></div>
        <div class="n-f"><span>Розділювач</span><Chips label="Розділювач" value={r.sep} opts={[{ v: '-', name: 'Дефіс' }, { v: '/', name: 'Коса риска' }, { v: '.', name: 'Крапка' }, { v: '', name: 'Без розділювача' }]} onPick={(v) => put((x) => { x.sep = v; })} /></div>
        <div class="n-f"><span>Цифр у лічильнику</span><Chips label="Цифр у лічильнику" value={String(r.digits)} opts={['2', '3', '4', '5'].map((v) => ({ v, name: v }))} onPick={(v) => put((x) => { x.digits = +v; })} /></div>
        <div class="n-f"><span>Лічба</span><Chips label="Лічба" value={r.through ? '1' : '0'} opts={[{ v: '0', name: countsBy(r) }, { v: '1', name: 'Наскрізна' }]} onPick={(v) => put((x) => { x.through = v === '1'; })} /></div>
        <div class="a-cs"><Btn off={same || !hasCount} onClick={() => void setOrg({ [`code.${k}`]: r }).then(() => set(null))}>Зберегти правило</Btn><Btn second off={same} onClick={() => set(null)}>Скасувати зміни</Btn></div>
        {hasMark && marks.length > 0 && <p>Позначки задають у розділі «{k === 'item' ? 'Типи виробів' : 'Типи робіт'}».</p>}
      </div></div>}
    </div>
  );
}

function Head() {
  const o = org();
  const [msg, say] = useState('');
  const logo = async (f?: File) => {
    if (!f) return;
    try {
      const p = await addPhoto(f);
      await setOrg({ logo: p });
      say('');
    } catch (e) {
      say(e instanceof CanvasBlocked ? BLOCKED : 'Не вдалося прочитати зображення.');
    }
  };
  return (
      <Sec title="Назва й логотип"><div class="a-box a-pad"><Lazy name="Назва компанії" value={o.company ?? ''} onSave={(company) => void setOrg({ company })} note="Лише в документі A4. Зберігається в зашифрованій базі, не в коді застосунку." />
        <div class="a-cs">{o.logo && <img class="a-th" src={o.logo.t} alt="Логотип" />}<label class="a-b a-b2 a-file"><input type="file" accept="image/*" onChange={(e) => void logo(e.currentTarget.files?.[0])} />{o.logo ? 'Замінити логотип' : 'Додати логотип'}</label>{o.logo && <Link onClick={() => void setOrg({ logo: null })}>Прибрати</Link>}</div>{msg && <p class="n-e">{msg}</p>}</div></Sec>
  );
}

/** Група типу: наявну вибирають, нову вписують. */
function Group({ value, onPick }: { value: string; onPick: (g: string) => void }) {
  const [t, set] = useState<string | null>(null);
  const add = () => { if (t?.trim()) onPick(t.trim()); set(null); };
  return (
    <div class="n-f"><span>Група</span>
      <Chips label="Група" value={value} opts={[{ v: '', name: 'Без групи' }, ...typeGroups().map((v) => ({ v, name: v }))]} onPick={onPick} />
      {t === null ? <Link onClick={() => set('')}>+ Нова група</Link>
        : <div class="a-cs"><input class="a-find" type="text" aria-label="Назва нової групи" placeholder="Назва нової групи" value={t} onInput={(e) => set(e.currentTarget.value)} /><Btn second off={!t.trim()} onClick={add}>Додати групу</Btn></div>}
    </div>
  );
}
/** Назва нової або наявної групи. */
function GroupName({ name, onClose }: { name: string; onClose: (g?: string) => void }) {
  const [t, set] = useState(name);
  const [icon, setIcon] = useState((name && groupIcons()[name]) || '');
  const g = t.trim();
  const taken = g !== name && typeGroups().includes(g);
  const put = (e: Event) => {
    e.preventDefault();
    if (!g || taken) return;
    const { [name]: _, ...rest } = groupIcons();
    const icons = icon ? { ...rest, [g]: icon } : rest;
    void setOrg({ groups: name ? typeGroups().map((x) => (x === name ? g : x)) : [...typeGroups(), g], ...(JSON.stringify(icons) !== JSON.stringify(groupIcons()) && { groupIcons: icons }) });
    if (name && name !== g) for (const x of every('type').filter((y) => y.f.group === name)) void save('type', x.id, { group: g });
    onClose(g);
  };
  return <Modal title={name ? 'Змінити групу' : 'Нова група типів'} onClose={() => onClose()}><form class="a-g" onSubmit={put}><Text name="Назва групи" value={t} onInput={set} bad={taken} note={taken ? 'Така група вже є' : undefined} /><IconPick value={icon} plain={['Звичайна', '—']} onPick={setIcon} /><div class="a-cs" data-no><button type="submit" class="a-b" disabled={!g || taken}>{name ? 'Зберегти' : 'Додати групу'}</button><Btn second onClick={() => onClose()}>Скасувати</Btn></div></form></Modal>;
}

/** Скільки записів цього типу: видно, що зачепить зміна або видалення. */
const uses = (e: 'item' | 'proto', is: (r: Rec) => boolean, words: [string, string, string]): string => {
  const n = all(e).filter(is).length;
  return n ? plural(n, ...words) : 'ще не використано';
};
/** Вкладка типів без групи. Порожній рядок зайнято вкладкою «Усі», а назва групи не буває самим пробілом. */
const LOOSE = ' ';
const inGroup = (g: string): Rec[] => types().filter((x) => (x.f.group || LOOSE) === g);
/** Ставить тип у групу після типу `after`: null — першим, undefined — останнім. Порядок один для всіх груп. */
function place(t: Rec, g: string, after?: string | null): void {
  const list = [...typeGroups(), LOOSE].flatMap((x) => {
    const own = inGroup(x).filter((y) => y.id !== t.id);
    if (x === g) own.splice(after === undefined ? own.length : after === null ? 0 : own.findIndex((y) => y.id === after) + 1, 0, t);
    return own;
  });
  list.forEach((x, i) => {
    const f = { ...(x.f.ord !== i + 1 && { ord: i + 1 }), ...(x.id === t.id && (t.f.group || LOOSE) !== g && { group: g.trim() }) };
    if (Object.keys(f).length) void save('type', x.id, f);
  });
}
const moveGroup = (g: string, to: number): void => {
  const list = typeGroups();
  const from = list.indexOf(g);
  list.splice(from, 1);
  list.splice(to > from ? to - 1 : to, 0, g);
  void setOrg({ groups: list });
};
const Types = ({ title }: { title: string }) => {
  const groups = typeGroups();
  const [edit, setEdit] = useState('');
  const [ask, setAsk] = useState<'' | 'type' | 'new' | 'name' | 'del'>('');
  const [tab, setTab] = useState('');
  const t = types().find((x) => x.id === edit);
  const loose = groups.length > 0 && inGroup(LOOSE).length > 0;
  const at = groups.includes(tab) || (tab === LOOSE && loose) ? tab : '';
  const real = at !== '' && at !== LOOSE;
  const nameOf = (g: string) => (g === LOOSE ? 'Без групи' : g);
  // Рядки списку разом із заголовками груп: місце, куди кинули тип, визначає і порядок, і групу.
  const rows: { g: string; t?: Rec }[] = at ? inGroup(at).map((t) => ({ g: at, t })) : [...groups, ...(loose || !groups.length ? [LOOSE] : [])].flatMap((g) => [...(groups.length ? [{ g }] : []), ...inGroup(g).map((t) => ({ g, t }))]);
  const { drag, start } = useDrag((k, to) => {
    if (to.tab !== undefined) return moveGroup(k, to.tab);
    const x = types().find((y) => y.id === k);
    if (!x) return;
    if (to.over !== undefined) return void ((x.f.group || LOOSE) !== to.over && place(x, to.over));
    const before = rows.slice(0, to.row).filter((y) => y.t?.id !== k).at(-1);
    place(x, before?.g ?? rows[0].g, before?.t?.id ?? null);
  });
  const spot = (i: number, n: number, to?: number) => (to === undefined ? undefined : to === i ? 'start' : to === n && i === n - 1 ? 'end' : undefined);
  const line = ({ g, t }: { g: string; t?: Rec }, i: number) => {
    const to = spot(i, rows.length, rows[0].t ? drag?.to.row : drag?.to.row && Math.max(1, drag.to.row));
    if (!t) return <div key={`g ${g}`} class="x-grh" data-row data-to={to}><h3>{nameOf(g)}</h3></div>;
    const own = inGroup(g);
    const n = own.findIndex((x) => x.id === t.id);
    return <Dict key={t.id} r={t} onEdit={() => setEdit(t.id)} first={[uses('item', (x) => x.f.type === t.id, ['виріб', 'вироби', 'виробів']), (t.f.kids ?? []).length && `зазвичай входить: ${t.f.kids.map(typeName).join(', ')}`].filter(Boolean).join(', ')}
      extra={[...(n > 0 ? [{ name: 'Вище', go: () => place(t, g, own[n - 2]?.id ?? null) }] : []), ...(n < own.length - 1 ? [{ name: 'Нижче', go: () => place(t, g, own[n + 1].id) }] : [])]}
      row={{ 'data-row': '', 'data-to': to, 'data-drag': drag?.k === t.id ? 'yes' : undefined, onPointerDown: start(t.id) }} grip={<span class="x-dg" aria-hidden="true" title="Потягніть, щоб перемістити"><Icon d={ACT.drag} /></span>} />;
  };
  const gi = groups.indexOf(at);
  return (
    <><Top title={title} action={<Btn onClick={() => setAsk('type')}>+ Новий тип</Btn>}><PickTabs label="Групи типів" at={at} onPick={setTab}
      tabs={[['', 'Усі', types().length, 'calm', TAB_ICON.all], ...[...groups, ...(loose ? [LOOSE] : [])].map((g): Tab => [g, nameOf(g), inGroup(g).length, 'calm', g === LOOSE ? TAB_ICON.loose : groupIcon(g)])]}
      more={(g) => (!g ? {} : { 'data-over': g, 'data-on': drag?.to.over === g ? 'yes' : undefined, ...(g !== LOOSE && { 'data-tab': '', title: groups.length > 1 ? 'Потягніть, щоб перемістити' : undefined, 'data-drag': drag?.k === g ? 'yes' : undefined, 'data-to': spot(groups.indexOf(g), groups.length, drag?.to.tab), onPointerDown: groups.length > 1 ? start(g, true) : undefined }) })}
      end={<button type="button" class="x-plus" aria-label="Нова група" title="Нова група" onClick={() => setAsk('new')}><Icon d={ACT.plus} /></button>} /></Top>
    <div class="a-td a-one">
      {real && <div class="a-cs x-grt"><Btn second onClick={() => setAsk('name')}>Змінити групу</Btn><Menu label={`Дії з групою ${at}`} items={[...(gi > 0 ? [{ name: 'Пересунути ліворуч', go: () => moveGroup(at, gi - 1) }] : []), ...(gi < groups.length - 1 ? [{ name: 'Пересунути праворуч', go: () => moveGroup(at, gi + 2) }] : []), { name: 'Видалити групу', del: true, go: () => setAsk('del') }]} /></div>}
      <div class="a-box">
      {rows.map(line)}
      {real && !rows.length && <Empty>У групі ще немає типів. Додайте новий або перетягніть сюди тип з іншої вкладки.</Empty>}
      {!types().length && !real && <Empty>Типів ще немає. Тип визначає позначку в номері виробу.</Empty>}</div><p>Натисніть тип, щоб змінити назву, позначку, іконку чи групу. Потягніть, щоб змінити порядок, або киньте на вкладку іншої групи.</p>
      {ask === 'type' && <NewOne title="Новий тип виробу" yes="Додати тип" group={at.trim()} onAdd={(n, icon, g) => void addType(n, undefined, g, icon ? { icon } : {})} onClose={() => setAsk('')} />}
      {(ask === 'new' || ask === 'name') && <GroupName name={ask === 'new' ? '' : at} onClose={(g) => { setAsk(''); if (g) setTab(g); }} />}
      {ask === 'del' && <Ask title={`Видалити групу «${at}»?`} text={rows.length ? 'Типи не зникнуть, вони залишаться без групи.' : undefined} yes="Видалити групу" onNo={() => setAsk('')} onYes={() => {
        void setOrg({ groups: groups.filter((g) => g !== at) });
        for (const x of every('type').filter((y) => y.f.group === at)) void save('type', x.id, { group: '' });
        setAsk('');
        setTab('');
      }} />}
      {t && <Edit r={t} onClose={() => setEdit('')}>
          <Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('type', t.id, { mark })} />
          <IconPick value={t.f.icon ?? ''} plain={['Без іконки: позначка', t.f.mark || '?']} onPick={(icon) => void save('type', t.id, { icon })} />
          <Group value={t.f.group ?? ''} onPick={(group) => void save('type', t.id, { group })} />
          <div class="n-f"><span>Що зазвичай входить у такий виріб</span><div class="a-cs">{types().filter((x) => x.id !== t.id).map((x) => { const on = (t.f.kids ?? []).includes(x.id); return <button type="button" class="a-ch" key={x.id} aria-pressed={on} onClick={() => void save('type', t.id, { kids: on ? t.f.kids.filter((y: string) => y !== x.id) : [...(t.f.kids ?? []), x.id] })}>{x.f.name}</button>; })}</div></div>
      </Edit>}
    </div></>
  );
};

const Works = ({ title }: { title: string }) => {
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState('');
  const t = works().find((x) => x.id === edit);
  return (
    <><Top title={title} action={<Btn onClick={() => setAdd(true)}>+ Новий тип робіт</Btn>} /><div class="a-td a-one"><div class="a-box">{works().map((t) => <Dict key={t.id} r={t} onEdit={() => setEdit(t.id)} first={uses('proto', (x) => x.f.kind === t.id, ['протокол', 'протоколи', 'протоколів'])} />)}
        {!works().length && <Empty>Типів робіт ще немає. Тип робіт визначає позначку в номері протоколу.</Empty>}</div><p>Натисніть тип робіт, щоб змінити назву, позначку чи іконку.</p>
      {add && <NewOne title="Новий тип робіт" yes="Додати тип робіт" onAdd={(n, icon) => void addWork(n, undefined, icon ? { icon } : {})} onClose={() => setAdd(false)} />}
      {t && <Edit r={t} onClose={() => setEdit('')}><Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('work', t.id, { mark })} /><IconPick value={t.f.icon ?? ''} plain={['Без іконки: позначка', t.f.mark || '?']} onPick={(icon) => void save('work', t.id, { icon })} /></Edit>}</div></>
  );
};

const Top = ({ title, action, children }: { title: string; action?: preact.ComponentChildren; children?: preact.ComponentChildren }) => <div class="a-hd"><div class="a-tt"><div><h1>{title}</h1><p>Спільне для всіх, хто працює з базою.</p></div>{action && <div class="a-cs">{action}</div>}</div>{children}</div>;
/** З чого складаються записи й протоколи. Спільне для всіх, бо зберігається в самій базі. */
export function Setup({ at, title, wide }: { at: string; title: string; wide: boolean }) {
  useStore();
  if (at === '/setup/tpls') return <List page="tpls" wide={wide} />;
  if (at === '/setup/types') return <Types title={title} />;
  if (at === '/setup/works') return <Works title={title} />;
  return (
    <>
      <Top title={title} />
      <div class="a-td a-one">{at === '/setup/codes' ? <Codes /> : <Head />}</div>
    </>
  );
}
