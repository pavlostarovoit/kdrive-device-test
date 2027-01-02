/** Узгодження: поле, яке змінили на двох пристроях незалежно. */
import { filled, mixed, OWN, type Body } from './model.ts';
import { find, get, remove, restore, save, useStore, type Rec } from './store.ts';
import { ownFields, personName, titleOf, typeName, when } from './domain.ts';
import { Btn, go, Link, pathOf, Sec } from './ui.tsx';
import { clashes, dropClash } from './guest.ts';

const NAMES: Record<string, string> = { num: 'Номер', name: 'Назва', type: 'Тип', note: 'Опис', drawing: 'Креслення', rev: 'Ревізія', date: 'Дата', author: 'Розробив(-ла)', files: 'Файли', state: 'Стан', body: 'Кроки й поля', fields: 'Поля шаблону', tpl: 'Шаблон', photos: 'Фото', item: 'Виріб', maker: 'Постачальник', batch: 'Партія', left: 'Кількість', url: 'Посилання', sort: 'Вид', serial: 'Заводський №', draft: 'Чернетка', archived: 'Архів' };
function nameOf(r: Rec, field: string): string {
  if (field.startsWith('v.')) {
    const [, , sec, f] = field.split('.');
    if (sec === OWN.id) return ownFields(r.f).find((x) => x.id === f)?.n ?? 'Поле шаблону';
    for (const st of r.f.body ? mixed(r.f.body as Body).steps : []) for (const s of st.s) {
      const own = s.f.find((x) => x.k && x.k !== 'g' && x.id === sec);
      if (own) return [...new Set([st.t, s.t, own.n, own.f?.find((x) => f.startsWith(x.id))?.n])].filter(Boolean).join(', ');
      if (s.id === sec) return [st.t, s.t, s.f.find((x) => f.startsWith(x.id))?.n].filter(Boolean).join(', ');
    }
  }
  if (field.startsWith('link.')) return `Прив'язка: ${titleOf(find(field.slice(5)) ?? ({ f: {} } as Rec))}`;
  if (field.startsWith('try.')) return 'Спроба таймера';
  if (field.startsWith('tie.')) return 'Прив\'язка поля';
  if (field.startsWith('part.')) return 'Що входить у виріб';
  if (field.startsWith('sign.')) return 'Підпис';
  if (field.startsWith('c.')) return 'Коментар';
  return NAMES[field] ?? 'Службове поле';
}
function valueOf(field: string, v: any): string {
  if (!filled(v)) return 'Порожньо';
  if (field === 'body') return `${v.steps.length} кр., ${v.steps.map((s: any) => s.t).join(', ')}`;
  if (field === 'type') return typeName(v);
  if (typeof v === 'boolean') return v ? 'Так' : 'Ні';
  if (Array.isArray(v)) return `Записів: ${v.length}`;
  if (typeof v === 'object') return v.t && v.by ? v.t : v.name ?? (v.i !== undefined ? titleOf(get('item', v.i) ?? ({ f: { name: 'Не вибрано' } } as unknown as Rec)) : 'Інше значення');
  const r = typeof v === 'string' ? find(v) : null;
  return r ? titleOf(r) : String(v).replace('.', ',');
}

export function Conflict({ id }: { id: string }) {
  useStore();
  const r = find(id);
  if (!r) return <p>Запису немає.</p>;
  const list = Object.entries(r.view.fields).filter(([, f]) => f.conflict);
  const theirs = clashes().filter((c) => c.id === id);
  return (
    <>
      <div class="a-hd"><div><h1>{titleOf(r)}</h1><p>{list.length || theirs.length || r.view.deletionConflict ? 'Поле змінили на двох пристроях незалежно. Виберіть, яке значення лишити.' : 'Усе узгоджено.'}</p></div></div>
      <div class="a-td a-one">
        {r.view.deletionConflict && <Sec title="Запис видалили й водночас змінили"><div class="a-box a-pad"><div class="a-cs"><Btn onClick={() => void restore(r)}>Залишити запис</Btn><Btn second danger onClick={() => void remove(r)}>Видалити</Btn></div></div></Sec>}
        {list.map(([k, f]) => (
          <Sec key={k} title={nameOf(r, k)}><div class="a-box">{f.heads.map((h) => (
            <div class="a-row" key={h.device}><span class="a-rt"><strong>{valueOf(k, h.value)}</strong><span>{[personName(h.by ?? ''), when(parseInt(h.hlc.slice(0, 12), 16))].filter(Boolean).join(', ')}</span></span><Link onClick={() => void save(r.e, r.id, { [k]: h.value }, { [k]: f.version })}>Лишити це</Link></div>
          ))}</div></Sec>
        ))}
        {theirs.map((c) => (
          <Sec key={`g${c.k}`} title={nameOf(r, c.k)}><div class="a-box">
            <div class="a-row"><span class="a-rt"><strong>{valueOf(c.k, r.f[c.k])}</strong><span>Зараз у базі</span></span><Link onClick={() => void dropClash(c)}>Лишити це</Link></div>
            <div class="a-row"><span class="a-rt"><strong>{valueOf(c.k, c.v)}</strong><span>{personName(c.by)}</span></span><Link onClick={() => void save(r.e, r.id, { [c.k]: c.v }, undefined, c.by).then(() => dropClash(c))}>Лишити це</Link></div>
          </div></Sec>
        ))}
        {!list.length && !theirs.length && !r.view.deletionConflict && <Btn onClick={() => go(pathOf(r))}>Відкрити запис</Btn>}
      </div>
    </>
  );
}
