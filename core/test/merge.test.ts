import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { Change } from '../src/change.ts';
import { hlcNext, HLC_ZERO, hlcTime } from '../src/hlc.ts';
import { byAge, mergeChange, seenOf, viewField } from '../src/merge.ts';
import { addRange, contains, gaps, isRanges, subtract, type Ranges } from '../src/ranges.ts';
import { CoreError, type Json } from '../src/index.ts';
import { only, sharedNodes, visible, type Node } from './support.ts';

const ID = '11111111-1111-4111-8111-111111111111';

describe('злиття одного поля', () => {
  test('результат не залежить від порядку, повторів і проміжних станів', () => {
    // Кожен крок: пристрій пише, побачивши довільну підмножину чужих змін.
    const step = fc.record({ device: fc.nat(3), value: fc.nat(3), sees: fc.array(fc.nat(30), { maxLength: 6 }), skew: fc.integer({ min: -5000, max: 5000 }) });
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 20 }), fc.array(fc.nat(), { minLength: 25, maxLength: 25 }), (steps, random) => {
        const all: Change[] = [];
        const local = Array.from({ length: 4 }, () => ({ heads: [] as Change[], seq: 0, clock: HLC_ZERO }));
        steps.forEach(({ device, value, sees, skew }, i) => {
          const me = local[device]!;
          for (const n of sees) {
            const other = all[n];
            if (!other) continue;
            me.heads = mergeChange(me.heads, other);
            if (other.hlc > me.clock) me.clock = other.hlc;
          }
          me.clock = hlcNext(me.clock, 1_000_000 + i * 10 + skew);
          const change = { device: `d${device}`, seq: ++me.seq, hlc: me.clock, entity: 'e', id: ID, field: 'f', value, seen: seenOf(me.heads) };
          me.heads = mergeChange(me.heads, change);
          all.push(change);
        });
        const merge = (list: Change[]) => list.reduce<Change[]>(mergeChange, []);
        const expected = merge(all);
        const shuffled = [...all, ...all.slice(0, 5)].map((c, i) => [random[i]!, c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
        expect(merge(shuffled)).toEqual(expected);
        // Діюче значення — найпізніша зміна з усіх, а не лише з незамінених.
        expect(expected[0]).toEqual([...all].sort(byAge)[0]);
      }),
      { numRuns: 2000 },
    );
  });

  test('годинник не йде назад і переживає переповнення лічильника', () => {
    let hlc = hlcNext(HLC_ZERO, 5000);
    for (let i = 0; i < 70_000; i++) {
      const next = hlcNext(hlc, 1000);
      if (next <= hlc) throw new Error('clock went backwards');
      hlc = next;
    }
    expect(hlcTime(hlc)).toBe(5001);
  });
});

test('проміжки номерів збігаються з моделлю на множинах', () => {
  const range = fc.tuple(fc.integer({ min: 1, max: 30 }), fc.nat(5)).map(([a, n]) => [a, a + n] as const);
  const build = (list: (readonly [number, number])[]) => list.reduce<Ranges>((acc, [a, b]) => addRange(acc, a, b), []);
  const has = (list: (readonly [number, number])[], n: number) => list.some(([a, b]) => a <= n && n <= b);
  fc.assert(
    fc.property(fc.array(range), fc.array(range), (a, b) => {
      const [x, y] = [build(a), build(b)];
      const max = Math.max(0, ...a.map((r) => r[1]));
      expect(isRanges(x)).toBe(true);
      for (let n = 1; n <= 40; n++) {
        expect(contains(x, n)).toBe(has(a, n));
        expect(contains(subtract(x, y), n)).toBe(has(a, n) && !has(b, n));
        expect(contains(gaps(x), n)).toBe(n < max && !has(a, n));
      }
    }),
  );
});

