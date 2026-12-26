import { concat, fromHex, isHash, isUuid, type Bytes } from './bytes.ts';
import { isSegmentInfo, type Segment } from './change.ts';
import { open, seal } from './container.ts';
import { CoreError } from './errors.ts';
import { isRanges, type Ranges } from './ranges.ts';
import type { VaultKeys } from './vault.ts';

/** Що пристрій-автор уже має. Квитанція для авторів цих змін. */
export interface Receipts {
  changes: { [device: string]: { ranges: Ranges; /** хеш останньої зміни */ head: string } };
  packets: { [device: string]: Ranges };
  /** Імена фото, які пристрій отримав і перевірив. */
  blobs: string[];
}

export interface Packet {
  type: 'journal' | 'exchange' | 'snapshot';
  device: string;
  /** Пакети (journal, exchange) мають спільну нумерацію, знімки — окрему. */
  number: number;
  /** SHA-256 файлу попереднього пакета; у першого пакета та у знімків — null. */
  prev: string | null;
  createdAt: number;
  /** Номери пакетів, експорт яких скасовано: це не втрати. */
  voids: Ranges;
  receipts: Receipts;
  segments: Segment[];
  blobs: { name: string; bytes: Bytes }[];
}

const FORMAT = 'protocols/1';

export async function encodePacket(keys: VaultKeys, packet: Packet): Promise<Bytes> {
  const header = {
    format: FORMAT,
    ...packet,
    segments: packet.segments.map(({ lines, ...info }) => ({ ...info, count: lines.length })),
    blobs: packet.blobs.map(({ name, bytes }) => ({ name, size: bytes.length })),
  };
  const lines = [JSON.stringify(header)];
  for (const s of packet.segments) for (const line of s.lines) lines.push(line);
  return seal(keys, { kind: packet.type, text: `${lines.join('\n')}\n`, tail: concat(...packet.blobs.map((b) => b.bytes)) });
}

const isMap = (v: unknown, item: (x: never) => boolean): boolean =>
  typeof v === 'object' && v !== null && !Array.isArray(v) &&
  Object.entries(v).every(([k, x]) => isUuid(k) && item(x as never));

export type Decoded = { type: 'packet'; packet: Packet } | { type: 'blob'; bytes: Bytes };

export async function decodeFile(keys: VaultKeys, file: Bytes): Promise<Decoded> {
  const { kind, text, tail } = await open(keys, file);
  if (kind === 'blob') return { type: 'blob', bytes: tail };
  try {
    const lines = text.split('\n');
    if (lines.pop() !== '') throw new TypeError('missing final newline');
    const h = JSON.parse(lines[0]!);
    if (
      h.format !== FORMAT || h.type !== kind || !isUuid(h.device) || !Number.isSafeInteger(h.number) || h.number < 1 ||
      !(h.prev === null || isHash(h.prev)) || !Number.isSafeInteger(h.createdAt) || !isRanges(h.voids) ||
      !isMap(h.receipts.changes, (r: { ranges: unknown; head: unknown }) => isRanges(r.ranges) && isHash(r.head)) ||
      !isMap(h.receipts.packets, isRanges) || !h.receipts.blobs.every(isHash) || !h.segments.every(isSegmentInfo)
    ) {
      throw new TypeError('unexpected header');
    }
    let next = 1;
    const segments: Segment[] = h.segments.map(({ count, ...info }: Segment & { count: number }) => {
      const part = lines.slice(next, (next += count));
      if (part.length !== count) throw new TypeError('missing change lines');
      return { device: info.device, from: info.from, prev: info.prev, head: info.head, lines: part };
    });
    let offset = 0;
    const blobs = h.blobs.map(({ name, size }: { name: string; size: number }) => {
      if (!isHash(name) || !Number.isSafeInteger(size) || size < 0) throw new TypeError('bad attachment');
      return { name, bytes: tail.slice(offset, (offset += size)) };
    });
    if (next !== lines.length || offset !== tail.length) throw new TypeError('content length mismatch');
    const { type, device, number, prev, createdAt, voids, receipts } = h;
    return { type: 'packet', packet: { type, device, number, prev, createdAt, voids, receipts, segments, blobs } };
  } catch (cause) {
    if (cause instanceof CoreError) throw cause;
    throw new CoreError('invalid', 'malformed packet', { cause });
  }
}

/**
 * Файл фото. Nonce — перші 12 байтів імені, тобто HMAC від вмісту: він повторюється лише для
 * того самого фото. Тому два пристрої, що одночасно переносять фото з пакета, пишуть однакові байти.
 */
export const encodeBlob = (keys: VaultKeys, name: string, bytes: Bytes): Promise<Bytes> =>
  seal(keys, { kind: 'blob', text: '', tail: bytes }, fromHex(name.slice(0, 24)));
