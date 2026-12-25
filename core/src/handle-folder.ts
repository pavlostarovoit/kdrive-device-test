import type { Bytes } from './bytes.ts';
import { CoreError } from './errors.ts';
import type { Entry, FolderStorage } from './folder.ts';
import type { Replica } from './replica.ts';

// Частини File System Access API, яких немає в типовій бібліотеці TypeScript.
interface PermissionHandle {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
}
type Picker = (options: { id: string; mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;

export interface HandleFolderOptions {
  /**
   * Паузи (мс) перед повторним переліком каталогу. Перелік повторюється, доки два результати
   * поспіль не збіжаться. Порожній список — один перелік. Потрібно там, де постачальник
   * документів віддає вміст із запізненням; чи це так на Android із kDrive, ще не перевірено.
   */
  settleDelays?: number[];
  /** Скільки чекати на одну операцію, перш ніж вважати папку недоступною. */
  timeoutMs?: number;
}

const isMissing = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError';
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Папка, яку користувач вибрав у системному вікні: ноутбук (Chrome, Edge) і Android (Chrome 132+). */
export class HandleFolder implements FolderStorage {
  private readonly dirs = new Map<string, FileSystemDirectoryHandle>();
  /**
   * Файли, записані в цьому сеансі. Перечитуються й перезаписуються через той самий handle:
   * пошук за іменем може їх ще не бачити, а повторне створення дало б двійника «(1)».
   */
  private readonly written = new Map<string, FileSystemFileHandle>();
  private readonly settleDelays: number[];
  private readonly timeoutMs: number;

  constructor(
    readonly root: FileSystemDirectoryHandle,
    options: HandleFolderOptions = {},
  ) {
    this.settleDelays = options.settleDelays ?? [];
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async list(path: string): Promise<Entry[]> {
    const once = () => this.guard(path, () => this.entries(path));
    const key = (entries: Entry[]) => entries.map((e) => `${e.kind}/${e.name}`).sort().join('\n');
    let entries = await once();
    for (const delay of this.settleDelays) {
      await pause(delay);
      const again = await once();
      if (key(again) === key(entries) && again.length) return again;
      entries = again;
    }
    return entries;
  }

  private async entries(path: string): Promise<Entry[]> {
    const dir = await this.directory(path, false);
    const out: Entry[] = [];
    if (!dir) return out;
    for await (const { name, kind } of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      out.push({ name, kind });
    }
    return out;
  }

  read(path: string): Promise<Bytes | null> {
    return this.guard(path, async () => {
      const [parent, name] = split(path);
      const handle = this.written.get(path) ?? (await (await this.directory(parent, false))?.getFileHandle(name));
      return handle ? new Uint8Array(await (await handle.getFile()).arrayBuffer()) : null;
    }).catch((error: unknown) => {
      if (isMissing(error)) return null;
      throw error;
    });
  }

  write(path: string, bytes: Bytes): Promise<string> {
    return this.guard(path, async () => {
      const [parent, name] = split(path);
      const handle = this.written.get(path) ?? (await (await this.directory(parent, true))!.getFileHandle(name, { create: true }));
      const stream = await handle.createWritable();
      try {
        await stream.write(bytes);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
      // Постачальник міг створити «ім'я (1)»: повертаємо справжнє розташування.
      const actual = parent ? `${parent}/${handle.name}` : handle.name;
      this.written.set(path, handle).set(actual, handle);
      return actual;
    });
  }

  private async directory(path: string, create: boolean): Promise<FileSystemDirectoryHandle | null> {
    let dir = this.root;
    let at = '';
    for (const name of path.split('/').filter(Boolean)) {
      at += `/${name}`;
      const known = this.dirs.get(at);
      if (known) {
        dir = known;
        continue;
      }
      try {
        dir = await dir.getDirectoryHandle(name, { create });
      } catch (error) {
        if (!create && isMissing(error)) return null;
        throw error;
      }
      // Каталог-двійник «devices (1)» інші пристрої не прочитають, тому писати в нього не можна.
      if (dir.name !== name) throw new CoreError('write-mismatch', `directory ${at} was created as ${dir.name}`);
      this.dirs.set(at, dir);
    }
    return dir;
  }

  /** Обмежує час операції. Після помилки все відкривається заново: файли могли замінити ззовні. */
  private async guard<T>(path: string, work: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CoreError('timeout', `folder did not answer: ${path}`)), this.timeoutMs);
    });
    try {
      return await Promise.race([work(), expired]);
    } catch (error) {
      this.dirs.clear();
      this.written.clear();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

const split = (path: string): [string, string] => {
  const i = path.lastIndexOf('/');
  return [path.slice(0, Math.max(i, 0)), path.slice(i + 1)];
};

/** Чи підтримує браузер прямий доступ до папок. */
export const canPickFolder = (): boolean => 'showDirectoryPicker' in globalThis;

/** Системне вікно вибору папки. Викликати з обробника натискання. null — користувач скасував. */
export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await (globalThis as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ id: 'protocols', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/**
 * Стан дозволу. `ask` показує запит; він працює лише на сторінці, з обробника натискання.
 * Відповідь «prompt» означає, що вікно закрито без рішення: запит можна повторити.
 */
export function folderPermission(handle: FileSystemDirectoryHandle, options: { ask?: boolean } = {}): Promise<PermissionState> {
  const h = handle as unknown as PermissionHandle;
  return options.ask ? h.requestPermission({ mode: 'readwrite' }) : h.queryPermission({ mode: 'readwrite' });
}

/** Запам'ятовує папку в локальній базі, щоб не вибирати її після кожного запуску. */
export async function rememberFolder(replica: Replica, handle: FileSystemDirectoryHandle): Promise<void> {
  await replica.db.put('settings', handle, 'folder');
}

export async function recallFolder(replica: Replica): Promise<FileSystemDirectoryHandle | null> {
  return ((await replica.db.get('settings', 'folder')) as FileSystemDirectoryHandle | undefined) ?? null;
}
