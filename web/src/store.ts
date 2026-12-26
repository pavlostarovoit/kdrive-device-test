/** Локальна база в пам'яті сторінки: читання миттєве, кожен запис іде в журнал ядра. */
import { useEffect, useState } from 'preact/hooks';
import {
  deliverySummary, hlcTime, importBackup, parseVault, readBackup, Replica, serializeVault, writeBackup,
  type Bytes, type EntityView, type ImportResult, type VaultFile, type VaultKeys,
} from '../../core/src/index.ts';
import { BASES, CODES, ENTITIES, nextNumber, ORG, type CodeRule, type Coded, type Entity, type Fields, type Photo } from './model.ts';

export const DB_NAME = 'protocols';

export interface Rec {
  e: Entity;
  id: string;
  f: Fields;
  deleted: boolean;
  view: EntityView;
}

export interface Saved {
  /** Усі зміни цього пристрою до цього номера є у файлі. */
  seq: number;
  at: number;
  hash: string;
  /** Файл вибрано знову, і він збігся з записаним. */
  checked: boolean;
}

export interface SyncState {
  /** Записи, яких ще немає в жодному збереженому файлі. */
  unsaved: number;
  oldest: number | null;
  saved: Saved | null;
  total: number;
  received: number;
}

let replica: Replica | null = null;
let vault: VaultFile | null = null;
const data = new Map<Entity, Map<string, Rec>>();
const listeners = new Set<() => void>();
let version = 0;
let sync: SyncState = { unsaved: 0, oldest: null, saved: null, total: 0, received: 0 };
const local: Record<string, any> = {};
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('protocols');
if (channel) channel.onmessage = () => void reloadAll();

