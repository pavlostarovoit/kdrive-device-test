/**
 * Доступ до окремих записів.
 *
 * Людина, якій надали доступ, має власну невелику базу з власним паролем: у ній лише надані записи й те, що до них
 * прив'язано. Такі бази вкладено у спільний файл бази, і введений пароль визначає, що відкриється. У браузер людини
 * потрапляє лише її частина; решта спільного файлу зашифрована ключем, якого в людини немає.
 *
 * Власник готує частину з поточними значеннями записів (`dir: 'out'`). Людина повертає лише змінені поля (`dir: 'back'`),
 * а база власника приймає їх тільки для записів, які дозволено редагувати.
 */
import {
  backupParts, blobName, CoreError, createSharedVault, decodeFile, encodeBlob, keysOf, openContent, packBackup, parseVault, readBackup, resetPassword, sealContent, serializeVault, unlockVault,
  type Bytes, type VaultFile, type VaultKeys,
} from '../../core/src/index.ts';
import { fromHex, sha256 } from '../../core/src/bytes.ts';
import { canonical } from '../../core/src/canonical.ts';
import { all, allBlobs, attach, find, get, getLocal, guest, org, rawBlob, refill, save, setLocal, setVault, theVault, type GuestState, type Mode, type Rec } from './store.ts';
import { deepParts, drawsOf, drawState, itemState, links, protoParts, protosOf, usesOf, titleOf } from './domain.ts';
import { isKind, ORG, type Entity, type Fields } from './model.ts';
import { snapshot } from './used.tsx';
import { addPerson } from './person.tsx';
import { wall } from './time.ts';

const PKG = 'guest.pkg';
const FORMAT = 'lims-guest/1';
interface Out {
  format: string;
  dir: 'out';
  person: string;
  at: number;
  rights: Record<string, Mode>;
  states: GuestState['states'];
  records: { e: Entity; id: string; f: Fields }[];
}
interface Change {
  e: Entity;
  id: string;
  k: string;
  v: any;
  /** Значення, яке людина отримала й змінила. */
  was: any;
}
interface Back {
  format: string;
  dir: 'back';
  person: string;
  at: number;
  changes: Change[];
}
/** Зміна, якій у базі власника вже суперечить інша. */
export interface Clash extends Change {
  by: string;
}
export interface Share {
  m: Mode;
  /** Разом із протоколами про цей запис. */
  p?: boolean;
}

const same = (a: any, b: any): boolean => canonical(a ?? null) === canonical(b ?? null);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const HASH = /^[0-9a-f]{64}$/;

// ---- що видно людині

export const guests = (): Rec[] => all('person').filter((p) => p.f.guest);
export const shareOf = (p: Rec, id: string): Share | null => (p.f[`share.${id}`] as Share) ?? null;
export const sharesOf = (p: Rec): { r: Rec; s: Share }[] =>
  Object.keys(p.f).filter((k) => k.startsWith('share.') && p.f[k]).map((k) => ({ r: find(k.slice(6)), s: p.f[k] as Share })).filter((x): x is { r: Rec; s: Share } => !!x.r && !x.r.deleted);

/** Надані записи й усе, що до них прив'язано. Прив'язане можна лише переглядати. */
export function scope(p: Rec): Map<string, Mode> {
  const out = new Map<string, Mode>();
  const see = (id: string) => { if (id && !out.has(id)) out.set(id, 'view'); };
  const deep = new Set<string>();
  /** Запис із тим, що в нього входить і до нього прив'язано. Прив'язане до прив'язаного вже не показуємо. */
  const inner = (r: Rec) => {
    see(r.id);
    if (deep.has(r.id)) return;
    deep.add(r.id);
    if (r.e === 'proto') {
      const own = find(r.f.item ?? '');
      if (own) inner(own);
      for (const x of protoParts(r.f)) { const y = find(x.id); if (y) inner(y); }
      const picked = Object.keys(r.f).filter((k) => k.startsWith('v.') && typeof r.f[k] === 'string').map((k) => find(r.f[k] as string)).filter((x) => x && isKind(x.e)).map((x) => x!.id);
      for (const id of [...usesOf(r.f), ...picked]) { const y = find(id); if (y) { see(id); drawsOf(y).forEach((d) => see(d.id)); } }
      return;
    }
    if (r.e === 'draw') return;
    for (const x of deepParts(r.f)) { const y = find(x.id); if (y) inner(y); }
    drawsOf(r).forEach((d) => see(d.id));
    if (r.e === 'item') links(r.f).forEach(see);
  };
  for (const { r, s } of sharesOf(p)) {
    const list = [r, ...(s.p ? protosOf(r.id).filter((x) => !x.deleted) : [])];
    for (const x of list) {
      inner(x);
      if (s.m === 'edit' || !out.has(x.id)) out.set(x.id, s.m);
    }
  }
  for (const id of [...out.keys()]) if (!find(id) || find(id)!.deleted) out.delete(id);
  return out;
}

