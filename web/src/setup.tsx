/** Шаблони, типи, номери й вигляд документа: однакові на всіх пристроях, бо зберігаються в самій базі. */
import type * as preact from 'preact';
import { wall } from './time.ts';
import { useEffect, useState } from 'preact/hooks';
import { addPhoto, all, CanvasBlocked, codeRule, every, org, save, useStore, type Rec } from './store.ts';
import { plural, typeGroups, types, typeName, works } from './domain.ts';
import { addPart, CODE_PARTS, countsBy, nextNumber, ORG, type Coded, type CodeRule } from './model.ts';
import { ACT } from './icons.ts';
import { BLOCKED, Btn, Chips, Icon, ICONS, Link, Menu, Modal, PickTabs, REC_ICON, Sec, Text } from './ui.tsx';
import { addType, addWork, List, useActions } from './records.tsx';

const setOrg = (f: Record<string, any>) => save('org', ORG, f);
/** Поле налаштувань записується після виходу з нього, а не на кожну літеру. */
function Lazy({ name, value, onSave, note, mode }: { name: string; value: string; onSave: (v: string) => void; note?: string; mode?: string }) {
  const [t, set] = useState(value);
  useEffect(() => set(value), [value]);
  return <label class="n-f"><span>{name}</span><input type="text" inputMode={mode as any} autocomplete="off" value={t} onInput={(e) => set(e.currentTarget.value)} onBlur={() => t !== value && onSave(t.trim())} />{note && <small>{note}</small>}</label>;
}

/** Довідник: типи виробів і типи робіт. */
function Dict({ r, onEdit, first }: { r: Rec; onEdit: () => void; first?: string }) {
  const a = useActions(r);
  return (
    <div class="x-line">
      <div class="a-rw"><button type="button" class="a-row" onClick={onEdit}><i class="x-mk" title="Позначка для номера">{r.f.mark || '?'}</i><span class="a-rt"><strong>{r.f.name}</strong>{first && <span>{first}</span>}</span></button>
        <Menu plain label={`Дії: ${r.f.name}`} items={[{ name: 'Редагувати', go: onEdit }, ...a.menu.filter((m) => !['Редагувати', 'Архівувати'].includes(m.name))]} /></div>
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
function Add({ label, onAdd }: { label: string; onAdd: (n: string) => void }) {
  const [t, set] = useState('');
  return <form class="a-pad x-add" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onAdd(t.trim()); set(''); }}><input class="a-find" type="text" aria-label={label} placeholder={label} value={t} onInput={(e) => set(e.currentTarget.value)} /><button type="submit" class="a-b a-b2" disabled={!t.trim()}>Додати</button></form>;
}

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
function GroupName({ name, onClose }: { name: string; onClose: (g?: string) => void }) {
  const [t, set] = useState(name);
  const put = (e: Event) => {
    e.preventDefault();
    for (const x of types().filter((y) => y.f.group === name)) void save('type', x.id, { group: t.trim() });
    onClose(t.trim());
  };
  return <Modal title="Перейменувати групу" onClose={() => onClose()}><form class="a-g" onSubmit={put}><Text name="Назва групи" value={t} onInput={set} /><div class="a-cs" data-no><button type="submit" class="a-b" disabled={!t.trim()}>Зберегти</button><Btn second onClick={() => onClose()}>Скасувати</Btn></div></form></Modal>;
}

