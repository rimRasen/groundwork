/** What a manager may read of numbers that rest on few checks. */
import { describe, expect, it } from "vitest";
import { addMonths, type Month } from "./periods.js";
import { tellablePeriods, tellNumbers } from "./small-counts.js";

const START = "2026-01" as Month;
/** Months from January on, each with this many checks. */
const months = (...amounts: number[]) =>
  amounts.map((opportunities, i) => ({ month: addMonths(START, i), opportunities }));
/** Whether the number of problems may be told from one month to another, counted from 1. */
const told = (amounts: number[], from: number, to = from) =>
  tellablePeriods(months(...amounts))({
    from: addMonths(START, from - 1),
    to: addMonths(START, to - 1),
  });

describe("the number of problems", () => {
  it("is told for a month with 5 checks or more, and never for one with fewer", () => {
    const amounts = [20, 5, 4, 1, 0];
    expect(amounts.map((_, i) => told(amounts, i + 1))).toEqual([true, true, false, false, false]);
  });

  it("isn't told for a total either when that would give away its one small month", () => {
    expect(told([20, 3, 20], 1, 3)).toBe(false);
    expect(told([20, 3, 20], 1, 1)).toBe(true);
    expect(told([20, 0, 20], 1, 3)).toBe(true);
  });

  it("is told once the small months together have 5 checks", () => {
    expect(told([20, 3, 20, 3], 1, 4)).toBe(true);
    expect(told([3, 3], 1, 2)).toBe(true);
    expect(told([2, 2], 1, 2)).toBe(false);
  });

  it("isn't told for a period that cuts through small months told together", () => {
    // 1 to 3 minus 1 to 2 would be the third month.
    expect(told([3, 3, 3], 1, 2)).toBe(true);
    expect(told([3, 3, 3], 1, 3)).toBe(false);
    expect(told([3, 3, 3], 2, 3)).toBe(false);
    expect(told([3, 3, 3, 3], 1, 4)).toBe(true);
  });

  it("stays told, or not, when later months come", () => {
    for (const later of [[], [1], [4, 4], [20, 2, 3]]) {
      expect(told([20, 3, 3, 20, 2, ...later], 1, 4)).toBe(true);
      expect(told([20, 3, 3, 20, 2, ...later], 1, 5)).toBe(false);
    }
  });

  it("doesn't depend on the order of the months", () => {
    const isTold = tellablePeriods(months(3, 3, 3).reverse());
    expect(isTold({ from: "2026-01", to: "2026-02" })).toBe(true);
    expect(isTold({ from: "2026-02", to: "2026-03" })).toBe(false);
  });
});

/** Whether `wanted` is a sum of multiples of `rows`: elimination over a prime field. */
function follows(rows: number[][], wanted: number[]): boolean {
  const P = 10_007;
  const mod = (value: number) => ((value % P) + P) % P;
  const inverse = (value: number) => {
    let result = 1;
    for (let power = P - 2, base = value; power > 0; power = Math.floor(power / 2)) {
      if (power % 2 === 1) result = mod(result * base);
      base = mod(base * base);
    }
    return result;
  };
  const basis: { pivot: number; row: number[] }[] = [];
  const reduce = (row: number[]) =>
    basis.reduce((left, one) => {
      const by = left[one.pivot] ?? 0;
      return left.map((value, i) => mod(value - by * (one.row[i] ?? 0)));
    }, row.map(mod));
  for (const row of rows) {
    const left = reduce(row);
    const pivot = left.findIndex((value) => value !== 0);
    if (pivot < 0) continue;
    const by = inverse(left[pivot] ?? 1);
    basis.push({ pivot, row: left.map((value) => mod(value * by)) });
  }
  return reduce(wanted).every((value) => value === 0);
}

it("can't be calculated for fewer than 5 checks from all the totals that are told", () => {
  const SIZE = 6;
  const all = Array.from({ length: SIZE }, (_, i) => i);
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * below);
  };
  let totals = 0;
  for (let round = 0; round < 300; round++) {
    const amounts = all.map(() => [0, 1, 2, 3, 4, 5, 20][next(7)] ?? 0);
    const rows: number[][] = [];
    for (const from of all) {
      for (const to of all.slice(from)) {
        if (told(amounts, from + 1, to + 1)) {
          // Nothing is hidden about a month without checks.
          rows.push(all.map((i) => (i >= from && i <= to && amounts[i] ? 1 : 0)));
          if (to > from) totals++;
        }
      }
    }
    for (let set = 1; set < 2 ** SIZE; set++) {
      const chosen = all.map((i) => ((set >> i) & 1 && amounts[i] ? 1 : 0));
      const checks = all.reduce((sum, i) => sum + (chosen[i] ? (amounts[i] ?? 0) : 0), 0);
      if (checks === 0 || checks >= 5) continue;
      expect(follows(rows, chosen), `${amounts} gives away ${chosen}`).toBe(false);
    }
  }
  // Hiding everything would pass too.
  expect(totals).toBeGreaterThan(500);
});

it("leaves out the rate and the range with it, and keeps the number of checks", () => {
  const numbers = {
    ...{ opportunities: 8, problems: 2, rate: 0.25, range: { low: 0.09, high: 0.54 } },
    label: "early_signal",
  };
  expect(tellNumbers(numbers, true)).toEqual(numbers);
  expect(tellNumbers(numbers, false)).toEqual({
    ...{ opportunities: 8, problems: null, rate: null, range: null, label: "early_signal" },
  });
});
