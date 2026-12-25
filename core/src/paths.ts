/** Розташування файлів у папці сховища (§3.2 брифа). */
export const VAULT = 'vault.json';
export const DEVICES = 'devices';
export const EXCHANGE = 'обмін';
export const SNAPSHOTS = 'знімки';
export const BLOBS = 'blobs';

const pad = (n: number) => String(n).padStart(8, '0');

export const journalPath = (device: string, number: number): string => `${DEVICES}/${device}/${pad(number)}.chg`;
export const snapshotPath = (device: string): string => `${SNAPSHOTS}/${device}.chg`;
export const blobPath = (name: string): string => `${BLOBS}/${name}.bin`;
export const exchangePath = (device: string, number: number, at: number): string =>
  `${EXCHANGE}/${device}-${pad(number)}-${new Date(at).toISOString().replace(/\.\d+|[-:]/g, '')}.chg`;

/** Пристрій і номер за ім'ям файлу. Лише для пояснень: імпорт довіряє вмісту, а не імені. */
export function describePath(path: string): { device: string; number: number } | null {
  const m = /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})[/-](\d{8})\D/.exec(path);
  return m ? { device: m[1]!, number: Number(m[2]) } : null;
}
