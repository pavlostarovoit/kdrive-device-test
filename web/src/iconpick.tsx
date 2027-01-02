/** Вибір іконки з готового набору. `plain` — що стоїть, поки іконки не вибрано. */
import { MARKS } from './icons.ts';
import { Icon } from './ui.tsx';

export function IconPick({ value, plain, onPick }: { value: string; plain: [name: string, face: string]; onPick: (k: string) => void }) {
  const on = Object.hasOwn(MARKS, value) ? value : '';
  return (
    <div class="n-f"><span>Іконка</span>
      <div class="x-ig" role="radiogroup" aria-label="Іконка">
        <button type="button" role="radio" aria-checked={!on} aria-label={plain[0]} title={plain[0]} onClick={() => onPick('')}>{plain[1]}</button>
        {Object.entries(MARKS).map(([k, [name, d]]) => <button type="button" key={k} role="radio" aria-checked={on === k} aria-label={name} title={name} onClick={() => onPick(k)}><Icon d={d} /></button>)}
      </div></div>
  );
}