/** Поля без посилань на записи, яких людина не отримає, і без відкладених відповідей про них. */
function clean(r: Rec, seen: Map<string, Mode>): Fields {
  // Ревізії одного креслення впізнаються за попередньою; якщо її не надано, то за найближчою з наданих.
  let prev = r.e === 'draw' ? r.f.prev as string | undefined : r.f.prev;
  if (r.e === 'draw') for (let i = 0; i < 99 && prev && !seen.has(prev); i++) prev = find(prev)?.f.prev;
  return Object.fromEntries(Object.entries({ ...r.f, prev: prev || undefined }).filter(([k, v]) => {
    if (v === undefined || k.startsWith('was.') || (k === 'prev' && r.e !== 'draw')) return false;
    if (k.startsWith('link.')) return seen.has(k.slice(5));
    if (k.startsWith('part.')) return !v?.i || seen.has(v.i);
    if (k === 'item') return !v || seen.has(v);
    return true;
  }));
}

// ---- файли

/** Замінює імена фото й файлів: у кожному сховищі той самий вміст має інше ім'я. */
function rename(v: any, names: Map<string, string>): any {
  if (typeof v === 'string') return HASH.test(v) ? names.get(v) ?? v : v;
  if (Array.isArray(v)) return v.map((x) => rename(x, names));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rename(x, names)]));
  return v;
}
function hashes(v: any, out: Set<string>): Set<string> {
  if (typeof v === 'string') { if (HASH.test(v)) out.add(v); } else if (v && typeof v === 'object') Object.values(v).forEach((x) => hashes(x, out));
  return out;
}
const stamp = (t: number) => wall(t).toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const pack = async (keys: VaultKeys, vault: VaultFile, body: Out | Back, blobs: { name: string; bytes: Bytes }[]): Promise<Bytes> => packBackup(vault, [
  { name: PKG, bytes: await sealContent(keys, { kind: 'exchange', text: JSON.stringify(body), tail: new Uint8Array() }) },
  ...(await Promise.all(blobs.map(async ({ name, bytes }) => ({ name: `${name}.bin`, bytes: await encodeBlob(keys, name, bytes) })))),
]);

const vaultOf = (p: Rec): VaultFile => parseVault(p.f.guest.vault);
const opens = async (vault: VaultFile, password: string): Promise<boolean> => {
  try {
    await unlockVault(vault, { password });
    return true;
  } catch {
    return false;
  }
};
/** Пароль визначає, що відкриється, тому двох однакових у базі бути не може. */
export async function passwordTaken(password: string, except?: string): Promise<boolean> {
  for (const v of [...(except === theVault().vaultId ? [] : [theVault()]), ...guests().filter((p) => p.id !== except).map(vaultOf)]) if (await opens(v, password)) return true;
  return false;
}
export async function addGuest(code: string, password: string): Promise<string> {
  const { vault, dataKey } = await createSharedVault(password);
  return addPerson(code, false, { guest: { vault: new TextDecoder().decode(serializeVault(vault)), key: dataKey } });
}
export async function setGuestPassword(p: Rec, password: string): Promise<void> {
  const vault = await resetPassword(vaultOf(p), p.f.guest.key, password);
  await save('person', p.id, { guest: { ...p.f.guest, vault: new TextDecoder().decode(serializeVault(vault)) } });
}

