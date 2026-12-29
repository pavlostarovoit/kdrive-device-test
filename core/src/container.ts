import { concat, equalBytes, fromUtf8, randomBytes, utf8, uuidBytes, type Bytes } from './bytes.ts';
import { CoreError } from './errors.ts';
import type { VaultKeys } from './vault.ts';

/*
 * Зашифрований файл (docs/FORMAT.md, розділ 3):
 *   0  4  "PRTK"
 *   4  1  версія = 1
 *   5  1  вид
 *   6  1  прапорці: біт 0 — текст стиснуто gzip
 *   7  1  0
 *   8 16  id сховища
 *  24 12  nonce
 *  36  …  AES-256-GCM(відкритий вміст), тег 16 байтів у кінці; AAD = байти 0..35
 * Відкритий вміст: uint32 BE довжина тексту · текст (NDJSON) · двійковий хвіст (фото).
 */
const MAGIC = utf8('PRTK');
const VERSION = 1;
const HEADER = 36;
const TAG = 16;
const FLAG_GZIP = 1;

const KINDS = { journal: 1, exchange: 2, snapshot: 3, blob: 4 } as const;
export type FileKind = keyof typeof KINDS;

export interface Content {
  kind: FileKind;
  text: string;
  tail: Bytes;
}

async function pipe(bytes: Bytes, transform: CompressionStream | DecompressionStream): Promise<Bytes> {
  const stream = new Blob([bytes]).stream().pipeThrough(transform as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream as ReadableStream<Bytes>).arrayBuffer());
}

/** `nonce` задають лише для фото (encodeBlob); решта файлів отримує випадковий. */
export async function seal(keys: VaultKeys, { kind, text, tail }: Content, nonce: Bytes = randomBytes(12)): Promise<Bytes> {
  // Стиснення різних браузерів дає різні байти, тому порожній текст не стискається.
  const packed = text ? await pipe(utf8(text), new CompressionStream('gzip')) : utf8('');
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, packed.length);
  const header = concat(MAGIC, Uint8Array.of(VERSION, KINDS[kind], text ? FLAG_GZIP : 0, 0), uuidBytes(keys.vaultId), nonce);
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: header },
    keys.encryption,
    concat(length, packed, tail),
  );
  return concat(header, new Uint8Array(sealed));
}

export async function open(keys: VaultKeys, file: Bytes): Promise<Content> {
  if (file.length < 4 || !equalBytes(file.subarray(0, 4), MAGIC)) {
    // Порожній або нульовий файл — типовий слід перерваного запису, а не чужий формат.
    const blank = file.every((b) => b === 0);
    throw new CoreError(blank ? 'damaged' : 'not-container', 'missing file signature');
  }
  if (file.length < HEADER + TAG + 4) throw new CoreError('damaged', 'file is truncated');
  if (file[4] !== VERSION) throw new CoreError('unsupported-version', `container version ${file[4]}`);
  const header = file.subarray(0, HEADER);
  if (!equalBytes(header.subarray(8, 24), uuidBytes(keys.vaultId))) {
    throw new CoreError('wrong-vault', 'file belongs to another vault');
  }
  let plain: Bytes | undefined;
  let cause: unknown;
  // Файл могли зберегти до заміни ключа, наприклад на пристрої, який про неї ще не знає.
  for (const key of [keys.encryption, ...(keys.previous ?? [])]) {
    try {
      plain = new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: header.subarray(24, HEADER), additionalData: header }, key, file.subarray(HEADER)),
      );
      break;
    } catch (e) {
      cause ??= e;
    }
  }
  if (!plain) throw new CoreError('damaged', 'authentication failed', { cause });
  // Далі вміст автентичний: помилка означає дефект програми, що його записала.
  try {
    const kind = (Object.keys(KINDS) as FileKind[]).find((k) => KINDS[k] === header[5]);
    const flags = header[6]!;
    const length = new DataView(plain.buffer).getUint32(0);
    if (!kind || flags & ~FLAG_GZIP || 4 + length > plain.length) throw new TypeError('bad container fields');
    const packed = plain.subarray(4, 4 + length);
    const text = fromUtf8(flags & FLAG_GZIP ? await pipe(packed, new DecompressionStream('gzip')) : packed);
    return { kind, text, tail: plain.slice(4 + length) };
  } catch (cause) {
    throw new CoreError('invalid', 'malformed container content', { cause });
  }
}
