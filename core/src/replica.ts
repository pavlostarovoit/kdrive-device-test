import { sha256, toHex, type Bytes } from './bytes.ts';
import { canonical, type Json } from './canonical.ts';
import { assertTarget, chainNext, chainStart, DELETED, encodeChange, parseChange, type Change, type Seen } from './change.ts';
import { openDb, STORES, transact, type BlobRow, type Db, type PeerRow, type Self, type WriteTx } from './db.ts';
import { CoreError } from './errors.ts';
import { HLC_ZERO, hlcNext, hlcTime } from './hlc.ts';
import { byAge, inConflict, mergeChange, seenOf, viewField, winner, type FieldView } from './merge.ts';
import { contiguousEnd } from './ranges.ts';
import { blobName, type VaultKeys } from './vault.ts';

export interface EntityView {
  entity: string;
  id: string;
  fields: { [field: string]: FieldView };
  deleted: boolean;
  /** Вилучення суперечить незалежній правці або відновленню. Рішення: remove() чи restore(). */
  deletionConflict: boolean;
}

export interface WriteOptions {
  /** Версія поля, яку бачив користувач (FieldView.version), для кожного поля окремо. */
  basedOn?: { [field: string]: Seen };
  /** Людина, яка вносить зміну. */
  by?: string;
}

const covers = (deletion: Change, edit: Change): boolean =>
  edit.device === deletion.device ? edit.seq < deletion.seq : (deletion.context?.[edit.device] ?? 0) >= edit.seq;

const freshSelf = (keys: VaultKeys, device: string): Self => ({
  device,
  keys,
  seq: 0,
  head: chainStart(keys.vaultId, device),
  clock: HLC_ZERO,
  packetNumber: 0,
  packetHash: null,
  voids: [],
  journaledTo: 0,
  snapshotNumber: 0,
  snapshotAt: 0,
  revision: 1,
  snapshotRevision: 0,
});

/** Локальна копія бази на одному пристрої. Працює і на сторінці, і в service worker. */
export class Replica {
  private constructor(
    readonly db: Db,
    private current: VaultKeys,
    readonly device: string,
    readonly now: () => number,
  ) {}

  get keys(): VaultKeys {
    return this.current;
  }

  /** Новий ключ шифрування того самого сховища. `vault` записується тією самою транзакцією: окремо вони не відкрили б файл. */
  async rekey(keys: VaultKeys, setting: string, vault: string): Promise<void> {
    if (keys.vaultId !== this.keys.vaultId) throw new CoreError('wrong-vault', 'keys belong to another vault');
    const tx = this.db.transaction(['self', 'settings'], 'readwrite', { durability: 'strict' });
    const self = (await tx.objectStore('self').get('self'))!;
    await Promise.all([tx.objectStore('self').put({ ...self, keys }, 'self'), tx.objectStore('settings').put(vault, setting), tx.done]);
    this.current = keys;
  }