/** Скільки записів цього типу: видно, що зачепить зміна або видалення. */
const uses = (e: 'item' | 'proto', is: (r: Rec) => boolean, words: [string, string, string]): string => {
  const n = all(e).filter(is).length;
  return n ? plural(n, ...words) : 'ще не використано';
};
/** Вкладка типів без групи. Порожній рядок зайнято вкладкою «Усі», а назва групи не буває самим пробілом. */
const LOOSE = ' ';
const Types = ({ title }: { title: string }) => {
  const groups = typeGroups();
  const [edit, setEdit] = useState('');
  const [name, setName] = useState(false);
  const [tab, setTab] = useState('');
  const t = types().find((x) => x.id === edit);
  const loose = types().filter((t) => !t.f.group);
  // Останній тип групи могли перенести, тоді її вкладки вже немає.
  const at = groups.includes(tab) || (tab === LOOSE && groups.length && loose.length) ? tab : '';
  const own = (g: string) => (g === LOOSE ? loose : types().filter((x) => x.f.group === g));
  const row = (t: Rec) => <Dict key={t.id} r={t} onEdit={() => setEdit(t.id)} first={[uses('item', (x) => x.f.type === t.id, ['виріб', 'вироби', 'виробів']), (t.f.kids ?? []).length && `зазвичай входить: ${t.f.kids.map(typeName).join(', ')}`].filter(Boolean).join(', ')} />;
  const all = [...groups, ...(loose.length ? [LOOSE] : [])];
  const nameOf = (g: string) => (g === LOOSE ? 'Без групи' : g);
  return (
    <><Top title={title}>{groups.length > 0 && <PickTabs label="Групи типів" at={at} tabs={[['', 'Усі', types().length, 'calm'], ...all.map((g): [string, string, number, string] => [g, nameOf(g), own(g).length, 'calm'])]} onPick={setTab} />}</Top>
    <div class="a-td a-one">
      {at && at !== LOOSE && <div class="a-cs"><Btn second onClick={() => setName(true)}>Перейменувати групу</Btn></div>}
      <div class="a-box">
      {at ? own(at).map(row) : all.flatMap((g) => [groups.length > 0 && <div key={`g ${g}`} class="x-grh"><h3>{nameOf(g)}</h3></div>, ...own(g).map(row)])}
      <Add label={at && at !== LOOSE ? `Новий тип у групі «${at}»` : 'Назва нового типу'} onAdd={(n) => void addType(n, undefined, at.trim())} /></div><p>Натисніть тип, щоб змінити назву, позначку чи групу.</p>
      {name && <GroupName name={at} onClose={(g) => { setName(false); if (g) setTab(g); }} />}
      {t && <Edit r={t} onClose={() => setEdit('')}>
          <Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('type', t.id, { mark })} />
          <Group value={t.f.group ?? ''} onPick={(group) => void save('type', t.id, { group })} />
          <div class="n-f"><span>Що зазвичай входить у такий виріб</span><div class="a-cs">{types().filter((x) => x.id !== t.id).map((x) => { const on = (t.f.kids ?? []).includes(x.id); return <button type="button" class="a-ch" key={x.id} aria-pressed={on} onClick={() => void save('type', t.id, { kids: on ? t.f.kids.filter((y: string) => y !== x.id) : [...(t.f.kids ?? []), x.id] })}>{x.f.name}</button>; })}</div></div>
      </Edit>}
    </div></>
  );
};

const Works = () => {
  const [edit, setEdit] = useState('');
  const t = works().find((x) => x.id === edit);
  return (
    <><div class="a-box">{works().map((t) => <Dict key={t.id} r={t} onEdit={() => setEdit(t.id)} first={uses('proto', (x) => x.f.kind === t.id, ['протокол', 'протоколи', 'протоколів'])} />)}
        <Add label="Назва нового типу робіт" onAdd={(n) => void addWork(n)} /></div><p>Натисніть тип робіт, щоб змінити назву чи позначку.</p>
      {t && <Edit r={t} onClose={() => setEdit('')}><Lazy name="Позначка для номера" value={t.f.mark ?? ''} onSave={(mark) => void save('work', t.id, { mark })} /></Edit>}</>
  );
};

const Top = ({ title, children }: { title: string; children?: preact.ComponentChildren }) => <div class="a-hd"><div class="a-tt"><div><h1>{title}</h1><p>Спільне для всіх, хто працює з базою.</p></div></div>{children}</div>;
/** З чого складаються записи й протоколи. Спільне для всіх, бо зберігається в самій базі. */
export function Setup({ at, title, wide }: { at: string; title: string; wide: boolean }) {
  useStore();
  if (at === '/setup/tpls') return <List page="tpls" wide={wide} />;
  if (at === '/setup/types') return <Types title={title} />;
  return (
    <>
      <Top title={title} />
      <div class="a-td a-one">{at === '/setup/works' ? <Works /> : at === '/setup/codes' ? <Codes /> : <Head />}</div>
    </>
  );
}
