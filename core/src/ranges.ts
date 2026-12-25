/** Впорядковані неперетинні проміжки цілих чисел, обидві межі включно. */
export type Ranges = [number, number][];

export function addRange(ranges: Ranges, from: number, to: number): Ranges {
  if (to < from) return ranges;
  const out: Ranges = [];
  let [a, b] = [from, to];
  for (const [x, y] of ranges) {
    if (y < a - 1 || x > b + 1) out.push([x, y]);
    else [a, b] = [Math.min(a, x), Math.max(b, y)];
  }
  out.push([a, b]);
  return out.sort((p, q) => p[0] - q[0]);
}

export const union = (a: Ranges, b: Ranges): Ranges => b.reduce((acc, [x, y]) => addRange(acc, x, y), a);

export function subtract(a: Ranges, b: Ranges): Ranges {
  let out = a;
  for (const [x, y] of b) {
    out = out.flatMap(([p, q]): Ranges => {
      if (y < p || x > q) return [[p, q]];
      const rest: Ranges = [];
      if (p < x) rest.push([p, x - 1]);
      if (q > y) rest.push([y + 1, q]);
      return rest;
    });
  }
  return out;
}

export const contains = (ranges: Ranges, n: number): boolean => ranges.some(([a, b]) => a <= n && n <= b);
export const count = (ranges: Ranges): number => ranges.reduce((n, [a, b]) => n + b - a + 1, 0);
export const last = (ranges: Ranges): number => ranges.at(-1)?.[1] ?? 0;

/** Кінець неперервного початку 1..n; 0, якщо перший номер відсутній. */
export const contiguousEnd = (ranges: Ranges): number => (ranges[0]?.[0] === 1 ? ranges[0][1] : 0);

/** Пропуски між 1 і найбільшим відомим номером. */
export const gaps = (ranges: Ranges): Ranges => (ranges.length ? subtract([[1, last(ranges)]], ranges) : []);

export function isRanges(v: unknown): v is Ranges {
  let prev = -1; // суміжні проміжки мають бути об’єднані
  return (
    Array.isArray(v) &&
    v.every((r) => {
      const ok =
        Array.isArray(r) && r.length === 2 && r.every(Number.isSafeInteger) && r[0] >= 1 && r[0] <= r[1] && r[0] > prev + 1;
      prev = ok ? r[1] : prev;
      return ok;
    })
  );
}
