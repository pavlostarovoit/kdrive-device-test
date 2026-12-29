/** Локальна база в пам'яті сторінки: читання миттєве, кожен запис іде в журнал ядра. */
import { useEffect, useState } from 'preact/hooks';
import {
  deliverySummary, hlcTime, importBackup, parseVault, readBackup, Replica, serializeVault, writeBackup,
  type Bytes, type EntityView, type ImportResult, type VaultFile, type VaultKeys,
} from '../../core/src/index.ts';
import { wall } from './time.ts';
import { CODES, ENTITIES, isKind, nextNumber, ORG, type Attached, type CodeRule, type Coded, type Entity, type Fields, type Photo } from './model.ts';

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
if (channel) channel.onmessage = (e) => (e.data === 'again' ? location.reload() : void reloadAll());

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

/** Стандартні шаблони виробів, креслень, матеріалів і обладнання. Ключі сталі, тому на всіх пристроях це ті самі записи; у базу потрапляють лише зміни. */
export const STD = { lot: '00000000-0000-4000-8000-000000000001', tool: '00000000-0000-4000-8000-000000000002', draw: '00000000-0000-4000-8000-000000000003', item: '00000000-0000-4000-8000-000000000004' } as const;
const STD_F: Record<string, Fields> = {
  [STD.item]: { name: 'Виріб', for: 'item', fields: [], hide: [], rev: 1 },
  [STD.draw]: { name: 'Креслення', for: 'draw', fields: [], hide: [], rev: 1 },
  [STD.lot]: { name: 'Матеріал', for: 'lot', fields: [], hide: [], rev: 1 },
  [STD.tool]: { name: 'Обладнання', for: 'tool', fields: [], hide: [], rev: 1 },
};
export const isStd = (id: string): boolean => id in STD_F;

const toRec = (e: Entity, view: EntityView): Rec => {
  const f: Fields = Object.fromEntries(Object.entries(view.fields).map(([k, x]) => [k, x.value]));
  if (e === 'tpl' && isStd(view.id)) return { e, id: view.id, deleted: false, view, f: { ...STD_F[view.id], ...f } };
  // Запис, у якому шаблон не вибрано, створено зі стандартними полями.
  if (isKind(e) && !f.tpl) f.tpl = STD[e];
  return { e, id: view.id, deleted: view.deleted, view, f };
};

export const ENTITY_LIST = ENTITIES;
export const isOpen = (): boolean => !!replica;
export const theKeys = (): VaultKeys => replica!.keys;
export const theVault = (): VaultFile => vault!;
export const device = (): string => replica!.device;

/** Відкриває базу цього пристрою; false, якщо її ще немає. */
export async function openStore(keys?: VaultKeys): Promise<boolean> {
  replica = keys ? await Replica.open(DB_NAME, keys) : await Replica.open(DB_NAME);
  if (!replica) return false;
  for (const k of await replica.db.getAllKeys('settings')) local[k] = await replica.db.get('settings', k);
  if (local.vault) vault = parseVault(local.vault);
  if (local.pend) await rebuild();
  await reloadAll();
  return true;
}

export async function reloadAll(): Promise<void> {
  if (!replica) return;
  for (const e of ENTITIES) data.set(e, new Map((await replica.list(e, { deleted: true })).map((v) => [v.id, toRec(e, v)])));
  for (const id of Object.values(STD)) if (!data.get('tpl')!.has(id)) data.get('tpl')!.set(id, toRec('tpl', { id, deleted: false, fields: {} } as unknown as EntityView));
  await readSync();
  emit();
}

// ---- база людини, якій надали доступ до окремих записів

export type Mode = 'view' | 'edit';
export interface GuestState {
  person: string;
  /** Коли власник підготував отриманий файл. */
  at: number;
  rights: Record<string, Mode>;
  /** Стани виробів: їх визначають і протоколи, яких людина не бачить. */
  states: Record<string, { text: string; tone: string }>;
  /** Отримані значення записів, які можна редагувати: з ними порівнюються правки. */
  base: Record<string, Fields>;
  /** Уже передані правки: «запис поле» і значення. */
  sent: Record<string, string>;
}
/** null — це база власника, у ній доступно все. */
export const guest = (): GuestState | null => local.guest ?? null;
export const canEdit = (id: string): boolean => !guest() || guest()!.rights[id] === 'edit';

