/**
 * Повні дані записів, на яких тримається протокол: про що він, складники, матеріали, обладнання й креслення.
 * Під час заповнення їх беруть із самих записів, а разом із першим підписом фіксують у протоколі (`seen`):
 * пізніші зміни матеріалу чи виробу не переписують того, з чим працювали насправді.
 */
import { find, type Rec } from './store.ts';
import { drawsOf, itemState, links, ownFields, ownShow, partsOf, protoParts, subjectOf, THING, titleOf, typeName, usesOf, when } from './domain.ts';
import type { Attached, Fields, Kind, Photo } from './model.ts';
import { PhotoButton } from './gallery.tsx';
import { Full, go, pathOf, To } from './ui.tsx';

export interface Seen {
  id: string;
  e: Kind;
  title: string;
  /** Назва або тип. */
  name: string;
  rows: [name: string, value: string][];
  /** Імена фото у сховищі. */
  photos: string[];
}
const ORDER: Kind[] = ['item', 'lot', 'tool', 'draw'];
const about = (r: Rec): string => [titleOf(r), r.e === 'draw' ? r.f.rev && `рев. ${r.f.rev}` : r.e === 'item' ? typeName(r.f.type) : r.f.name].filter(Boolean).join(', ');

function describe(r: Rec, own: boolean): Seen {
  const f = r.f;
  const e = r.e as Kind;
  const list = (ids: string[]) => ids.map(find).filter((x): x is Rec => !!x && !x.deleted).map(about).join('; ');
  const others = links(f).filter((id) => find(id)?.e !== 'draw');
  const rows: [string, string | undefined][] = [
    // Стан того, про що протокол, визначає сам протокол, тому тут його немає.
    ['Стан', e === 'item' && !own ? itemState(r).text : ''],
    ...ownFields(f).map((x) => [x.n, ownShow(f, x)] as [string, string]),
    ['Креслення', e === 'draw' ? '' : [f.drawing && [f.drawing, f.rev && `рев. ${f.rev}`].filter(Boolean).join(', '), list(drawsOf(r).map((d) => d.id))].filter(Boolean).join('; ')],
    ['Входить у нього', list(partsOf(f).map((p) => p.item))],
    ["Прив'язано", e === 'draw' ? '' : list(others)],
    ['Файли', ((f.files ?? []) as Attached[]).map((x) => x.name).join(', ')],
    ['Посилання', f.url],
  ];
  return { id: r.id, e, title: titleOf(r), name: (e === 'item' ? typeName(f.type) : f.name) ?? '', rows: rows.filter((x): x is [string, string] => !!x[1]), photos: ((f.photos ?? []) as Photo[]).map((p) => p.n) };
}

/** Записи протоколу такими, як вони є зараз. */
export function snapshot(f: Fields): Seen[] {
  const main = subjectOf(f);
  const ids = [...new Set([main?.id ?? '', ...protoParts(f).map((p) => p.id), ...usesOf(f)])].filter(Boolean);
  return ids.map(find).filter((r): r is Rec => !!r).map((r) => describe(r, r.id === main?.id))
    .sort((a, b) => Number(b.id === main?.id) - Number(a.id === main?.id) || ORDER.indexOf(a.e) - ORDER.indexOf(b.e) || a.title.localeCompare(b.title, 'uk', { numeric: true }));
}

/** Стан змінюється від інших протоколів, тому зміною самого запису не вважається. */
const face = (s: Seen): string => JSON.stringify([s.title, s.name, s.rows.filter(([n]) => n !== 'Стан'), s.photos]);
export function seenIn(f: Fields): { list: Seen[]; note: string; changed: Set<string> } {
  const now = snapshot(f);
  const kept = !f.draft && (f.seen as Seen[] | undefined);
  if (!kept) return { list: now, note: f.draft || !f.state ? 'Дані на зараз. Вони зафіксуються, коли протокол позначать заповненим.' : 'Дані на зараз: коли цей протокол заповнювали, їх ще не фіксували.', changed: new Set() };
  const at = f['sign.filled']?.at;
  return { list: kept, note: `Дані на момент заповнення${at ? `, ${when(at)}` : ''}.`, changed: new Set(kept.filter((s) => { const n = now.find((x) => x.id === s.id); return n && face(n) !== face(s); }).map((s) => s.id)) };
}

const photosOf = (s: Seen): Photo[] => {
  const live = (find(s.id)?.f.photos ?? []) as Photo[];
  return s.photos.map((n) => live.find((p) => p.n === n) ?? { n, t: '' });
};
const Value = ({ v }: { v: string }) => (/^https?:\/\/\S+$/i.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer">{v}</a> : <>{v}</>);

/** На екрані: картка на кожен запис. */
export function UsedCards({ f }: { f: Fields }) {
  const { list, note, changed } = seenIn(f);
  if (!list.length) return null;
  return (
    <>
      <div class="v-u"><h2>Дані прив'язаних записів</h2><p>{note}</p></div>
      {list.map((s) => {
        const r = find(s.id);
        const photos = photosOf(s);
        return (
          <section class="v-c" key={s.id}>
            <div class="v-h"><h2>{THING[s.e].one} {r ? <button type="button" class="a-lk" onClick={() => go(pathOf(r))}>{s.title}</button> : s.title}</h2>{s.name && s.name !== s.title && <span>{s.name}</span>}</div>
            {changed.has(s.id) && <p class="v-n">Після заповнення протоколу цей запис змінили. Тут показано, яким він був.</p>}
            {s.rows.length > 0 ? <div class="v-k">{s.rows.map(([n, v], i) => <div key={i} data-w={v.length > 40 ? 12 : undefined}><span>{n}</span><strong class="x-pre"><Value v={v} /></strong></div>)}</div> : !photos.length && <p class="v-n">Інших даних у записі немає.</p>}
            {photos.length > 0 && <div class="v-f">{photos.map((p, i) => <div key={p.n}><PhotoButton photos={photos} i={i}><Full p={p} alt="" /></PhotoButton></div>)}</div>}
          </section>
        );
      })}
    </>
  );
}

/** На аркуші A4: запис ліворуч, його дані праворуч, фото дрібно. */
export function UsedSheet({ f, blank }: { f: Fields; blank?: boolean }) {
  const { list, note } = seenIn(f);
  if (!list.length) return null;
  return (
    <section class="d-s">
      <h2>Дані прив'язаних записів</h2>
      <div class="d-q">
        {list.map((s) => {
          const photos = photosOf(s);
          return (
            <div class="d-k" key={s.id}>
              <div class="d-h"><h3><To id={s.id}>{s.title}</To></h3><p>{[THING[s.e].one, s.name !== s.title && s.name].filter(Boolean).join(': ')}</p></div>
              <div class="d-v">
                {s.rows.map(([n, v], i) => <div class="d-p" key={i}><span>{n}</span><div class="x-pre"><Value v={v} /></div></div>)}
                {photos.length > 0 && <div class="d-j">{photos.map((p, i) => <PhotoButton key={p.n} photos={photos} i={i}><Full p={p} alt="" /></PhotoButton>)}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {!blank && <p class="d-ref">{note}</p>}
    </section>
  );
}