const emit = () => {
  version += 1;
  for (const l of listeners) l();
};
/** Перемальовує компонент після кожної зміни даних. */
export function useStore(): number {
  const [v, set] = useState(version);
  useEffect(() => {
    const l = () => set(version);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return v;
}

const toRec = (e: Entity, view: EntityView): Rec => ({
  e, id: view.id, deleted: view.deleted, view, f: Object.fromEntries(Object.entries(view.fields).map(([k, x]) => [k, x.value])),
});

export const isOpen = (): boolean => !!replica;
export const theVault = (): VaultFile => vault!;
export const device = (): string => replica!.device;

/** Відкриває базу цього пристрою; false, якщо її ще немає. */
export async function openStore(keys?: VaultKeys): Promise<boolean> {
  replica = keys ? await Replica.open(DB_NAME, keys) : await Replica.open(DB_NAME);
  if (!replica) return false;
  for (const k of await replica.db.getAllKeys('settings')) local[k] = await replica.db.get('settings', k);
  if (local.vault) vault = parseVault(local.vault);
  await reloadAll();
  return true;
}

export async function reloadAll(): Promise<void> {
  if (!replica) return;
  for (const e of ENTITIES) data.set(e, new Map((await replica.list(e, { deleted: true })).map((v) => [v.id, toRec(e, v)])));
  await readSync();
  emit();
}

// ---- налаштування лише цього пристрою

export const getLocal = <T>(k: string, or: T): T => (k in local ? local[k] : or);
export async function setLocal(k: string, v: unknown): Promise<void> {
  local[k] = v;
  await replica!.db.put('settings', v, k);
  emit();
}
export async function setVault(v: VaultFile): Promise<void> {
  vault = v;
  await setLocal('vault', new TextDecoder().decode(serializeVault(v)));
}
export const me = (): Rec | null => get('person', getLocal('me', ''));

// ---- читання й запис

export const get = (e: Entity, id: string): Rec | null => data.get(e)?.get(id) ?? null;
/** Будь-який запис за id: у прив'язках вид не завжди відомий. */
export const find = (id: string): Rec | null => {
  for (const m of data.values()) if (m.has(id)) return m.get(id)!;
  return null;
};
export const every = (e: Entity): Rec[] => [...(data.get(e)?.values() ?? [])];
/** Чинні записи: без вилучених. */
export const all = (e: Entity): Rec[] => every(e).filter((r) => !r.deleted);
/** Записи, які можна вибирати: без вилучених, архівних і чернеток. */
export const live = (e: Entity): Rec[] => all(e).filter((r) => !r.f.archived && !r.f.draft);

async function refresh(e: Entity, id: string): Promise<void> {
  const view = await replica!.get(e, id);
  if (view) data.get(e)!.set(id, toRec(e, view));
  await readSync();
  channel?.postMessage(0);
  emit();
}

// Записи йдуть по черзі: версія поля завжди відповідає попередньому запису.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
};
export const settled = (): Promise<unknown> => queue;

type Versions = Record<string, Record<string, number>>;
export const versions = (r: Rec | null): Versions => Object.fromEntries(Object.entries(r?.view.fields ?? {}).map(([k, x]) => [k, x.version]));

/** `seen` — версії полів, які бачила людина. Без нього запис замінює поточне значення. */
export function save(e: Entity, id: string, f: Fields, seen?: Versions): Promise<void> {
  return inTurn(async () => {
    const now = versions(get(e, id));
    const basedOn = Object.fromEntries(Object.keys(f).map((k) => [k, (seen ?? now)[k] ?? now[k]]).filter(([, v]) => v));
    await replica!.write(e, id, f, { basedOn, by: me()?.id });
    await refresh(e, id);
  });
}
export const remove = (r: Rec): Promise<void> => inTurn(async () => {
  await replica!.remove(r.e, r.id, { by: me()?.id });
  await refresh(r.e, r.id);
});
export const restore = (r: Rec): Promise<void> => inTurn(async () => {
  await replica!.restore(r.e, r.id, { by: me()?.id });
  await refresh(r.e, r.id);
});
export const history = (r: Rec) => replica!.history(r.e, r.id);
export const conflicts = () => replica!.conflicts();

// ---- фото

const urls = new Map<string, string>();
export async function blobUrl(name: string): Promise<string | null> {
  if (urls.has(name)) return urls.get(name)!;
  const bytes = await replica!.getBlob(name);
  if (!bytes) return null;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
  urls.set(name, url);
  return url;
}

const draw = async (img: ImageBitmap, max: number, square = false): Promise<HTMLCanvasElement> => {
  const side = Math.min(img.width, img.height);
  const [sw, sh] = square ? [side, side] : [img.width, img.height];
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // прозоре тло в JPEG стало б чорним
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return c;
};

/** Зменшує фото до 1600 точок, щоб файл бази лишався помірним, і робить мініатюру. */
export async function addPhoto(file: Blob): Promise<Photo> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const big = await draw(img, 1600);
  const small = await draw(img, 120, true);
  img.close();
  const blob = await new Promise<Blob>((ok, no) => big.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.82));
  const { name } = await replica!.addBlob(new Uint8Array(await blob.arrayBuffer()));
  return { n: name, t: small.toDataURL('image/jpeg', 0.7) };
}

// ---- номери

export const org = (): Fields => get('org', ORG)?.f ?? {};
export const codeRule = (e: Coded): CodeRule => org()[`code.${e}`] ?? CODES[e];
export const freeNumber = (e: Coded, mark = '', except = ''): string => nextNumber(codeRule(e), mark, every(e).filter((r) => r.id !== except).map((r) => r.f.num ?? ''));

// ---- файл бази

async function readSync(): Promise<void> {
  const self = (await replica!.db.get('self', 'self'))!;
  const saved = getLocal<Saved | null>('saved', null);
  const { changes } = await deliverySummary(replica!);
  const rows = await replica!.db.getAll('log', IDBKeyRange.bound([self.device, (saved?.seq ?? 0) + 1], [self.device, self.seq + 1]));
  sync = {
    unsaved: new Set(rows.map((r) => `${r.entity} ${r.id}`)).size,
    oldest: rows.length ? hlcTime((JSON.parse(rows[0].line) as { hlc: string }).hlc) : null,
    saved, total: self.seq, received: changes[3],
  };
}
export const syncState = (): SyncState => sync;

