/** Збережені порівняння виробів за останніми протоколами. */
import { useWidths } from './widths.tsx';
import { useOrder } from './order.tsx';
import { ACT } from './icons.ts';
import { useState } from 'preact/hooks';
import { get, live, useStore, type Rec } from './store.ts';
import { card, drawing, revision, protoName, protosOf, protosWith, sections, titleOf, typeName, typeOpts, workName, type DocSec } from './domain.ts';
import { CopyLink, back, Bar, Btn, Chip, Chips, Empty, go, Head, Icon, Link, Long, Menu, pathOf, Picker, RecRow, Sec, Text, Thumb, useForm } from './ui.tsx';
import { History, Missing, useActions } from './records.tsx';

interface Line {
  group: string;
  name: string;
  values: { text: string; bad: boolean }[];
}

/** Рядки з одного розділу. Назва рядка однакова в усіх виробів, тому номер складника в неї не входить. */
function lines(s: DocSec): { name: string; text: string; bad: boolean }[] {
  if (s.gap) return [];
  const sub = s.sub || s.no;
  if (s.cells) return s.cells.map((c) => ({ name: c.called, text: c.value, bad: c.bad }));
  if (s.table?.head[2] === 'Факт') return s.table.rows.map((r) => ({ name: r[0].text, text: r[2].text, bad: r[2].bad }));
  if (s.table) return [{ name: sub ? `${sub}, рядків` : 'Рядків у таблиці', text: String(s.table.rows.length), bad: false }];
  if (s.opts) return [{ name: sub || 'Рішення', text: s.opts.find((o) => o.on)?.name ?? '', bad: false }];
  return [];
}

export function compare(items: string[]): { lines: Line[]; from: string[] } {
  const rows = new Map<string, Line>();
  const from: string[] = items.map(() => '');
  const put = (i: number, group: string, name: string, text: string, bad = false) => {
    const k = `${group}|${name}`;
    if (!rows.has(k)) rows.set(k, { group, name, values: items.map(() => ({ text: '', bad: false })) });
    const cell = rows.get(k)!.values[i];
    if (!cell.text) Object.assign(cell, { text, bad });
    else if (text) Object.assign(cell, { text: `${cell.text}; ${text}`, bad: cell.bad || bad });
  };
  items.forEach((id, i) => {
    const it = get('item', id);
    if (!it) return;
    put(i, 'Виріб', 'Креслення', drawing(it));
    put(i, 'Виріб', 'Ревізія', revision(it));
    const good = (p: Rec) => !p.f.draft && !['cancelled', 'replaced'].includes(p.f.state);
    const seen = new Set<string>();
    const used: string[] = [];
    for (const p of protosOf(id).filter(good)) {
      if (seen.has(p.f.kind)) continue;
      seen.add(p.f.kind);
      used.push(protoName(p));
      for (const s of sections(p.f)) {
        const own = s.part || s.with.length ? `${typeName(s.who)}: ` : '';
        for (const l of lines(s)) put(i, workName(p.f.kind), `${own}${[s.title.split(': ').at(-1), l.name].filter(Boolean).join(', ')}`, l.text, l.bad);
      }
    }
    for (const p of protosWith(id).filter(good)) {
      used.push(protoName(p));
      for (const s of sections(p.f).filter((x) => x.part === id || x.with.includes(id))) for (const l of lines(s)) put(i, `${workName(p.f.kind)} у складі збірки`, [s.title.split(': ').at(-1), l.name].filter(Boolean).join(', '), l.text, l.bad);
    }
    from[i] = used.join(', ');
  });
  return { lines: [...rows.values()].filter((l) => l.values.some((v) => v.text)), from };
}