interface Refill {
  records: { e: Entity; id: string; f: Fields }[];
  mine: { e: Entity; id: string; k: string; v: any }[];
  blobs: Bytes[];
  next: GuestState;
}
/** Замінює всю базу отриманою. Спершу зберігає нову цілком, тому перерване можна закінчити під час наступного запуску. */
export async function refill(x: Refill): Promise<void> {
  await inTurn(async () => {
    await replica!.db.put('settings', x, 'pend');
    local.pend = x;
    await rebuild();
  });
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  await reloadAll();
  channel?.postMessage('again');
}
async function rebuild(): Promise<void> {
  const x = local.pend as Refill;
  replica = await replica!.reset();
  for (const b of x.blobs) await replica.addBlob(b);
  for (const r of x.records) await replica.write(r.e, r.id, r.f);
  for (const c of x.mine) await replica.write(c.e, c.id, { [c.k]: c.v }, { by: x.next.person });
  const db = replica.db;
  for (const k of ['read', 'saved']) {
    delete local[k];
    await db.delete('settings', k);
  }
  for (const [k, v] of [['guest', x.next], ['me', x.next.person]] as const) {
    local[k] = v;
    await db.put('settings', v, k);
  }
  delete local.pend;
  await db.delete('settings', 'pend');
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
/** Приймає новий ключ бази. Інші вкладки перезавантажуються: вони ще шифрували б старим. */
export async function adopt(keys: VaultKeys, v: VaultFile): Promise<void> {
  const text = new TextDecoder().decode(serializeVault(v));
  await inTurn(() => replica!.rekey(keys, 'vault', text));
  vault = v;
  local.vault = text;
  emit();
  channel?.postMessage('again');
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
export function save(e: Entity, id: string, f: Fields, seen?: Versions, by = me()?.id): Promise<void> {
  if (!canEdit(id)) return Promise.reject(new Error('no access'));
  return inTurn(async () => {
    const now = versions(get(e, id));
    const basedOn = Object.fromEntries(Object.keys(f).map((k) => [k, (seen ?? now)[k] ?? now[k]]).filter(([, v]) => v));
    await replica!.write(e, id, f, { basedOn, by });
    await refresh(e, id);
  });
}
export const remove = (r: Rec): Promise<void> => guest() ? Promise.reject(new Error('no access')) : inTurn(async () => {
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

export const rawBlob = (name: string): Promise<Bytes | null> => replica!.getBlob(name);
export const allBlobs = () => replica!.db.getAll('blobs');
export const attach = async (bytes: Bytes): Promise<string> => (await replica!.addBlob(bytes)).name;

const urls = new Map<string, string>();
export const getBlob = async (name: string): Promise<Blob | null> => {
  const bytes = await replica!.getBlob(name);
  return bytes && new Blob([bytes], { type: 'image/jpeg' });
};
export async function blobUrl(name: string, type = 'image/jpeg'): Promise<string | null> {
  if (urls.has(name)) return urls.get(name)!;
  const bytes = await replica!.getBlob(name);
  if (!bytes) return null;
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  urls.set(name, url);
  return url;
}

/** Частина фото в частках від його ширини й висоти. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const WHOLE: Area = { x: 0, y: 0, w: 1, h: 1 };

const draw = (img: ImageBitmap, max: number, a: Area, square = false): HTMLCanvasElement => {
  const [aw, ah] = [Math.max(1, a.w * img.width), Math.max(1, a.h * img.height)];
  const side = Math.min(aw, ah);
  const [sw, sh] = square ? [side, side] : [aw, ah];
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // прозоре тло в JPEG стало б чорним
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, a.x * img.width + (aw - sw) / 2, a.y * img.height + (ah - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return c;
};

/** Захист від стеження (LibreWolf, Tor) підміняє пікселі canvas смугами, і без цієї перевірки вони потрапили б у базу. */
export class CanvasBlocked extends Error {}
function checkCanvas(): void {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 3 ? '#fff' : '#000';
    g.fillRect(i % 8, i >> 3, 1, 1);
  }
  const d = g.getImageData(0, 0, 8, 8).data;
  // Легкий шум інших браузерів на фото непомітний, тому порівнюємо з запасом.
  for (let i = 0; i < 64; i++) if (Math.abs(d[i * 4] - (i % 3 ? 255 : 0)) > 16) throw new CanvasBlocked();
}

/** Вирізає вибрану область, зменшує її до 1600 точок, щоб файл бази лишався помірним, і робить мініатюру. */
export async function addPhoto(file: Blob, area = WHOLE): Promise<Photo> {
  checkCanvas();
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const big = draw(img, 1600, area);
  const small = draw(img, 120, area, true);
  img.close();
  const blob = await new Promise<Blob>((ok, no) => big.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.82));
  const { name } = await replica!.addBlob(new Uint8Array(await blob.arrayBuffer()));
  return { n: name, t: small.toDataURL('image/jpeg', 0.7) };
}

/** Файл їде в базі разом із записами, тому розмір обмежено, МБ. */
export const MAX_FILE = 20;
export async function addFile(file: File): Promise<Attached> {
  const { name } = await replica!.addBlob(new Uint8Array(await file.arrayBuffer()));
  return { n: name, name: file.name, type: file.type, size: file.size };
}

// ---- номери

export const org = (): Fields => get('org', ORG)?.f ?? {};
export const codeRule = (e: Coded): CodeRule => org()[`code.${e}`] ?? CODES[e];
export const freeNumber = (e: Coded, mark = '', except = ''): string => nextNumber(codeRule(e), mark, every(e).filter((r) => r.id !== except).map((r) => r.f.num ?? ''), wall());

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

export async function makeFile(parts?: () => Promise<Bytes[]>): Promise<{ bytes: Bytes; name: string; saved: Saved }> {
  await settled();
  const { bytes, hash, seq, createdAt } = await writeBackup(replica!, vault!, parts);
  const name = `lims-${wall(createdAt).toISOString().slice(0, 16).replace('T', '-').replace(':', '')}.prtb`;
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

