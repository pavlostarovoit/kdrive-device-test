import { concat, equalBytes, fromUtf8, sha256, toHex, utf8, type Bytes } from './bytes.ts';
import { CoreError } from './errors.ts';
import { importFile, type ImportResult } from './importer.ts';
import { buildSnapshot } from './outbox.ts';
import { encodeBlob } from './packet.ts';
import type { Replica } from './replica.ts';
import { parseVault, serializeVault, type VaultFile } from './vault.ts';

/*
 * Уся база одним файлом (docs/FORMAT.md, розділ «Файл бази»):
 *   0  4  "PRTB"
 *   4  1  версія = 1
 *   5  3  0
 *   8  4  uint32 BE довжина заголовка
 *  12  …  заголовок JSON: { vault, files: [{ name, size }] }
 *   …  …  файли підряд: знімок, потім фото. Кожен зашифровано окремо.
 *         Далі можуть іти guest-N.prtb: вкладені файли людей із доступом до окремих записів, кожен із власним сховищем і паролем.
 */
const MAGIC = utf8('PRTB');
const VERSION = 1;
const START = 12;
const PART = /^guest-\d+\.prtb$/;

export interface Backup {
  vault: VaultFile;
  files: { name: string; bytes: Bytes }[];
}

export interface BackupFile {
  bytes: Bytes;
  /** SHA-256 файлу: ним перевіряють, що збережено саме цей файл. */
  hash: string;
  /** Файл містить усі зміни цього пристрою до цього номера включно. */
  seq: number;
  createdAt: number;
}

/** Повна копія: vault.json, журнал усіх пристроїв і всі фото. `parts` готує вкладені файли людей, уже зашифровані їхніми ключами. */
export async function writeBackup(replica: Replica, vault: VaultFile, parts?: () => Promise<Bytes[]>): Promise<BackupFile> {
  if (vault.vaultId !== replica.keys.vaultId) throw new CoreError('wrong-vault', 'vault file belongs to another vault');
  // Номер читається до знімка: пізніша зміна може потрапити у файл, але не навпаки.
  const { seq } = (await replica.db.get('self', 'self'))!;
  const snapshot = (await buildSnapshot(replica, -1))!;
  const files = [{ name: 'snapshot.chg', bytes: snapshot.bytes }];
  for (const name of await replica.db.getAllKeys('blobs')) {
    files.push({ name: `${name}.bin`, bytes: await encodeBlob(replica.keys, name, (await replica.getBlob(name))!) });
  }
  // Після знімка: зміна, яку файл уже врахував, точно є і у вкладених файлах.
  for (const [i, bytes] of ((await parts?.()) ?? []).entries()) files.push({ name: `guest-${i + 1}.prtb`, bytes });
  const bytes = packBackup(vault, files);
  return { bytes, hash: toHex(sha256(bytes)), seq, createdAt: snapshot.createdAt };
}

/** Складає файл із заголовком сховища й уже зашифрованих частин. */
export function packBackup(vault: VaultFile, files: Backup['files']): Bytes {
  const header = utf8(JSON.stringify({
    vault: fromUtf8(serializeVault(vault)),
    files: files.map(({ name, bytes }) => ({ name, size: bytes.length })),
  }));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, header.length);
  return concat(MAGIC, Uint8Array.of(VERSION, 0, 0, 0), length, header, ...files.map((f) => f.bytes));
}

/** Розбирає файл бази. Пароль не потрібен: вміст файлів лишається зашифрованим. */
export function readBackup(bytes: Bytes): Backup {
  if (bytes.length < 4 || !equalBytes(bytes.subarray(0, 4), MAGIC)) throw new CoreError('not-container', 'not a database file');
  if (bytes.length < START) throw new CoreError('damaged', 'file is truncated');
  if (bytes[4] !== VERSION) throw new CoreError('unsupported-version', `database file version ${bytes[4]}`);
  const end = START + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8);
  if (end > bytes.length) throw new CoreError('damaged', 'file is truncated');
  let header: { vault: string; files: { name: string; size: number }[] };
  try {
    header = JSON.parse(fromUtf8(bytes.subarray(START, end)));
    if (typeof header.vault !== 'string' || !header.files.every((f) => typeof f.name === 'string' && Number.isSafeInteger(f.size) && f.size >= 0)) {
      throw new TypeError('unexpected header');
    }
  } catch (cause) {
    throw new CoreError('damaged', 'malformed database file', { cause });
  }
  const vault = parseVault(header.vault);
  let offset = end;
  const files = header.files.map(({ name, size }) => ({ name, bytes: bytes.slice(offset, (offset += size)) }));
  if (offset !== bytes.length) throw new CoreError('damaged', 'file is truncated');
  return { vault, files };
}

/** Вкладені файли людей із доступом до окремих записів. */
export const backupParts = (backup: Backup): Bytes[] => backup.files.filter((f) => PART.test(f.name)).map((f) => f.bytes);

/** Додає вміст файлу до локальної бази. Наявні зміни не замінюються: журнали зливаються. */
export async function importBackup(replica: Replica, backup: Backup): Promise<ImportResult[]> {
  if (backup.vault.vaultId !== replica.keys.vaultId) throw new CoreError('wrong-vault', 'file belongs to another vault');
  const out: ImportResult[] = [];
  for (const { name, bytes } of backup.files) if (!PART.test(name)) out.push(await importFile(replica, name, bytes));
  return out;
}
