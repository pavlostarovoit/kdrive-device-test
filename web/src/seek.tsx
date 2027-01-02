/** Пошук запису в усій базі за номером, назвою чи описом: не треба знати, у якому він розділі. */
import { Nothing } from './viz.tsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cmpOn, every } from './store.ts';
import { card, matches } from './domain.ts';
import type { Entity } from './model.ts';
import { CardText, Chip, go, Icon, ICONS, Link, pathOf, Thumb } from './ui.tsx';

const KIND: [Entity, string][] = [['item', 'Вироби'], ['proto', 'Протоколи'], ['study', 'Дослідження'], ['lot', 'Матеріали'], ['tool', 'Обладнання'], ['draw', 'Креслення'], ['tpl', 'Шаблони'], ['cmp', 'Порівняння']];
const MAX = 40;

export function Seek({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [q, set] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const t = q.trim();
  /** Спершу записи, у чиєму номері чи назві є запит, потім ті, де він лише в описі. */
  const rank = (title: string) => (title.toLowerCase().startsWith(t.toLowerCase()) ? 2 : +title.toLowerCase().includes(t.toLowerCase()));
  const found = !t ? [] : KIND.filter(([e]) => e !== 'cmp' || cmpOn()).flatMap(([e, name]) => every(e).filter((r) => !r.deleted).map((r) => ({ r, name, c: card(r) })).filter((x) => matches(x.c, t))
    .sort((a, b) => rank(b.c.title) - rank(a.c.title) || (b.r.f.at ?? 0) - (a.r.f.at ?? 0)));
  const list = found.slice(0, MAX);
  const open = (i: number) => {
    const x = list[i];
    if (!x) return;
    onClose();
    go(pathOf(x.r, x.r.f.draft && !x.r.f.back ? '/edit' : ''));
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) {
      e.preventDefault();
      const n = Math.max(0, Math.min(list.length - 1, at + by));
      setAt(n);
      box.current?.querySelectorAll('.a-row')[n]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      open(at);
    } else if (e.key === 'Escape') {
      // Поле пошуку спершу лише очистило б текст, і закривати довелося б двічі.
      e.preventDefault();
      onClose();
    }
  };
  return (
    <dialog ref={box} class="x-seek" aria-label="Знайти запис" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === box.current && onClose()}>
      <div class="x-seek-h"><Icon d={ICONS.find} /><input type="search" aria-label="Номер, назва або опис" placeholder="Номер, назва або опис" autofocus value={q} onInput={(e) => { set(e.currentTarget.value); setAt(0); }} onKeyDown={key} /><Link onClick={onClose}>Закрити</Link></div>
      {list.length > 0 && <div class="x-seek-l">{list.map(({ r, name, c }, i) => <>{list[i - 1]?.name !== name && <h3 class="x-gh">{name}</h3>}
        <button type="button" class="a-row" key={r.id} aria-current={i === at ? 'true' : undefined} onClick={() => open(i)}><Thumb c={c} tpl={r.e === 'tpl'} /><CardText c={c} /><Chip s={r.f.archived ? { text: 'Архів', tone: '' } : c.state} /></button></>)}
        {found.length > MAX && <p class="a-pad">Показано перші {MAX}. Уточніть пошук.</p>}</div>}
      {t && !list.length && <Nothing art="find" title="Нічого не знайдено" text="Перевірте номер, назву або опис." />}
    </dialog>
  );
}
