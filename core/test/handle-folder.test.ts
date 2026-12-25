import { describe, expect, test } from 'vitest';
import { utf8 } from '../src/bytes.ts';
import { DirectSync, HandleFolder, peerStatus, placeVault, readVault, type Bytes, type HandleFolderOptions } from '../src/index.ts';
import { node, only, START, testVault, visible, type Node } from './support.ts';

const ID = '44444444-4444-4444-8444-444444444444';

/**
 * Імітація папки, якою її може бачити Chrome на Android: поведінка припущена за кодом kDrive
 * і Chrome (§3.4 брифа), на пристрої не перевірена.
 */
class Provider {
  readonly files = new Map<string, Bytes>();
  /** Скільки наступних переліків і пошуків бачать лише частину вмісту. */
  blind = 0;
  /** Скільки файлів видно під час неповного переліку. */
  partial = 0;
  hang = false;
  failWrites = 0;

  root = () => this.dir('', 'Protocols');

  private names(prefix: string) {
    const out = new Map<string, 'file' | 'directory'>();
    for (const path of this.files.keys()) {
      if (!path.startsWith(prefix)) continue;
      const [name, ...rest] = path.slice(prefix.length).split('/');
      out.set(name!, rest.length ? 'directory' : 'file');
    }
    return [...out];
  }

  private seen(prefix: string) {
    const all = this.names(prefix);
    if (this.blind <= 0) return all;
    this.blind -= 1;
    return all.slice(0, this.partial);
  }

  private dir(prefix: string, name: string): FileSystemDirectoryHandle {
    const provider = this;
    const missing = () => new DOMException('not found', 'NotFoundError');
    return {
      kind: 'directory',
      name,
      values: async function* (this: void) {
        for (const [n, kind] of provider.seen(prefix)) yield { name: n, kind };
      },
      getDirectoryHandle: async (n: string, { create = false } = {}) => {
        if (this.hang) await new Promise(() => {});
        const found = this.names(prefix).some(([x, kind]) => x === n && kind === 'directory');
        if (!found && !create) throw missing();
        return this.dir(`${prefix}${n}/`, n);
      },
      getFileHandle: async (n: string, { create = false } = {}) => {
        const found = this.seen(prefix).some(([x]) => x === n);
        if (!found && !create) throw missing();
        // Файл існує, але його не видно: постачальник документів створює двійника.
        let actual = n;
        for (let i = 1; !found && this.files.has(prefix + actual); i++) actual = n.replace(/(\.[^.]+)$/, ` (${i})$1`);
        if (!found) this.files.set(prefix + actual, new Uint8Array(0));
        return this.file(prefix, actual);
      },
    } as unknown as FileSystemDirectoryHandle;
  }

  private file(prefix: string, name: string) {
    return {
      kind: 'file',
      name,
      getFile: async () => new Blob([this.files.get(prefix + name)!]),
      createWritable: async () => {
        let data: Bytes = new Uint8Array(0);
        return {
          write: async (bytes: Bytes) => void (data = bytes.slice()),
          close: async () => {
            const broken = this.failWrites-- > 0;
            this.files.set(prefix + name, broken ? data.slice(0, 30) : data);
            if (broken) throw new DOMException('connection lost', 'NetworkError');
          },
          abort: async () => {},
        };
      },
    };
  }
}

async function device(provider: Provider, clock = { now: START }, options?: HandleFolderOptions): Promise<Node> {
  const n = await node({ clock });
  return { ...n, direct: new DirectSync(n.db, new HandleFolder(provider.root(), options)) };
}