/** Частина людини: лише те, що їй надано. */
async function makePart(p: Rec): Promise<Bytes> {
  const vault = vaultOf(p);
  const keys = await keysOf(vault, p.f.guest.key);
  const seen = scope(p);
  const records: Out['records'] = [...seen.keys()].map((id) => find(id)!).map((r) => ({ e: r.e, id: r.id, f: clean(r, seen) }));
  // Довідники: лише ті типи, роботи й шаблони полів, про які йдеться в цих записах.
  const ids = new Set(JSON.stringify(records).match(UUID) ?? []);
  for (const e of ['type', 'work'] as const) for (const r of all(e)) if (ids.has(r.id)) records.push({ e, id: r.id, f: { name: r.f.name, ord: r.f.ord ?? null, icon: r.f.icon ?? null } });
  for (const r of all('tpl')) if (r.f.for && records.some((x) => isKind(x.e) && x.f.tpl === r.id)) records.push({ e: 'tpl', id: r.id, f: { ...r.f } });
  const { company, logo } = org();
  records.push({ e: 'person', id: p.id, f: { name: p.f.name, face: p.f.face ?? null } }, { e: 'org', id: ORG, f: { company: company ?? '', logo: logo ?? null } });

  const names = new Map<string, string>();
  const blobs: { name: string; bytes: Bytes }[] = [];
  for (const n of hashes(records, new Set())) {
    const bytes = await rawBlob(n);
    if (!bytes) continue;
    const name = await blobName(keys, sha256(bytes));
    names.set(n, name);
    blobs.push({ name, bytes });
  }
  const at = Date.now();
  const body: Out = { format: FORMAT, dir: 'out', person: p.id, at, rights: Object.fromEntries(seen), states: Object.fromEntries(records.filter((r) => r.e === 'item' || r.e === 'draw').map((r) => { const s = r.e === 'item' ? itemState(find(r.id)!) : drawState(find(r.id)!) ?? { text: '', tone: '' }; return [r.id, { text: s.text, tone: s.tone ?? '' }]; })), records: rename(records, names) };
  return pack(keys, vault, body, blobs);
}

const readPkg = async (keys: VaultKeys, bytes: Bytes): Promise<{ body: Out | Back; blobs: { name: string; bytes: Bytes }[] }> => {
  const { files } = readBackup(bytes);
  const pkg = files.find((f) => f.name === PKG);
  if (!pkg) throw new CoreError('invalid', 'not a shared file');
  let body: Out | Back;
  try {
    body = JSON.parse((await openContent(keys, pkg.bytes)).text);
  } catch (cause) {
    if (cause instanceof CoreError) throw cause;
    throw new CoreError('invalid', 'malformed shared file', { cause });
  }
  if (body.format !== FORMAT) throw new CoreError('unsupported-version', `shared file ${body.format}`);
  const blobs = [];
  for (const f of files) {
    if (f === pkg) continue;
    const d = await decodeFile(keys, f.bytes);
    if (d.type !== 'blob') throw new CoreError('invalid', 'unexpected part');
    const name = await blobName(keys, sha256(d.bytes));
    if (`${name}.bin` !== f.name) throw new CoreError('invalid', 'attachment has another name');
    blobs.push({ name, bytes: d.bytes });
  }
  return { body, blobs };
};
export const isShared = (bytes: Bytes): boolean => readBackup(bytes).files.some((f) => f.name === PKG);

// ---- пристрій людини

/** Поля, які людина змінила після отриманого файлу. */
export function myChanges(): Change[] {
  const g = guest();
  if (!g) return [];
  return Object.entries(g.rights).filter(([, m]) => m === 'edit').flatMap(([id]) => {
    const r = find(id);
    const base = g.base[id] ?? {};
    return r ? Object.keys(r.f).filter((k) => !same(r.f[k], base[k])).map((k) => ({ e: r.e, id, k, v: r.f[k] ?? null, was: base[k] ?? null })) : [];
  });
}
const mark = (c: Change) => `${c.id} ${c.k}`;
export const unsent = (): Change[] => myChanges().filter((c) => guest()!.sent[mark(c)] !== canonical(c.v));

/** Частини всіх людей для спільного файлу. Невдача з однією не заважає зберегти базу. */
export async function makeParts(): Promise<{ parts: Bytes[]; missed: string[] }> {
  const parts: Bytes[] = [];
  const missed: string[] = [];
  for (const p of guests()) {
    try {
      parts.push(await makePart(p));
    } catch {
      missed.push(p.f.name);
    }
  }
  return { parts, missed };
}
/** Чи є у файлі частини, які відкриваються паролями людей. */
export const hasParts = (bytes: Bytes): boolean => backupParts(readBackup(bytes)).length > 0;
/** Частина спільного файлу, до якої підходить пароль. */
export async function openPart(bytes: Bytes, password: string): Promise<{ keys: VaultKeys; bytes: Bytes } | null> {
  for (const part of backupParts(readBackup(bytes))) {
    try {
      return { keys: await unlockVault(readBackup(part).vault, { password }), bytes: part };
    } catch (e) {
      if (!(e instanceof CoreError) || e.code !== 'wrong-secret') throw e;
    }
  }
  return null;
}
/** Своя частина у файлі, який отримала людина. */
export function myPart(bytes: Bytes): Bytes {
  const id = theVault().vaultId;
  const part = [bytes, ...backupParts(readBackup(bytes))].find((b) => readBackup(b).vault.vaultId === id);
  if (!part) throw new CoreError('wrong-vault', 'no part for this person');
  return part;
}

