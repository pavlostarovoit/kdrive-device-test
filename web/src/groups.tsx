/** Групи, на які поділено список: типи виробів і креслення. Назви, порядок та іконки груп зберігаються в самій базі. */
import { useState } from 'preact/hooks';
import { drawGroups, typeGroups } from './domain.ts';
import { ACT, markIcon, TAB_ICON } from './icons.ts';
import { IconPick } from './iconpick.tsx';
import { ORG } from './model.ts';
import { useDrag } from './sort.ts';
import { every, guest, org, save } from './store.ts';
import { Ask, Btn, Chips, Icon, Menu, Modal, PickTabs, type Tab, Text } from './ui.tsx';

export interface Groups { /** Де в базі лежить порядок груп. */ key: 'groups' | 'drawGroups'; icons: 'groupIcons' | 'drawGroupIcons'; e: 'type' | 'draw'; of: string; stay: string; list: () => string[] }
export const TYPE_SET: Groups = { key: 'groups', icons: 'groupIcons', e: 'type', of: 'типів', stay: 'Типи не зникнуть, вони залишаться без групи.', list: typeGroups };
export const DRAW_SET: Groups = { key: 'drawGroups', icons: 'drawGroupIcons', e: 'draw', of: 'креслень', stay: 'Креслення не зникнуть, вони залишаться без групи.', list: drawGroups };

/** Вкладка записів без групи. Порожній рядок зайнято вкладкою «Усі», а назва групи не буває самим пробілом. */
export const LOOSE = ' ';
export const groupName = (g: string): string => (g === LOOSE ? 'Без групи' : g);
const setOrg = (f: Record<string, any>) => save('org', ORG, f);
const iconsOf = (s: Groups): Record<string, string> => (org()[s.icons] as Record<string, string> | undefined) ?? {};
export const groupIcon = (s: Groups, g: string): string => (g === LOOSE ? TAB_ICON.loose : markIcon(Object.hasOwn(iconsOf(s), g) ? iconsOf(s)[g] : '') ?? TAB_ICON.group);

export const moveGroup = (s: Groups, g: string, to: number): void => {
  const list = s.list();
  const from = list.indexOf(g);
  list.splice(from, 1);
  list.splice(to > from ? to - 1 : to, 0, g);
  void setOrg({ [s.key]: list });
};

export const GroupChips = ({ s, value, onPick }: { s: Groups; value: string; onPick: (g: string) => void }) => (s.list().length ? <div class="n-f"><span>Група</span><Chips label="Група" value={value} opts={[{ v: '', name: 'Без групи' }, ...s.list().map((v) => ({ v, name: v, icon: groupIcon(s, v) }))]} onPick={onPick} /></div> : null);

/** Нова група або зміна наявної. Порожня `name` — нова. */
export function GroupName({ s, name, onClose }: { s: Groups; name: string; onClose: (g?: string) => void }) {
  const [t, set] = useState(name);
  const [icon, setIcon] = useState((name && iconsOf(s)[name]) || '');
  const g = t.trim();
  const taken = g !== name && s.list().includes(g);
  const put = (e: Event) => {
    e.preventDefault();
    if (!g || taken) return;
    const { [name]: _, ...rest } = iconsOf(s);
    const icons = icon ? { ...rest, [g]: icon } : rest;
    void setOrg({ [s.key]: name ? s.list().map((x) => (x === name ? g : x)) : [...s.list(), g], ...(JSON.stringify(icons) !== JSON.stringify(iconsOf(s)) && { [s.icons]: icons }) });
    if (name && name !== g) for (const x of every(s.e).filter((y) => y.f.group === name)) void save(s.e, x.id, { group: g });
    onClose(g);
  };
  return <Modal title={name ? 'Змінити групу' : `Нова група ${s.of}`} onClose={() => onClose()}><form class="a-g" onSubmit={put}><Text name="Назва групи" value={t} onInput={set} bad={taken} note={taken ? 'Така група вже є' : undefined} /><IconPick value={icon} plain={['Звичайна', '—']} onPick={setIcon} /><div class="a-cs" data-no><button type="submit" class="a-b" disabled={!g || taken}>{name ? 'Зберегти' : 'Додати групу'}</button><Btn second onClick={() => onClose()}>Скасувати</Btn></div></form></Modal>;
}

