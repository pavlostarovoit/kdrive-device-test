import 'fake-indexeddb/auto';
import { createVault, DirectSync, FileExchange, Replica, type Bytes, type FolderStorage, type VaultKeys } from '../src/index.ts';

type Files = Map<string, Bytes>;

/** Локальна копія папки kDrive з імітацією збоїв. */
export class MemoryFolder implements FolderStorage {
  readonly files: Files = new Map();
  /** Змінене тут, але ще не вивантажене. */
  readonly written = new Set<string>();
  offline = false;
  /** Скільки наступних записів обірвати посередині. */
  truncateWrites = 0;

  private check() {
    if (this.offline) throw new DOMException('folder is unavailable', 'NotFoundError');
  }

  async list(dir: string) {
    this.check();
    const out = new Map<string, 'file' | 'directory'>();
    for (const path of this.files.keys()) {
      const prefix = dir && `${dir}/`;
      if (!path.startsWith(prefix)) continue;
      const [name, ...rest] = path.slice(prefix.length).split('/');
      out.set(name!, rest.length ? 'directory' : 'file');
    }
    return [...out].map(([name, kind]) => ({ name, kind }));
  }

  async read(path: string) {
    this.check();
    return this.files.get(path)?.slice() ?? null;
  }

  async write(path: string, bytes: Bytes) {
    this.check();
    this.written.add(path);
    if (this.truncateWrites > 0) {
      this.truncateWrites -= 1;
      this.files.set(path, bytes.slice(0, bytes.length >> 1));
    } else {
      this.files.set(path, bytes.slice());
    }
    return path;
  }
}

/** Хмара kDrive: переносить файли між копіями папки й перевіряє правило «один автор на файл». */
export class Cloud {
  readonly files: Files = new Map();
  private readonly authors = new Map<string, MemoryFolder>();

  sync(folder: MemoryFolder): void {
    for (const path of folder.written) {
      const bytes = folder.files.get(path)!;
      const author = this.authors.get(path) ?? folder;
      if (author !== folder && !this.repairs(path, bytes)) throw new Error(`two authors of ${path}`);
      this.authors.set(path, author);
      this.files.set(path, bytes);
    }
    folder.written.clear();
    for (const [path, bytes] of this.files) folder.files.set(path, bytes);
  }

  /**
   * Виняток із правила — фото: байти файлу однакові на всіх пристроях, тому інший пристрій
   * може дописати обірваний файл. Допускається лише збіг або обрізаний варіант того самого файлу.
   */
  private repairs(path: string, bytes: Bytes): boolean {
    const known = this.files.get(path)!;
    const common = path.startsWith('blobs/') ? Math.min(known.length, bytes.length) : Math.max(known.length, bytes.length);
    return Buffer.compare(known.subarray(0, common), bytes.subarray(0, common)) === 0;
  }
}

let vault: ReturnType<typeof createVault> | undefined;
/** Паролі й дані тестів створюються під час запуску; у репозиторії їх немає. */
export const PASSWORD = crypto.randomUUID();
export const testVault = () => (vault ??= createVault(PASSWORD, { kdf: 'pbkdf2-sha256' }));

let counter = 0;

export interface Node {
  db: Replica;
  folder: MemoryFolder;
  direct: DirectSync;
  files: FileExchange;
  clock: { now: number };
}

export const START = Date.UTC(2026, 11, 25, 9);

export async function node(options: { folder?: MemoryFolder; keys?: VaultKeys; clock?: { now: number } } = {}): Promise<Node> {
  const folder = options.folder ?? new MemoryFolder();
  // Кожне звернення до годинника зсуває час, тож порядок подій у тестах однозначний.
  const clock = options.clock ?? { now: START };
  const db = await Replica.open(`test-${counter++}`, options.keys ?? (await testVault()).keys, { now: () => (clock.now += 1000) });
  return { db, folder, direct: new DirectSync(db, folder), files: new FileExchange(db), clock };
}

/** Кілька пристроїв зі спільним часом і спільною папкою. */
export async function sharedNodes(n: number): Promise<Node[]> {
  const folder = new MemoryFolder();
  const clock = { now: START };
  return Promise.all(Array.from({ length: n }, () => node({ folder, clock })));
}

export const only = <T>(items: T[]): T => {
  if (items.length !== 1) throw new Error(`expected one item, got ${items.length}`);
  return items[0]!;
};

/** Видимий стан бази у вигляді, придатному для порівняння пристроїв. */
export async function visible(db: Replica, entities: string[]): Promise<unknown> {
  const out: unknown[] = [];
  for (const entity of entities) {
    for (const e of await db.list(entity, { deleted: true })) {
      const fields = Object.entries(e.fields).map(([k, f]) => [k, f.value, f.conflict, f.heads.map((h) => [h.device, h.seq, h.value])]);
      out.push([e.entity, e.id, e.deleted, e.deletionConflict, fields.sort()]);
    }
  }
  return out;
}

export const flip = (bytes: Bytes, at: number): Bytes => {
  const out = bytes.slice();
  out[at < 0 ? out.length + at : at]! ^= 1;
  return out;
};