/** Файл має бути від власника: файл зі змінами самої людини бази не містить. */
export async function checkGuestFile(keys: VaultKeys, bytes: Bytes): Promise<void> {
  if ((await readPkg(keys, bytes)).body.dir !== 'out') throw new CoreError('invalid', 'own file');
}
/** Приймає файл власника. База складається заново, тому від записів, доступ до яких забрали, нічого не лишається. */
export async function takeGuestFile(keys: VaultKeys, bytes: Bytes): Promise<number> {
  const { body, blobs } = await readPkg(keys, bytes);
  if (body.dir !== 'out') throw new CoreError('invalid', 'own file');
  const g = guest();
  if (g && body.at < g.at) throw new CoreError('conflict', 'older file');
  const next: GuestState = { person: body.person, at: body.at, rights: body.rights, states: body.states, base: Object.fromEntries(body.records.filter((r) => body.rights[r.id] === 'edit').map((r) => [r.id, structuredClone(r.f)])), sent: {} };
  const mine: Change[] = [];
  for (const c of g ? myChanges() : []) {
    const f = next.rights[c.id] === 'edit' ? next.base[c.id] : undefined;
    if (!f || same(f[c.k], c.v)) continue;
    const sent = g!.sent[mark(c)];
    // Переданий коментар власник видалив.
    if (sent !== undefined && c.k.startsWith('c.') && f[c.k] === null) continue;
    if (!same(f[c.k], c.was)) {
      // Передану зміну власник уже бачив і лишив своє значення.
      if (sent === canonical(c.v)) continue;
      // Непередану обидва змінили по-різному: вирішить власник, коли отримає її.
      if (c.was === null) delete f[c.k]; else f[c.k] = c.was;
    }
    if (sent !== undefined) next.sent[mark(c)] = sent;
    mine.push(c);
  }
  const used = hashes(mine.map((c) => c.v), new Set<string>());
  for (const n of used) if (!blobs.some((b) => b.name === n)) { const b = await rawBlob(n); if (b) blobs.push({ name: n, bytes: b }); }
  await refill({ records: body.records, mine, blobs: blobs.map((b) => b.bytes), next });
  await setVault(readBackup(bytes).vault);
  return body.records.filter((r) => isKind(r.e) || r.e === 'proto').length;
}

/** Файл для власника: лише змінені поля й нові фото. */
export async function makeBackFile(keys: VaultKeys): Promise<{ bytes: Bytes; name: string; sent: Record<string, string> }> {
  const g = guest()!;
  const changes = myChanges();
  const old = hashes(g.base, new Set());
  const blobs = [];
  for (const name of hashes(changes.map((c) => c.v), new Set())) {
    const bytes = old.has(name) ? null : await rawBlob(name);
    if (bytes) blobs.push({ name, bytes });
  }
  const at = Date.now();
  const name = get('person', g.person)?.f.name ?? '';
  return {
    bytes: await pack(keys, theVault(), { format: FORMAT, dir: 'back', person: g.person, at, changes }, blobs),
    name: `lims-${name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-zminy-${stamp(at)}.prtb`,
    sent: Object.fromEntries(changes.map((c) => [mark(c), canonical(c.v)])),
  };
}

// ---- пристрій власника

export const clashes = (): Clash[] => getLocal<Clash[]>('clash', []);
export const dropClash = (c: Clash): Promise<void> => setLocal('clash', clashes().filter((x) => !(x.id === c.id && x.k === c.k)));

