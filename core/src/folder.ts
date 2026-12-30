import { fromUtf8, type Bytes } from './bytes.ts';
import { CoreError } from './errors.ts';
import { VAULT } from './paths.ts';
import { parseVault, serializeVault, type VaultFile } from './vault.ts';

export interface Entry {
  name: string;
  kind: 'file' | 'directory';
}

/**
 * Спільна папка. Ядро вимагає лише цього: без перейменування, видалення й атомарного запису,
 * бо Android їх не гарантує. Шляхи — відносно папки сховища, роздільник «/».
 */
export interface FolderStorage {
  /** Вміст каталогу («» — сама папка); порожній список, якщо каталогу немає. Може бути неповним. */
  list(dir: string): Promise<Entry[]>;
  /** null, якщо файлу немає. */
  read(path: string): Promise<Bytes | null>;
  /**
   * Створює каталоги; наявний файл замінює. Перерваний запис може лишити обрізаний файл.
   * Повертає справжній шлях: система може створити «ім'я (1)».
   */
  write(path: string, bytes: Bytes): Promise<string>;
}

/** Записує файл і читає його назад. Наявний файл із тим самим вмістом не чіпає. Повертає справжній шлях. */
export async function writeVerified(folder: FolderStorage, path: string, bytes: Bytes): Promise<string> {
  const same = async (at: string) => {
    const actual = await folder.read(at);
    return actual?.length === bytes.length && actual.every((b, i) => b === bytes[i]);
  };
  if (await same(path)) return path;
  const at = await folder.write(path, bytes);
  if (!(await same(at))) throw new CoreError('write-mismatch', `read-back of ${at} differs`);
  return at;
}

export async function readVault(folder: FolderStorage): Promise<VaultFile | null> {
  const bytes = await folder.read(VAULT);
  if (!bytes) return null;
  let text: string;
  try {
    text = fromUtf8(bytes);
  } catch (cause) {
    throw new CoreError('damaged', 'vault.json is not UTF-8', { cause });
  }
  return parseVault(text);
}

/**
 * Розміщує нове сховище в порожній папці. Другий vault.json зі своїм ключем розділив би дані,
 * а вибрана помилково чужа папка засмітилася б, тому будь-який видимий вміст зупиняє створення.
 */
export async function placeVault(folder: FolderStorage, vault: VaultFile): Promise<void> {
  if (await folder.read(VAULT)) throw new CoreError('vault-exists', 'folder already contains a vault');
  const visible = (await folder.list('')).filter((e) => !e.name.startsWith('.'));
  if (visible.some((e) => e.name === VAULT)) throw new CoreError('vault-exists', 'folder already contains a vault');
  if (visible.length) throw new CoreError('folder-not-empty', 'folder is not empty');
  await writeVault(folder, vault);
}

/** Файл «vault (1).json» означає, що справжній vault.json є, але система його не показала. */
async function writeVault(folder: FolderStorage, vault: VaultFile): Promise<void> {
  const at = await writeVerified(folder, VAULT, serializeVault(vault));
  if (at !== VAULT) throw new CoreError('vault-exists', `vault was saved as ${at}`);
}

/** Замінює vault.json після зміни пароля. Це робить один призначений пристрій. */
export async function replaceVault(folder: FolderStorage, vault: VaultFile): Promise<void> {
  const current = await readVault(folder);
  if (current && current.vaultId !== vault.vaultId) throw new CoreError('wrong-vault', 'folder belongs to another vault');
  await writeVault(folder, vault);
}