describe('адаптер папки', () => {
  test('читання, запис і перелік', async () => {
    const folder = new HandleFolder(new Provider().root());
    expect([await folder.list('devices/x'), await folder.read('devices/x/1.chg')]).toEqual([[], null]);
    expect(await folder.write('devices/x/1.chg', utf8('a'))).toBe('devices/x/1.chg');
    await folder.write('devices/x/1.chg', utf8('б'));
    expect(await folder.read('devices/x/1.chg')).toEqual(utf8('б'));
    expect(await folder.list('devices')).toEqual([{ name: 'x', kind: 'directory' }]);
    expect(await folder.list('')).toEqual([{ name: 'devices', kind: 'directory' }]);
  });

  test('перелік повторюється, доки не стабілізується', async () => {
    const provider = new Provider();
    const folder = new HandleFolder(provider.root(), { settleDelays: [1, 1, 1] });
    for (const n of [1, 2, 3]) provider.files.set(`обмін/${n}.chg`, utf8('x'));
    for (const partial of [0, 1]) {
      Object.assign(provider, { blind: 1, partial });
      expect(await folder.list('обмін')).toHaveLength(3);
    }
  });

  test('зависла папка не блокує застосунок', async () => {
    const provider = new Provider();
    const n = await device(provider, undefined, { timeoutMs: 20 });
    await n.db.write('protocol', ID, { a: 1 });
    provider.hang = true;
    const report = await n.direct.sync();
    expect(report.readErrors[0]!.error).toMatchObject({ code: 'timeout' });
    provider.hang = false;
    expect((await n.direct.sync()).readErrors).toEqual([]);
  });

  test('прихований vault.json не дає створити друге сховище непомітно', async () => {
    const { vault } = await testVault();
    const provider = new Provider();
    await placeVault(new HandleFolder(provider.root()), vault);
    provider.blind = 99;
    await expect(placeVault(new HandleFolder(provider.root()), vault)).rejects.toMatchObject({ code: 'vault-exists' });
    provider.blind = 0;
    expect(await readVault(new HandleFolder(provider.root()))).toEqual(vault);
    const parent = new Provider();
    parent.files.set('Protocols/vault.json', utf8('{}'));
    await expect(placeVault(new HandleFolder(parent.root()), vault)).rejects.toMatchObject({ code: 'folder-not-empty' });
  });
});

describe('синхронізація за підозрюваної поведінки Android', () => {
  test('порожній або неповний перелік: дані лише запізнюються, двійники «(1)» не шкодять', async () => {
    const provider = new Provider();
    const clock = { now: START };
    const [a, b] = [await device(provider, clock), await device(provider, clock)];
    for (let i = 0; i < 12; i++) {
      Object.assign(provider, { blind: i % 4 === 3 ? 0 : 5 * i, partial: i % 3 });
      const n = i % 2 ? a : b;
      await n.db.write('protocol', ID, { [`f${i}`]: i });
      if (i % 5 === 0) await n.db.addBlob(utf8(`фото ${i}`));
      const report = await n.direct.sync();
      expect([report.writeError, report.rejected, report.imported.flatMap((r) => r.problems)]).toEqual([undefined, [], []]);
    }
    provider.blind = 0;
    expect([...provider.files.keys()].some((p) => p.includes(' (1)'))).toBe(true);
    for (const n of [a, b, a]) await n.direct.sync();
    expect(await visible(a.db, ['protocol'])).toEqual(await visible(b.db, ['protocol']));
    expect(Object.keys((await a.db.get('protocol', ID))!.fields)).toHaveLength(12);
    for (const n of [a, b]) expect(only(await peerStatus(n.db))).toMatchObject({ missingPackets: [], missingChanges: [] });
    expect((await a.direct.sync()).written).toEqual([]);
  });

  test('зв’язок обірвано під час запису: зміна лишається в черзі й записується згодом', async () => {
    const provider = new Provider();
    const [a, b] = [await device(provider), await device(provider)];
    await a.db.write('protocol', ID, { a: 1 });
    provider.failWrites = 1;
    expect((await a.direct.sync()).writeError).toMatchObject({ name: 'NetworkError' });
    expect(only((await b.direct.sync()).rejected).code).toBe('damaged');
    expect((await a.direct.sync()).writeError).toBeUndefined();
    await b.direct.sync();
    expect((await b.db.get('protocol', ID))!.fields.a!.value).toBe(1);
  });
});
