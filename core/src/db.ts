import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { Bytes } from './bytes.ts';
import type { Change } from './change.ts';
import type { Ranges } from './ranges.ts';
import type { VaultKeys } from './vault.ts';

/** Стан цього пристрою. Змінюється лише всередині транзакції. */
export interface Self {
  device: string;
  keys: VaultKeys;
  seq: number;
  head: string;
  clock: string;
  packetNumber: number;
  packetHash: string | null;
  voids: Ranges;
  /** Усі свої зміни до цього номера вже потрапили в журнал папки. */
  journaledTo: number;
  snapshotNumber: number;
  /** Час останнього перевіреного знімка. */
  snapshotAt: number;
  /** Лічильник того, що ми підтверджуємо в знімку; snapshotRevision — уже записане. */
  revision: number;
  snapshotRevision: number;
}

export interface LogRow {
  device: string;
  seq: number;
  /** Хеш попередньої зміни; потрібен, коли її самої ще немає. */
  prev: string;
  hash: string;
  line: string;
  entity: string;
  id: string;
  field: string;
}

export interface RegisterRow {
  entity: string;
  id: string;
  field: string;
  heads: Change[];
  /** Присутнє лише в конфлікті, тому індекс містить тільки конфліктні поля. */
  conflict?: 1;
}

export type PacketState = 'built' | 'sent' | 'verified' | 'void' | 'lost';

export interface OutPacket {
  number: number;
  type: 'journal' | 'exchange';
  path: string;
  hash: string;
  ranges: Ranges;
  blobs: string[];
  state: PacketState;
  createdAt: number;
  /** Лише в журналі, доки файл не записано й не перевірено. */
  bytes?: Bytes;
}

/** Інший пристрій: що маємо від нього і що він підтвердив. */
export interface PeerRow {
  device: string;
  ranges: Ranges;
  packets: Ranges;
  voids: Ranges;
  lastPacketAt: number;
  /** Найновіший отриманий знімок. */
  snapshotAt: number;
  /** Квитанція на наші зміни та фото. */
  ackRanges: Ranges;
  ackBlobs: string[];
  ackAt: number;
}

export interface BlobRow {
  name: string;
  hash: string;
  size: number;
  own: boolean;
  addedAt: number;
  /** Файл є у спільній папці й прочитаний назад. */
  inFolder: boolean;
}

export interface Schema extends DBSchema {
  self: { key: 'self'; value: Self };
  log: { key: [string, number]; value: LogRow; indexes: { target: [string, string, string] } };
  registers: {
    key: [string, string, string];
    value: RegisterRow;
    indexes: { conflict: number; field: string };
  };
  outbox: { key: number; value: OutPacket };
  peers: { key: string; value: PeerRow };
  inbox: { key: [string, number]; value: { device: string; number: number; hash: string; prev: string | null } };
  blobs: { key: string; value: BlobRow };
  blobData: { key: string; value: Bytes };
  /** Прочитані файли папки: незмінні вдруге не читаються, знімки порівнюються за хешем. */
  files: { key: string; value: string };
  settings: { key: string; value: unknown };
}

export type Db = IDBPDatabase<Schema>;
export const STORES = ['self', 'log', 'registers', 'outbox', 'peers', 'inbox', 'blobs', 'blobData', 'files'] as const;
export type WriteTx = IDBPTransaction<Schema, typeof STORES, 'readwrite'>;

export const openDb = (name: string): Promise<Db> =>
  openDB<Schema>(name, 1, {
    upgrade(db) {
      db.createObjectStore('self');
      db.createObjectStore('log', { keyPath: ['device', 'seq'] }).createIndex('target', ['entity', 'id', 'field']);
      const registers = db.createObjectStore('registers', { keyPath: ['entity', 'id', 'field'] });
      registers.createIndex('conflict', 'conflict');
      registers.createIndex('field', 'field');
      db.createObjectStore('outbox', { keyPath: 'number' });
      db.createObjectStore('peers', { keyPath: 'device' });
      db.createObjectStore('inbox', { keyPath: ['device', 'number'] });
      db.createObjectStore('blobs', { keyPath: 'name' });
      db.createObjectStore('blobData');
      db.createObjectStore('files');
      db.createObjectStore('settings');
    },
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
    },
  });

/** Транзакція, яка скасовується повністю, якщо `work` завершується помилкою. */
export async function transact<T>(db: Db, work: (tx: WriteTx) => Promise<T>): Promise<T> {
  // strict: завершення означає, що дані на диску; iOS може вбити застосунок одразу після вводу.
  const tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
  try {
    const result = await work(tx);
    await tx.done;
    return result;
  } catch (error) {
    tx.done.catch(() => {});
    try {
      tx.abort();
    } catch {
      // транзакцію вже скасував браузер
    }
    throw error;
  }
}