/** Кнопки відкритої групи: назва й іконка, порядок, видалення. */
export function GroupActions({ s, at, n, onGo }: { s: Groups; at: string; /** Скільки записів у групі. */ n: number; onGo: (g: string) => void }) {
  const [ask, setAsk] = useState<'' | 'name' | 'del'>('');
  const list = s.list();
  const i = list.indexOf(at);
  if (i < 0) return null;
  return (
    <>
      <div class="a-cs x-grt"><Btn second onClick={() => setAsk('name')}>Змінити групу</Btn><Menu label={`Дії з групою ${at}`} items={[...(i > 0 ? [{ name: 'Пересунути ліворуч', go: () => moveGroup(s, at, i - 1) }] : []), ...(i < list.length - 1 ? [{ name: 'Пересунути праворуч', go: () => moveGroup(s, at, i + 2) }] : []), { name: 'Видалити групу', del: true, go: () => setAsk('del') }]} /></div>
      {ask === 'name' && <GroupName s={s} name={at} onClose={(g) => { setAsk(''); if (g) onGo(g); }} />}
      {ask === 'del' && <Ask title={`Видалити групу «${at}»?`} text={n ? s.stay : undefined} yes="Видалити групу" onNo={() => setAsk('')} onYes={() => {
        void setOrg({ [s.key]: list.filter((g) => g !== at) });
        for (const x of every(s.e).filter((y) => y.f.group === at)) void save(s.e, x.id, { group: '' });
        setAsk('');
        onGo('');
      }} />}
    </>
  );
}

/** Вкладки груп. `drag` — перетягування, спільне з рядками списку; без нього перетягують лише самі вкладки. */
export function GroupTabs({ s, at, count, loose, onPick, drag: outer }: { s: Groups; at: string; count: (g: string) => number; /** Чи є записи без групи. */ loose: boolean; onPick: (g: string) => void; drag?: ReturnType<typeof useDrag> }) {
  const [add, setAdd] = useState(false);
  const inner = useDrag((k, to) => to.tab !== undefined && moveGroup(s, k, to.tab));
  const { drag, start } = outer ?? inner;
  const list = s.list();
  const own = !guest();
  const spot = (i: number, to?: number) => (to === undefined ? undefined : to === i ? 'start' : to === list.length && i === list.length - 1 ? 'end' : undefined);
  const more = (g: string): object => (!g || !own ? {} : {
    'data-over': g, 'data-on': drag?.to.over === g ? 'yes' : undefined,
    ...(g !== LOOSE && { 'data-tab': '', title: list.length > 1 ? 'Потягніть, щоб перемістити' : undefined, 'data-drag': drag?.k === g ? 'yes' : undefined, 'data-to': spot(list.indexOf(g), drag?.to.tab), onPointerDown: list.length > 1 ? start(g, true) : undefined }),
  });
  return (
    <>
      <PickTabs label={`Групи ${s.of}`} at={at} onPick={onPick} more={more}
        tabs={[['', 'Усі', count(''), 'calm', TAB_ICON.all], ...[...list, ...(loose && list.length ? [LOOSE] : [])].map((g): Tab => [g, groupName(g), count(g), 'calm', groupIcon(s, g)])]}
        end={own && <button type="button" class="x-plus" aria-label="Нова група" title="Нова група" onClick={() => setAdd(true)}><Icon d={ACT.plus} /></button>} />
      {add && <GroupName s={s} name="" onClose={(g) => { setAdd(false); if (g) onPick(g); }} />}
    </>
  );
}
