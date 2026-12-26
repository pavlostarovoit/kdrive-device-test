/** Поля протоколу за шаблоном. Ті самі частини показує форма заповнення й перегляд у конструкторі. */
import { useEffect, useState } from 'preact/hooks';
import { find, live } from './store.ts';
import { card, localTime, titleOf, typeName } from './domain.ts';
import { LOT, filled, isNumber, key, limits, list, num, outside, prefill, rows, rowScope, showNum, sid, type Field, type Fields, type Photo, type Place, type Section } from './model.ts';
import { CardText, Chips, Link, Photos, Picker, Thumb } from './ui.tsx';

export interface Vals {
  f: Fields;
  set: (k: string, v: any) => void;
}

/** Число з комою або крапкою. Недописане значення лишається на екрані й позначається. */
function NumberIn({ value, onInput, label }: { value: unknown; onInput: (v: number | string) => void; label: string }) {
  const [t, set] = useState(filled(value) ? showNum(value) : '');
  useEffect(() => {
    const x = num(t);
    if ((Number.isNaN(x) ? t : x ?? '') !== (value ?? '')) set(filled(value) ? showNum(value) : '');
  }, [value]);
  return (
    <input type="text" inputMode="decimal" autocomplete="off" aria-label={label} value={t} onInput={(e) => {
      const s = e.currentTarget.value;
      set(s);
      const x = num(s);
      onInput(x == null ? '' : Number.isNaN(x) ? s : x);
    }} />
  );
}

function RecPick({ kind, value, onPick, label }: { kind: 'lot' | 'tool'; value: string; onPick: (id: string) => void; label: string }) {
  const [open, set] = useState(false);
  const r = value ? find(value) : null;
  return (
    <>
      <div class="x-pick">
        {r && <Thumb c={card(r)} />}
        {value && (r ? <CardText c={card(r)} /> : <span class="a-rt"><span>Запис ще не отримано</span></span>)}
        <Link label={`${label}: ${open ? 'закрити список' : value ? 'змінити' : 'вибрати'}`} onClick={() => set(!open)}>{open ? 'Закрити' : value ? 'Змінити' : 'Вибрати'}</Link>
        {value && !open && <Link label={`${label}: прибрати`} onClick={() => onPick('')}>Прибрати</Link>}
      </div>
      {open && <Picker label={label} from={live(kind)} onPick={(x) => { onPick(x.id); set(false); }} empty={kind === 'lot' ? 'Матеріалів ще немає. Додайте їх у розділі «Матеріали».' : 'Обладнання ще немає. Додайте його в розділі «Обладнання».'} />}
    </>
  );
}

/** `day` — дата без часу. */
export function One({ s, f, scope, v, bare, day }: { s: Section; f: Field; scope: string; v: Vals; bare?: boolean; day?: boolean }) {
  const k = key(scope, s, f.id);
  const x = v.f[k];
  const put = (y: any) => {
    v.set(k, y);
    if (v.f[`pre.${f.id}`] === true) v.set(`pre.${f.id}`, false);
    if (f.ty > 4 && y) v.set(`link.${y}`, f.ty === 5 ? 'lot' : 'tool');
  };
  const isNum = isNumber(s, f);
  const name = `${f.n}${isNum && f.u ? `, ${f.u}` : ''}`;
  const bad = isNum && filled(x) && Number.isNaN(num(x));
  const off = outside(s, f, v.f, scope);
  const lim = limits(s, f, v.f, scope);
  const input = isNum ? <NumberIn label={name} value={x} onInput={put} />
    : f.ty === 1 ? <input type="text" autocomplete="off" aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} />
      : f.ty === 2 ? <Chips clear label={name} value={x ?? ''} opts={list(f.o).map((o) => ({ v: o, name: o }))} onPick={put} />
        : f.ty === 3 ? <Chips clear label={name} value={x ?? ''} opts={['Так', 'Ні'].map((o) => ({ v: o, name: o }))} onPick={put} />
          : f.ty === 4 && day ? <input type="date" aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} />
          : f.ty === 4 ? <div class="x-time"><input type="datetime-local" aria-label={name} value={x ?? ''} onInput={(e) => put(e.currentTarget.value)} /><Link label={`${name}: зараз`} onClick={() => put(localTime())}>Зараз</Link></div>
            : <RecPick label={name} kind={f.ty === 5 ? 'lot' : 'tool'} value={x ?? ''} onPick={put} />;
  return (
    <div class="n-f" data-own={day ? 'yes' : undefined} data-wide={!bare && f.ty > 4 ? 'yes' : undefined}>
      <span class="x-l">{name}{!f.req && ' (необов\'язково)'}</span>
      {input}
      {bad ? <small class="n-e">Введіть число</small> : lim && !(s.k === 'g' && s.sty === 1) && <small class={off ? 'n-e' : ''}>{off ? 'Поза допуском: ' : s.k === 'g' ? 'Ціль ' : 'Допустимо '}{lim}</small>}
      {v.f[`pre.${f.id}`] === true && <small>{prefill(s, f) === 2 ? 'З попереднього протоколу, перевірте' : 'З шаблону, перевірте'}</small>}
    </div>
  );
}

