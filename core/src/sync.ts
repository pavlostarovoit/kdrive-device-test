import { sha256, toHex, type Bytes } from './bytes.ts';
import { transact } from './db.ts';
import { writeVerified, type FolderStorage } from './folder.ts';
import { importFile, type ImportResult } from './importer.ts';
import { buildPacket, buildSnapshot, markPacket } from './outbox.ts';
import { encodeBlob } from './packet.ts';
import { BLOBS, blobPath, describePath, DEVICES, EXCHANGE, SNAPSHOTS, snapshotPath } from './paths.ts';
import { contains, gaps, last, subtract, type Ranges } from './ranges.ts';
import type { Replica } from './replica.ts';

/** Відхилений файл; `covered` — той самий пакет уже отримано з іншого файлу, втрати немає. */
export type Rejected = Extract<ImportResult, { ok: false }> & { covered: boolean };

export interface SyncReport {
  imported: Extract<ImportResult, { ok: true }>[];
  rejected: Rejected[];
  written: string[];
  /** Чому запис не завершено (немає мережі, дозволу, місця). Дані лишаються в черзі. */
  writeError?: unknown;
  /** Чому не вдалося прочитати частину папки. */
  readErrors: { path: string; error: unknown }[];
}

/** Прямий доступ до папки: ноутбук і, якщо пристрій дозволяє, Android. */
export class DirectSync {
  private running: Promise<SyncReport> | null = null;

  constructor(
    private readonly replica: Replica,
    private readonly folder: FolderStorage,
    private readonly options: { snapshotMaxAgeMs?: number } = {},
  ) {}

  /** Читає нове, записує своє, оновлює знімок. Паралельні виклики отримують один результат. */
  sync(): Promise<SyncReport> {
    // Сторінка й service worker не мають синхронізувати ту саму базу одночасно.
    const locks = globalThis.navigator?.locks as LockManager | undefined;
    const run = async () => this.run();
    this.running ??= (locks ? locks.request(`protocols-sync-${this.replica.device}`, run) : run()).finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = { imported: [], rejected: [], written: [], readErrors: [] };
    await this.pull(report);
    try {
      await this.push(report);
    } catch (error) {
      report.writeError = error;
    }
    return report;
  }

  private async pull(report: SyncReport): Promise<void> {
    const attempt = async <T>(path: string, work: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await work();
      } catch (error) {
        report.readErrors.push({ path, error });
        return undefined;
      }
    };
    const files = async (dir: string) =>
      ((await attempt(dir, () => this.folder.list(dir))) ?? []).filter((e) => e.kind === 'file').map((e) => `${dir}/${e.name}`);

    const devices = ((await attempt(DEVICES, () => this.folder.list(DEVICES))) ?? []).filter((e) => e.kind === 'directory');
    const paths: string[] = [];
    for (const { name } of devices) paths.push(...(await files(`${DEVICES}/${name}`)));
    paths.push(...(await files(EXCHANGE)), ...(await files(SNAPSHOTS)), ...(await files(BLOBS)));