export async function makeFile(): Promise<{ bytes: Bytes; name: string; saved: Saved }> {
  await settled();
  const { bytes, hash, seq, createdAt } = await writeBackup(replica!, vault!);
  const d = new Date(createdAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const name = `protocols-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.prtb`;
  return { bytes, name, saved: { seq, at: createdAt, hash, checked: false } };
}
export async function markSaved(s: Saved): Promise<void> {
  local.saved = s;
  await replica!.db.put('settings', s, 'saved');
  await readSync();
  emit();
}
export async function loadFile(bytes: Bytes): Promise<ImportResult[]> {
  const out = await inTurn(async () => importBackup(replica!, readBackup(bytes)));
  await reloadAll();
  channel?.postMessage(0);
  return out;
}
export const peers = async (): Promise<{ device: string; at: number; ackAt: number }[]> =>
  (await replica!.db.getAll('peers')).map((p) => ({ device: p.device, at: Math.max(p.snapshotAt, p.lastPacketAt), ackAt: p.ackAt }));

/** Події для «Оновлень»: що і хто додав, заповнив, підписав, вилучив. */
export interface Event {
  key: string;
  e: Entity;
  id: string;
  field: string;
  value: any;
  at: number;
  by: string;
  own: boolean;
}
const EVENT_FIELDS = new Set(['draft', 'state', 'archived', '_deleted']);
export async function events(): Promise<Event[]> {
  const out: Event[] = [];
  for (const r of await replica!.db.getAll('log')) {
    if (!EVENT_FIELDS.has(r.field)) continue;
    const c = JSON.parse(r.line) as { hlc: string; value: any; by?: string };
    out.push({ key: `${r.device}:${r.seq}`, e: r.entity as Entity, id: r.id, field: r.field, value: c.value, at: hlcTime(c.hlc), by: c.by ?? '', own: r.device === replica!.device });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Стирає базу лише з цього пристрою. */
export async function wipe(): Promise<void> {
  replica?.close();
  replica = null;
  await new Promise<void>((ok, no) => {
    const q = indexedDB.deleteDatabase(DB_NAME);
    q.onsuccess = () => ok();
    q.onerror = () => no(q.error);
    q.onblocked = () => no(new Error('blocked'));
  });
}

// ---- початкове наповнення, лише умовні дані

export async function seed(): Promise<void> {
  const [whole, unit, part, make, test] = Array.from({ length: 5 }, () => crypto.randomUUID());
  await save('type', part, { name: 'Деталь', mark: 'Д', kids: [], ord: 3 });
  await save('type', unit, { name: 'Вузол', mark: 'ВЗ', kids: [part], ord: 2 });
  await save('type', whole, { name: 'Виріб', mark: 'В', kids: [unit], ord: 1 });
  await save('work', make, { name: 'Виготовлення', mark: 'ВГ', ord: 1 });
  await save('work', test, { name: 'Випробування', mark: 'ВП', ord: 2 });
  await save('tpl', crypto.randomUUID(), { name: 'Приклад: виготовлення', type: '', kind: make, rev: 1, body: BASES[1][1]() as any, draft: false });
  await save('tpl', crypto.randomUUID(), { name: 'Приклад: короткі заміри', type: '', kind: test, rev: 1, body: BASES[2][1]() as any, draft: false });
}

export async function addExample(): Promise<void> {
  const types = live('type').sort((a, b) => a.f.ord - b.f.ord);
  const [whole, unit, part] = [types[0], types[1] ?? types[0], types[2] ?? types[0]];
  const lot = crypto.randomUUID();
  await save('lot', lot, { num: freeNumber('lot'), name: 'Матеріал 1', maker: 'Постачальник 1', batch: 'П-1', draft: false });
  const tool = crypto.randomUUID();
  await save('tool', tool, { num: freeNumber('tool'), name: 'Прилад 1', sort: 'Вимірювальне', serial: 'С-1', draft: false });
  const ids: string[] = [];
  for (const [t, note] of [[part, 'Умовна деталь 1'], [part, 'Умовна деталь 2'], [unit, 'Умовний вузол'], [whole, 'Умовний виріб']] as const) {
    const id = crypto.randomUUID();
    ids.push(id);
    await save('item', id, { num: freeNumber('item', t.f.mark), type: t.id, note, drawing: 'К-1', rev: '1', draft: false, [`link.${lot}`]: 'lot' });
  }
  await save('item', ids[2], { [`part.${crypto.randomUUID()}`]: { t: part.id, i: ids[0] } });
  await save('item', ids[3], { [`part.${crypto.randomUUID()}`]: { t: unit.id, i: ids[2] } });
}