const SAY = /^c\.[0-9a-f-]{36}$/;
const FIELD = /^[\p{L}\p{N}_.:-]{1,200}$/u;
/** Приймає зміни людини. Права перевіряє база власника, а не застосунок людини. */
export async function takeBackFile(bytes: Bytes): Promise<{ who: string; added: number; clash: number; refused: number }> {
  const id = readBackup(bytes).vault.vaultId;
  const p = guests().find((x) => vaultOf(x).vaultId === id);
  if (!p) throw new CoreError('wrong-vault', 'unknown shared vault');
  const keys = await keysOf(vaultOf(p), p.f.guest.key);
  const { body, blobs } = await readPkg(keys, bytes);
  if (body.dir !== 'back' || body.person !== p.id) throw new CoreError('invalid', 'file made for the person');
  const names = new Map<string, string>();
  for (const b of await allBlobs()) names.set(await blobName(keys, fromHex(b.hash)), b.name);
  const may = scope(p);
  /** Правки, які вже прийнято з попередніх файлів: повторно їх не розглядаємо, навіть якщо поле відтоді змінили. */
  const had = (p.f.back ?? {}) as Record<string, string>;
  const back: Record<string, string> = {};
  const ok: Change[] = [];
  let refused = 0;
  for (const c of body.changes) {
    const r = may.get(c.id) === 'edit' ? find(c.id) : null;
    // Підписати протокол можна лише від свого імені.
    const forged = /^sign\./.test(c.k) && c.v && c.v.by !== p.id;
    // Затверджений тут протокол людина могла правити, ще не знаючи про це.
    const closed = r?.e === 'proto' && !r.f.draft && ['approved', 'replaced', 'cancelled'].includes(r.f.state);
    const m = mark(c);
    // Коментар пишуть лише від свого імені, і чужого змінити не можна. Підписаного він не змінює, тому дозволений і до затвердженого протоколу.
    if (r && c.k.startsWith('c.') && had[m] !== canonical(c.v)) {
      const now = r.f[c.k];
      if (r.e !== c.e || !SAY.test(c.k) || (now && now.by !== p.id) || (c.v && (c.v.by !== p.id || typeof c.v.t !== 'string'))) refused += 1;
      // Видалений тут коментар не повертається.
      else if (now || c.was === null) { ok.push({ ...c, v: c.v && { t: c.v.t, by: p.id, name: p.f.name, at: +c.v.at || body.at, ...(c.v.ed ? { ed: +c.v.ed || body.at } : {}) } }); back[m] = canonical(c.v); }
      continue;
    }
    if (r && had[m] === canonical(c.v)) { back[m] = had[m]; continue; }
    if (!r || r.e !== c.e || !FIELD.test(c.k) || c.k.startsWith('_') || c.k === '__proto__' || c.k === 'prev' || forged || closed) refused += 1;
    else { ok.push(c); back[m] = canonical(c.v); }
  }
  const need = hashes(ok.map((c) => c.v), new Set());
  for (const b of blobs) if (need.has(b.name) && !names.has(b.name)) names.set(b.name, await attach(b.bytes));
  const put = new Map<string, Fields>();
  const clash: Clash[] = [];
  let added = 0;
  for (const x of ok) {
    const c = { ...x, v: rename(x.v, names), was: rename(x.was, names) };
    const now = find(c.id)!.f[c.k];
    if (same(now, c.v)) continue;
    // Опис прив'язаних записів база складає сама: у людини вони могли бути не всі.
    if (c.k === 'seen' && c.v) { put.set(c.id, { ...put.get(c.id), seen: 'now' }); continue; }
    if (c.k !== 'seen' && !SAY.test(c.k) && !same(now, c.was)) { clash.push({ ...c, by: p.id }); continue; }
    put.set(c.id, { ...put.get(c.id), [c.k]: c.v });
    added += 1;
  }
  for (const [rid, f] of put) {
    const r = find(rid)!;
    if (f.seen === 'now') f.seen = JSON.parse(JSON.stringify(snapshot({ ...r.f, ...f })));
    await save(r.e, rid, f, undefined, p.id);
  }
  // Затвердження нової редакції замінює попередню; у людини її може не бути.
  for (const [rid, f] of put) {
    const old = f.state === 'approved' && find(find(rid)!.f.prev ?? '');
    if (old && old.f.state !== 'cancelled') await save('proto', old.id, { state: 'replaced' }, undefined, p.id);
  }
  await save('person', p.id, { back });
  if (clash.length) await setLocal('clash', [...clashes().filter((x) => !clash.some((c) => c.id === x.id && c.k === x.k)), ...clash]);
  return { who: p.f.name, added, clash: clash.length, refused };
}
export const describeScope = (p: Rec): Rec[] => [...scope(p).keys()].map((id) => find(id)!).filter((r) => isKind(r.e) || r.e === 'proto').sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'uk', { numeric: true }));
/** Після передавання файлу власнику: ці правки більше не рахуються непереданими. */
export const wasSent = (sent: Record<string, string>): Promise<void> => setLocal('guest', { ...guest()!, sent });