describe('конфлікти на пристроях', () => {
  test('різні поля зливаються без конфлікту; одне поле — конфлікт з обома значеннями (перевірка 8)', async () => {
    const [a, b] = (await sharedNodes(2)) as [Node, Node];
    await a.db.write('product', ID, { code: 'Л-1', mass: 10 });
    await a.direct.sync();
    await b.direct.sync();
    await a.db.write('product', ID, { mass: 11, note: 'від A' });
    await b.db.write('product', ID, { mass: 12, status: 'готово' });
    for (const n of [a, b, a]) await n.direct.sync();
    for (const { db } of [a, b]) {
      const view = (await db.get('product', ID))!;
      expect(view.fields.mass).toMatchObject({ value: 12, conflict: true });
      expect(view.fields.mass!.heads.map((h: Change) => h.value)).toEqual([12, 11]);
      expect([view.fields.note!.value, view.fields.status!.value]).toEqual(['від A', 'готово']);
      expect(only((await db.conflicts()).fields).field).toBe('mass');
      expect((await db.history('product', ID, 'mass')).map((h: Change) => h.value)).toEqual([12, 11, 10]);
    }
    // Випадкова правка конфлікт не приховує; явне рішення поширюється на всі пристрої.
    await expect(a.db.write('product', ID, { mass: 13 })).rejects.toEqual(expect.objectContaining({ code: 'conflict' }));
    const { version } = (await a.db.get('product', ID))!.fields.mass!;
    await a.db.write('product', ID, { mass: 11 }, { basedOn: { mass: version } });
    await a.direct.sync();
    await b.direct.sync();
    expect((await b.db.get('product', ID))!.fields.mass).toMatchObject({ value: 11, conflict: false });
    expect(await visible(b.db, ['product'])).toEqual(await visible(a.db, ['product']));
  });

  test('послідовні зміни та однакові значення конфліктом не є', async () => {
    const [a, b] = await sharedNodes(2);
    await a!.db.write('product', ID, { mass: 10 });
    await b!.db.write('product', ID, { mass: 10 });
    for (const n of [a!, b!, a!]) await n.direct.sync();
    expect((await a!.db.get('product', ID))!.fields.mass).toMatchObject({ value: 10, conflict: false });
    await a!.db.write('product', ID, { mass: 11 });
    await a!.direct.sync();
    await b!.direct.sync();
    expect((await b!.db.get('product', ID))!.fields.mass).toMatchObject({ value: 11, conflict: false });
  });

  test('чужа зміна, що надійшла під час редагування форми, не перезаписується непомітно', async () => {
    const [a, b] = await sharedNodes(2);
    await a!.db.write('product', ID, { mass: 10 });
    await a!.direct.sync();
    await b!.direct.sync();
    const opened = viewField((await a!.db.get('product', ID))!.fields.mass!.heads).version;
    await b!.db.write('product', ID, { mass: 12 });
    await b!.direct.sync();
    await a!.direct.sync();
    await a!.db.write('product', ID, { mass: 11 }, { basedOn: { mass: opened } });
    expect((await a!.db.get('product', ID))!.fields.mass).toMatchObject({ value: 11, conflict: true });
  });

  test('вилучення проти незалежної правки позначається; відновлення повертає дані', async () => {
    const [a, b] = await sharedNodes(2);
    await a!.db.write('product', ID, { mass: 10 });
    await a!.direct.sync();
    await b!.direct.sync();
    await b!.db.write('product', ID, { mass: 12 }); // правка раніша за вилучення, але A про неї не знає
    await a!.db.remove('product', ID);
    expect(await a!.db.list('product')).toEqual([]);
    expect((await a!.db.get('product', ID))!.deletionConflict).toBe(false);
    for (const n of [a!, b!, a!]) await n.direct.sync();
    for (const n of [a!, b!]) expect(only((await n.db.conflicts()).deletions).id).toBe(ID);
    await expect(b!.db.write('product', ID, { mass: 1 })).rejects.toThrow(CoreError);
    await b!.db.restore('product', ID);
    await b!.direct.sync();
    await a!.direct.sync();
    expect(only(await a!.db.list('product')).fields.mass!.value).toBe(12);
    expect((await a!.db.conflicts()).deletions).toEqual([]);
  });

  test('неприпустимі значення й назви полів відхиляються без слідів у журналі', async () => {
    const [a] = await sharedNodes(1);
    const bad: { [field: string]: Json }[] = [{ ok: 1, bad: NaN }, { ['__proto__']: 2 }, { _deleted: true }, { 'a b': 1 }];
    for (const fields of bad) {
      await expect(a!.db.write('product', ID, fields)).rejects.toThrow();
    }
    expect(await a!.db.get('product', ID)).toBeNull();
    expect(await a!.db.write('product', ID, { ok: 1 })).toMatchObject([{ seq: 1 }]);
  });
});