const Goal = ({ s, f, scope, v }: { s: Section; f: Field; scope: string; v: Vals }) => (
  <div class="x-goal">
    {(['_t', '_d'] as const).map((t) => (
      <div class="n-f" key={t}><span class="x-l">{f.n}, {t === '_t' ? 'ціль' : 'допуск ±'}{f.u && `, ${f.u}`}</span><NumberIn label={`${f.n}, ${t === '_t' ? 'ціль' : 'допуск'}`} value={v.f[key(scope, s, f.id + t)]} onInput={(x) => v.set(key(scope, s, f.id + t), x)} /></div>
    ))}
    <One s={s} f={{ ...f, n: `${f.n}, факт` }} scope={scope} v={v} />
  </div>
);

/** Вибір матеріалів чи обладнання, для кожного з яких секція повторюється. */
function RefPick({ p, v }: { p: Place; v: Vals }) {
  const [open, set] = useState(false);
  const { section: s, scope, pick = [] } = p;
  const lot = s.who === LOT;
  const k = (id: string) => `ref.${scope}.${s.id}.${id}`;
  return (
    <section class="a-sec">
      <div class="a-sh"><h2>{s.t}</h2><span class="a-c">{typeName(s.who)}</span></div>
      <div class="a-box a-pad">
        {pick.map((id) => {
          const r = find(id);
          return <div class="x-pick" key={id}>{r && <Thumb c={card(r)} />}{r ? <CardText c={card(r)} /> : <span class="a-rt"><span>Запис ще не отримано</span></span>}<Link label={`${s.t}: прибрати ${r ? titleOf(r) : 'запис'}`} onClick={() => v.set(k(id), null)}>Прибрати</Link></div>;
        })}
        {!pick.length && !open && <p>Виберіть, {lot ? 'якого матеріалу' : 'якого обладнання'} стосується розділ. Можна кілька.</p>}
        {open && <Picker label={s.t} from={live(lot ? 'lot' : 'tool').filter((r) => !pick.includes(r.id))} onPick={(r) => { v.set(k(r.id), Date.now()); set(false); }} empty={lot ? 'Матеріалів для вибору немає.' : 'Обладнання для вибору немає.'} />}
        <Link label={`${s.t}: ${open ? 'закрити список' : 'вибрати'}`} onClick={() => set(!open)}>{open ? 'Закрити' : `+ ${lot ? 'Матеріал' : 'Обладнання'}`}</Link>
      </div>
    </section>
  );
}

export function SectionFill({ p, v }: { p: Place; v: Vals }) {
  const { section: s, scope, part, gap } = p;
  const who = part ? find(part) : null;
  const rs = s.k === 't' ? rows(v.f, scope, s) : [];
  const k = (x: string) => key(scope, s, x);
  if (p.pick) return <RefPick p={p} v={v} />;
  return (
    <section class="a-sec">
      <div class="a-sh"><h2>{s.t}</h2>{(part || gap) && <span class="a-c">{typeName(s.who)}{who ? ` ${titleOf(who)}` : ''}</span>}</div>
      <div class="a-box a-pad">
        {gap ? <p>У складі виробу немає складника типу «{typeName(s.who)}». Секцію пропущено.</p>
          : s.k === 't' ? (
            <>
              {rs.map((r, i) => (
                <div class="x-rowf" key={r}>
                  <div class="a-sh"><span class="x-l">Рядок {i + 1}</span>{!(s.sty === 1 && i < 3) && <Link label={`Прибрати рядок ${i + 1}`} onClick={() => v.set(`row.${scope}.${s.id}.${r}`, null)}>Прибрати</Link>}</div>
                  <div class="x-fs" data-n="3">{s.f.map((f) => <One key={f.id} s={s} f={f} scope={rowScope(scope, r)} v={v} bare />)}</div>
                </div>
              ))}
              <Link onClick={() => v.set(`row.${scope}.${s.id}.${sid()}`, Date.now())}>+ Рядок</Link>
            </>
          ) : s.k === 'p' ? <Photos value={(v.f[k('ph')] as Photo[]) ?? []} onChange={(x) => v.set(k('ph'), x)} />
            : s.k === 'd' ? <Chips clear label={s.t} value={v.f[k('d')] ?? ''} opts={list(s.o).map((o) => ({ v: o, name: o }))} onPick={(x) => v.set(k('d'), x)} />
              : s.k === 'n' ? <div class="n-f"><textarea rows={3} aria-label={s.t} value={v.f[k('n')] ?? ''} onInput={(e) => v.set(k('n'), e.currentTarget.value)} /></div>
                : <div class="x-fs" data-n={s.k === 'f' ? s.sty + 1 : s.sty ? 1 : 2}>{s.f.map((f) => (s.k === 'g' && s.sty === 1 ? <Goal key={f.id} s={s} f={f} scope={scope} v={v} /> : <One key={f.id} s={s} f={f} scope={scope} v={v} />))}</div>}
      </div>
    </section>
  );
}

/** Кроки з назвами: номер окремо лише допомагає рахувати. */
export const Steps = ({ names, at, done, onPick }: { names: string[]; at: number; done?: boolean[]; onPick: (i: number) => void }) => (
  <nav class="x-steps" aria-label="Кроки">
    {names.map((n, i) => (
      <button type="button" key={i} aria-current={i === at ? 'step' : undefined} data-done={done?.[i] ? 'yes' : undefined} onClick={() => onPick(i)}>
        <span>{i + 1}.</span> {n || 'Без назви'}{done?.[i] && <b aria-label="заповнено"> ✓</b>}
      </button>
    ))}
  </nav>
);