  /**
   * Відкриває локальну базу. Без `keys` — лише вже ініціалізовану; повертає null, якщо її немає.
   * Нова база завжди отримує новий id пристрою: повторне використання id розгалузило б журнал.
   */
  static async open(dbName: string, keys: VaultKeys, options?: { now?: () => number }): Promise<Replica>;
  static async open(dbName: string, keys?: undefined, options?: { now?: () => number }): Promise<Replica | null>;
  static async open(dbName: string, keys?: VaultKeys, options: { now?: () => number } = {}): Promise<Replica | null> {
    const db = await openDb(dbName);
    try {
      const self = await transact(db, async (tx) => {
        const store = tx.objectStore('self');
        const existing = await store.get('self');
        if (existing || !keys) return existing;
        const fresh = freshSelf(keys, crypto.randomUUID());
        await store.put(fresh, 'self');
        return fresh;
      });
      if (self && keys && keys.vaultId !== self.keys.vaultId) {
        throw new CoreError('wrong-vault', 'local database belongs to another vault');
      }
      if (self) return new Replica(db, self.keys, self.device, options.now ?? Date.now);
      db.close();
      return null;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  /**
   * Стирає всі записи, історію й вкладення та починає новий журнал від імені нового пристрою.
   * Одна транзакція: після збою лишається або стара база, або порожня.
   */
  async reset(): Promise<Replica> {
    const device = crypto.randomUUID();
    await transact(this.db, async (tx) => {
      const self = (await tx.objectStore('self').get('self'))!;
      for (const name of STORES) await tx.objectStore(name).clear();
      await tx.objectStore('self').put(freshSelf(self.keys, device), 'self');
    });
    return new Replica(this.db, this.keys, device, this.now);
  }

  close(): void {
    this.db.close();
  }

  /**
   * Записує поля однією транзакцією. Незмінені значення пропускаються.
   * З `basedOn` чужа зміна, що надійшла під час редагування, дає конфлікт, а не зникає непомітно.
   */
  async write(entity: string, id: string, fields: { [field: string]: Json }, options: WriteOptions = {}): Promise<Change[]> {
    for (const field of Object.keys(fields)) {
      assertTarget(entity, id, field);
      if (field.startsWith('_')) throw new CoreError('invalid', `reserved field: ${field}`);
    }
    return transact(this.db, async (tx) => {
      const deletion = await tx.objectStore('registers').get([entity, id, DELETED]);
      if (deletion && winner(deletion.heads)?.value === true) throw new CoreError('deleted', 'entity is deleted');
      const out: Change[] = [];
      for (const [field, value] of Object.entries(fields)) {
        const heads = (await tx.objectStore('registers').get([entity, id, field]))?.heads ?? [];
        const basedOn = options.basedOn?.[field];
        const conflict = inConflict(heads);
        if (conflict && !basedOn) throw new CoreError('conflict', `field ${field} is in conflict`);
        if (!conflict && heads.length && canonical(winner(heads)!.value) === canonical(value)) continue;
        out.push(await this.append(tx, { entity, id, field, value, seen: basedOn ?? seenOf(heads), by: options.by }));
      }
      return out;
    });
  }

  remove(entity: string, id: string, options: { by?: string } = {}): Promise<Change> {
    return this.setDeleted(entity, id, true, options.by);
  }

  restore(entity: string, id: string, options: { by?: string } = {}): Promise<Change> {
    return this.setDeleted(entity, id, false, options.by);
  }

  private setDeleted(entity: string, id: string, value: boolean, by?: string): Promise<Change> {
    assertTarget(entity, id, DELETED);
    return transact(this.db, async (tx) => {
      const heads = (await tx.objectStore('registers').get([entity, id, DELETED]))?.heads ?? [];
      const context: Seen = {};
      for (const peer of await tx.objectStore('peers').getAll()) {
        const end = contiguousEnd(peer.ranges);
        if (end) context[peer.device] = end;
      }
      return this.append(tx, { entity, id, field: DELETED, value, seen: seenOf(heads), context, by });
    });
  }

  private async append(
    tx: WriteTx,
    draft: Pick<Change, 'entity' | 'id' | 'field' | 'value' | 'seen' | 'context' | 'by'>,
  ): Promise<Change> {
    const self = (await tx.objectStore('self').get('self'))!;
    const now = this.now();
    self.clock = hlcNext(self.clock, now);
    self.seq += 1;
    self.revision += 1;
    // Власні зміни замінюються за номером, тому запис про себе в seen зайвий.
    const { [self.device]: _own, ...seen } = draft.seen;
    const line = encodeChange({
      device: self.device,
      seq: self.seq,
      hlc: self.clock,
      ...(hlcTime(self.clock) !== now && { at: now }),
      entity: draft.entity,
      id: draft.id,
      field: draft.field,
      value: draft.value,
      seen,
      ...(draft.context && { context: draft.context }),
      ...(draft.by && { by: draft.by }),
    });
    const change = parseChange(line);
    const prev = self.head;
    self.head = chainNext(prev, line);
    await tx.objectStore('self').put(self, 'self');
    await this.store(tx, [{ change, line, prev, hash: self.head }]);
    return change;
  }

  /** @internal Записує перевірені зміни в журнал і оновлює стан їхніх полів. */
  async store(tx: WriteTx, items: { change: Change; line: string; prev: string; hash: string }[]): Promise<void> {
    const log = tx.objectStore('log');
    const registers = tx.objectStore('registers');
    const byField = new Map<string, Change[]>();
    for (const { change, line, prev, hash } of items) {
      const { device, seq, entity, id, field } = change;
      void log.put({ device, seq, prev, hash, line, entity, id, field });
      const key = `${entity} ${id} ${field}`;
      const list = byField.get(key);
      if (list) list.push(change);
      else byField.set(key, [change]);
    }
    await Promise.all(
      [...byField.values()].map(async (changes) => {
        const { entity, id, field } = changes[0]!;
        const before = (await registers.get([entity, id, field]))?.heads ?? [];
        const heads = changes.reduce(mergeChange, before);
        if (heads !== before) await registers.put({ entity, id, field, heads, ...(inConflict(heads) && { conflict: 1 as const }) });
      }),
    );
  }

  async get(entity: string, id: string): Promise<EntityView | null> {
    return (await this.load(IDBKeyRange.bound([entity, id], [entity, id, []])))[0] ?? null;
  }

  /** Усі сутності виду; вилучені — лише з `deleted: true`. */
  async list(entity: string, options: { deleted?: boolean } = {}): Promise<EntityView[]> {
    const all = await this.load(IDBKeyRange.bound([entity], [entity, []]));
    return all.filter((e) => options.deleted || !e.deleted);
  }

  private async load(range: IDBKeyRange): Promise<EntityView[]> {
    const views = new Map<string, EntityView>();
    for (const row of await this.db.getAll('registers', range)) {
      let view = views.get(row.id);
      if (!view) {
        view = { entity: row.entity, id: row.id, fields: {}, deleted: false, deletionConflict: false };
        views.set(row.id, view);
      }
      view.fields[row.field] = viewField(row.heads);
    }
    for (const view of views.values()) {
      const mark = view.fields[DELETED];
      delete view.fields[DELETED];
      view.deletionConflict = mark?.conflict ?? false;
      if (mark?.value !== true) continue;
      view.deleted = true;
      view.deletionConflict ||= Object.values(view.fields).some((f) => f.heads.some((h) => !covers(mark.change, h)));
    }
    return [...views.values()];
  }

  /** Історія поля або всієї сутності, від найпізнішої зміни. */
  async history(entity: string, id: string, field?: string): Promise<Change[]> {
    const range = field === undefined ? IDBKeyRange.bound([entity, id], [entity, id, []]) : IDBKeyRange.only([entity, id, field]);
    return (await this.db.getAllFromIndex('log', 'target', range)).map((row) => parseChange(row.line)).sort(byAge);
  }

  /** Усе, що потребує рішення людини. */
  async conflicts(): Promise<{ fields: { entity: string; id: string; field: string; view: FieldView }[]; deletions: EntityView[] }> {
    const fields = (await this.db.getAllFromIndex('registers', 'conflict')).map(({ entity, id, field, heads }) => ({
      entity,
      id,
      field,
      view: viewField(heads),
    }));
    const deletions: EntityView[] = [];
    for (const { entity, id } of await this.db.getAllFromIndex('registers', 'field', DELETED)) {
      const view = await this.get(entity, id);
      if (view?.deletionConflict) deletions.push(view);
    }
    return { fields: fields.filter((f) => f.field !== DELETED), deletions };
  }

  /** Зберігає фото. `hash` записується у поле сутності «вкладення» звичайною зміною. */
  async addBlob(bytes: Bytes): Promise<{ hash: string; name: string }> {
    const digest = sha256(bytes);
    const name = await blobName(this.keys, digest);
    const row: BlobRow = { name, hash: toHex(digest), size: bytes.length, own: true, addedAt: this.now(), inFolder: false };
    await transact(this.db, (tx) => this.storeBlob(tx, row, bytes));
    return { hash: row.hash, name };
  }

  /** @internal */
  async storeBlob(tx: WriteTx, row: BlobRow, bytes: Bytes): Promise<boolean> {
    if (await tx.objectStore('blobs').get(row.name)) return false;
    await tx.objectStore('blobs').put(row);
    await tx.objectStore('blobData').put(bytes, row.name);
    await this.touch(tx);
    return true;
  }

  /** Вміст фото або null, якщо його ще не отримано. */
  async getBlob(name: string): Promise<Bytes | null> {
    return (await this.db.get('blobData', name)) ?? null;
  }

  /** @internal Є що підтвердити в наступному знімку. */
  async touch(tx: WriteTx): Promise<void> {
    const self = (await tx.objectStore('self').get('self'))!;
    self.revision += 1;
    await tx.objectStore('self').put(self, 'self');
  }

  /** @internal */
  async peer(tx: WriteTx, device: string): Promise<PeerRow> {
    return (
      (await tx.objectStore('peers').get(device)) ?? {
        device, ranges: [], packets: [], voids: [], lastPacketAt: 0, snapshotAt: 0, ackRanges: [], ackBlobs: [], ackAt: 0,
      }
    );
  }
}
