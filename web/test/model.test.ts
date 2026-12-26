import { expect, test } from 'vitest';
import { BASES, checkTemplate, CODES, decision, field, key, missing, nextNumber, num, outside, places, prefill, section, step, toneOf, type Body, type Fields } from '../src/model.ts';

const body = (steps: Body['steps'], look = 0): Body => ({ look, tight: false, sign: true, steps });
const at = new Date(2026, 11, 26);

test('номери: лічба за позначкою, наскрізна, після вилучених', () => {
  expect(nextNumber(CODES.item, 'Д', ['Д-0001', 'Д-0007', 'В-0020', 'Д-абв'], at)).toBe('Д-0008');
  expect(nextNumber({ ...CODES.item, through: true }, 'Д', ['Д-0001', 'В-0020'], at)).toBe('Д-0021');
  expect(nextNumber(CODES.proto, '', ['ПР-2025-0009', 'ПР-2026-0002'], at)).toBe('ПР-2026-0003');
  expect(nextNumber(CODES.item, '', [], at)).toBe('0001');
  expect(nextNumber({ ...CODES.lot, sep: '.' }, '', ['М.0001', 'Мx0009'], at)).toBe('М.0002');
});

test('число приймає кому, крапку й мінус', () => {
  expect([num('1,5'), num('1.5'), num('−2'), num(' ')]).toEqual([1.5, 1.5, -2, null]);
  expect(num('12а')).toBeNaN();
});

test('заготовки шаблонів, крім порожньої назви, без зауважень', () => {
  for (const [name, make] of BASES) expect(checkTemplate(name, make())).toEqual([]);
  expect(checkTemplate('', BASES[0][1]())).toHaveLength(1);
});

test('допуск: межі включно, без похибки двійкових дробів', () => {
  const f = field('А', 0, { lo: '0,3', hi: '0,1' });
  const s = section('g', 'Розміри', [f]);
  const v = (x: number) => ({ [key('0', s, f.id)]: x });
  expect(outside(s, f, v(0.4), '0')).toBe(false);
  expect(outside(s, f, v(0.2), '0')).toBe(false);
  expect(outside(s, f, v(0.41), '0')).toBe(true);
});

test('секція складника повторюється для кожного складника', () => {
  const s = { ...section('d', 'Стан', [], 0, 'Придатний, Брак'), who: 'деталь' };
  const b = body([step('1', [s])]);
  const [a, c] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const all = places(b, {}, 'вузол', [{ id: a, type: 'деталь' }, { id: c, type: 'деталь' }]);
  expect(all.map((p) => p.part)).toEqual([a, c]);
  const v = { [key(`c${a}`, s, 'd')]: 'Брак' };
  expect(decision(v, all, a)).toBe('Брак');
  expect(decision(v, all)).toBe('');
  expect(missing(b, v, all)).toHaveLength(1);
  expect(places(b, {}, 'вузол', [])[0].gap).toBe(true);
  expect(missing(b, {}, places(b, {}, 'вузол', []))).toEqual([]);
});

test('таблиця, журнал замірів і заповнене наперед', () => {
  const f = field('А');
  const t = section('t', 'Таблиця', [f]);
  const b = body([step('1', [section('f', 'Дані', [field('Місце', 1, { p: 1, v: 'x' })])]), step('2', [t])], 2);
  const pre = b.steps[0].s[0].f[0];
  let v: Fields = { [key('0', b.steps[0].s[0], pre.id)]: 'x', [`pre.${pre.id}`]: true };
  const left = () => missing(b, v, places(b, v, '', [])).map((m) => m.text);
  expect(left()).toEqual(['Немає жодного заміру', '1: перевірте заповнене наперед']);
  v = { ...v, [`pre.${pre.id}`]: false, 'rep.a': 1, 'rep.b': null };
  expect(left()).toEqual(['2, замір 1, Таблиця: немає рядків']);
  v = { ...v, [`row.ra.${t.id}.q`]: 1 };
  expect(left()).toEqual(['2, замір 1, Таблиця, рядок 1: А']);
  v = { ...v, [key('ra:wq', t, f.id)]: 0 };
  expect(left()).toEqual([]);
});

test('факт і час не можна заповнити наперед', () => {
  expect(prefill(section('g', ''), field('А', 0, { p: 1 }))).toBe(0);
  expect(prefill(section('f', ''), field('А', 4, { p: 1 }))).toBe(0);
  expect(prefill(section('t', ''), field('А', 1, { p: 2 }))).toBe(0);
});

test('тон рішення', () => {
  expect(['Придатний', 'Непридатний', 'Брак', 'На доопрацювання', ''].map(toneOf)).toEqual(['ok', 'bad', 'bad', 'warn', '']);
});