    const seen = new Set(await this.replica.db.getAllKeys('files'));
    for (const path of paths) {
      const snapshot = path.startsWith(`${SNAPSHOTS}/`);
      if (path === snapshotPath(this.replica.device) || (!snapshot && seen.has(path)) || !/\.(chg|bin)$/.test(path)) continue;
      const bytes = await attempt(path, () => this.folder.read(path));
      if (!bytes) continue;
      const hash = toHex(sha256(bytes));
      if (snapshot && (await this.replica.db.get('files', path)) === hash) continue;
      const result = await importFile(this.replica, path, bytes);
      if (result.ok) {
        report.imported.push(result);
        await this.replica.db.put('files', hash, path);
      } else {
        report.rejected.push({ ...result, covered: false }); // спробуємо знову: файл міг ще завантажуватися
      }
    }
    for (const item of report.rejected) {
      const id = describePath(item.name);
      if (!id) continue;
      const { db, device } = this.replica;
      item.covered =
        id.device === device
          ? (await db.get('outbox', id.number))?.state === 'lost'
          : !!(await db.get('inbox', [id.device, id.number])) || contains((await db.get('peers', id.device))?.voids ?? [], id.number);
    }
  }

  private async push(report: SyncReport): Promise<void> {
    const { replica, folder } = this;
    const put = async (path: string, bytes: Bytes) => {
      const at = await writeVerified(folder, path, bytes);
      await replica.db.put('files', toHex(sha256(bytes)), at);
      report.written.push(at);
      return at;
    };
    // Фото записуються перед змінами, що на них посилаються.
    for (const row of await replica.db.getAll('blobs')) {
      if (row.inFolder) continue;
      const path = blobPath(row.name);
      // Автором файлу могла стати інша копія пристрою; вміст визначається іменем, тож він той самий.
      const existing = await folder.read(path);
      const ready = existing && (await importFile(replica, path, existing)).ok;
      if (!ready) await put(path, await encodeBlob(replica.keys, row.name, (await replica.getBlob(row.name))!));
      await transact(replica.db, async (tx) => {
        await tx.objectStore('blobs').put({ ...row, inFolder: true });
      });
    }
    await buildPacket(replica, 'journal');
    for (const record of await replica.db.getAll('outbox')) {
      if (record.type !== 'journal' || record.state !== 'built') continue;
      const at = await put(record.path, record.bytes!);
      await markPacket(replica, record.number, 'verified', at);
    }
    const snapshot = await buildSnapshot(replica, this.options.snapshotMaxAgeMs ?? 12 * 3_600_000);
    if (snapshot) {
      await put(snapshotPath(replica.device), snapshot.bytes);
      await transact(replica.db, async (tx) => {
        const self = (await tx.objectStore('self').get('self'))!;
        self.snapshotRevision = Math.max(self.snapshotRevision, snapshot.revision);
        self.snapshotAt = snapshot.createdAt;
        await tx.objectStore('self').put(self, 'self');
      });
    }
  }

  /**
   * Готує повторну передачу своїх файлів, яких у папці немає або які пошкоджено. Запускається вручну:
   * перелік папки на Android може тимчасово здаватися порожнім. Записує їх наступний sync().
   */
  async requeueMissing(): Promise<number> {
    let missing = 0;
    const intact = async (path: string, hash?: string) => {
      const bytes = await this.folder.read(path);
      if (!bytes) return false;
      return hash ? toHex(sha256(bytes)) === hash : (await importFile(this.replica, path, bytes)).ok;
    };
    for (const record of await this.replica.db.getAll('outbox')) {
      if (record.type !== 'journal' || record.state !== 'verified' || (await intact(record.path, record.hash))) continue;
      await markPacket(this.replica, record.number, 'lost');
      missing += 1;
    }
    for (const row of await this.replica.db.getAll('blobs')) {
      if (!row.inFolder || (await intact(blobPath(row.name)))) continue;
      await transact(this.replica.db, async (tx) => {
        await tx.objectStore('blobs').put({ ...row, inFolder: false });
      });
      missing += 1;
    }
    await transact(this.replica.db, (tx) => this.replica.touch(tx)); // і знімок теж записати знову
    return missing;
  }
}

/** Обмін файлами: iPhone та пристрої без прямого доступу до папки. */
export class FileExchange {
  constructor(private readonly replica: Replica) {}

  /** Накопичувальний пакет для меню «Поділитися». null — передавати нічого. */
  async export(): Promise<{ number: number; path: string; fileName: string; bytes: Bytes } | null> {
    const built = await buildPacket(this.replica, 'exchange');
    if (!built) return null;
    const { number, path } = built.record;
    return { number, path, fileName: path.slice(path.lastIndexOf('/') + 1), bytes: built.bytes };
  }

  /** Меню «Поділитися» завершилося успішно: стан 1. */
  sent(number: number): Promise<void> {
    return markPacket(this.replica, number, 'sent');
  }

  /** Користувач скасував меню: стан лишається 0, номер позначається як невикористаний. */
  cancelled(number: number): Promise<void> {
    return markPacket(this.replica, number, 'void');
  }

  /** Самоперевірка: файл, вибраний у kDrive, порівнюється з усіма своїми пакетами. null — це не наш пакет. */
  async verify(bytes: Bytes): Promise<number | null> {
    const hash = toHex(sha256(bytes));
    const record = (await this.replica.db.getAll('outbox')).find((p) => p.hash === hash);
    if (!record) return null;
    await markPacket(this.replica, record.number, 'verified');
    return record.number;
  }

  /** Імпорт вибраних файлів: знімків, пакетів або фото. */
  async import(files: { name: string; bytes: Bytes }[]): Promise<ImportResult[]> {
    const out: ImportResult[] = [];
    for (const { name, bytes } of files) out.push(await importFile(this.replica, name, bytes));
    return out;
  }
}

export interface PeerStatus {
  device: string;
  lastPacketAt: number;
  lastPacket: number;
  snapshotAt: number;
  /** Останнє підтвердження наших змін. */
  ackAt: number;
  /** Номери пакетів, які не надійшли й не були скасовані. */
  missingPackets: Ranges;
  /** Номери змін, яких бракує. Порожньо за наявних missingPackets — зміни прийшли іншим шляхом. */
  missingChanges: Ranges;
}

/** Дані для панелі «Пристрої». */
export async function peerStatus(replica: Replica): Promise<PeerStatus[]> {
  return (await replica.db.getAll('peers')).map((p) => ({
    device: p.device,
    lastPacketAt: p.lastPacketAt,
    lastPacket: last(p.packets),
    snapshotAt: p.snapshotAt,
    ackAt: p.ackAt,
    missingPackets: subtract(gaps(p.packets), p.voids),
    missingChanges: gaps(p.ranges),
  }));
}