export function CmpPage({ id }: { id: string }) {
  const v = useStore();
  const r = get('cmp', id);
  const a = useActions(r, true);
  const [diff, setDiff] = useState('0');
  const picked = (r?.f.items ?? []) as string[];
  const o = useOrder(`cmp.${id}`, picked);
  const w = useWidths('cmp-page', ['_', ...o.order]);
  if (!r) return <Missing />;
  const items = o.order;
  // Рядки йдуть у тому самому порядку, хоч як переставляють стовпці.
  const { lines: rows, from } = compare(picked);
  const place = items.map((i) => picked.indexOf(i));
  const differs = (l: Line) => new Set(l.values.map((x) => x.text)).size > 1;
  const shown = rows.filter((l) => diff === '0' || differs(l));
  let group = '';
  return (
    <>
      <Head title={card(r).title} sub={[typeName(r.f.type), 'останні заповнені протоколи кожного типу робіт'].filter(Boolean).join(', ')} below={<>{a.notice}<Chips label="Рядки" value={diff} opts={[{ v: '0', name: 'Усі рядки' }, { v: '1', name: 'Лише відмінності' }]} onPick={setDiff} /></>}>
        <Chip s={card(r).state} />{a.edit && <Btn second onClick={a.edit}>Редагувати</Btn>}{!r.deleted && <CopyLink r={r} />}<Menu label="Інші дії" items={a.menu} />
      </Head>
      <div class={w.on ? 'a-box x-fix' : 'a-box x-scroll'}><table class="a-t a-tc" ref={w.ref} style={w.style}>{w.cols}
        <thead><tr><th scope="col">Параметр{w.grip('_', 'Параметр')}</th>{items.map((i, n) => { const x = get('item', i); return <th scope="col" key={i} {...o.head(i)}>{x ? <div class="a-tn">{o.handle(i, titleOf(x), items.length > 1 ? <Icon d={ACT.drag} size={18} /> : null)}<Thumb c={card(x)} /><div><button type="button" class="a-lk" onClick={() => go(pathOf(x))}>{titleOf(x)}</button><div class="x-l">{from[place[n]] || 'Протоколів немає'}</div></div></div> : 'Не отримано'}{w.grip(i, x ? titleOf(x) : String(n + 1))}</th>; })}</tr></thead>
        <tbody>{shown.map((l) => {
          const head = l.group !== group && <tr class="a-gr" key={`g${l.group}`}><th colSpan={items.length + 1} scope="colgroup">{(group = l.group)}</th></tr>;
          const d = differs(l);
          return <>{head}<tr key={`${l.group}${l.name}`}><th scope="row">{l.name}</th>{place.map((n) => l.values[n]).map((x, i) => <td key={i} data-ch={d ? 'yes' : 'no'} class={x.bad ? 'n-e' : ''}><Long rows={3}>{x.text || '—'}</Long></td>)}</tr></>;
        })}</tbody></table></div>
      {!shown.length && <p>{rows.length ? 'Відмінностей немає.' : 'Порівнювати ще нічого: заповнених протоколів немає.'}</p>}
      <p>Темнішим тлом позначено рядки, де значення різні. Червоним — поза межами.</p>
      <History r={r} v={v} />
    </>
  );
}

export function CmpForm({ id }: { id: string }) {
  const v = useStore();
  const form = useForm('cmp', id, () => ({ name: '', type: '', items: [] }), v);
  const { f, set } = form;
  const items = (f.items ?? []) as string[];
  const [open, setOpen] = useState(true);
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>{form.isNew ? 'Нове порівняння' : `Редагувати ${f.name || 'порівняння'}`}</h1>{form.auto && !form.isNew && <Chip s={{ text: 'Чернетка', tone: '' }} />}</div></div>
      <div class="a-two">
        <div class="a-g"><Sec title="Дані"><div class="a-box a-pad">
          <Text name="Назва" value={f.name ?? ''} onInput={(x) => set('name', x)} />
          <div class="n-f"><span>Тип виробу</span><Chips label="Тип виробу" value={f.type ?? ''} opts={[{ v: '', name: 'Будь-який' }, ...typeOpts()]} onPick={(x) => set('type', x)} /></div>
        </div></Sec></div>
        <div class="a-g"><Sec title="Вироби" action={<Link onClick={() => setOpen(!open)}>{open ? 'Готово' : '+ Додати'}</Link>}><div class="a-box">
          {open && <div class="a-pad x-line"><Picker label="Вироби" from={live('item').filter((r) => !items.includes(r.id) && (!f.type || r.f.type === f.type))} onPick={(r) => set('items', [...items, r.id])} empty="Виробів для вибору немає." /></div>}
          {items.map((i) => { const r = get('item', i); const drop = <Link onClick={() => set('items', items.filter((x) => x !== i))}>Прибрати</Link>; return r ? <RecRow key={i} r={r} action={drop} /> : <div class="a-row" key={i}>Не отримано{drop}</div>; })}
          {!items.length && <Empty>Ще нічого не вибрано</Empty>}
        </div></Sec></div>
      </div>
      <Bar form={form} go={form.auto ? 'Зберегти порівняння' : 'Зберегти зміни'} off={!f.name?.trim() ? 'Вкажіть назву.' : items.length < 2 ? 'Виберіть щонайменше два вироби.' : ''} onSave={() => void form.finish().then((ok) => ok && go(pathOf({ e: 'cmp', id })))} onQuit={() => { if (!form.auto) form.drop(); back('/cmp'); }} />
    </>
  );
}
