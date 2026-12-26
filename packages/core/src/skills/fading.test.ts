import { describe, expect, it } from "vitest";
import type { DayCounts } from "./estimate.js";
import { helpStep } from "./fading.js";
import { dayOf, lastDays } from "./periods.js";

const TODAY = new Date("2026-12-08T10:00:00Z");
const WINDOW = lastDays(TODAY, 90);
const ago = (days: number) => dayOf(new Date(TODAY.getTime() - days * 24 * 60 * 60 * 1000));
/** One entry a week, the newest first: `[opportunities, problems]`. */
const weeks = (...all: [number, number][]): DayCounts[] =>
  all.map(([opportunities, problems], i) => ({ day: ago(i * 7 + 2), opportunities, problems }));
const clean = (count: number, each: number) =>
  weeks(...Array<[number, number]>(count).fill([each, 0]));
const step = (days: DayCounts[]) => helpStep(days, WINDOW).step;

describe("how much help a skill gets", () => {
  it("is everything without evidence", () => {
    expect(helpStep([], WINDOW)).toEqual({ step: 1, opportunities: 0, problems: 0 });
  });

  it("goes down with many good checks over many weeks, and says which numbers did it", () => {
    expect(helpStep(clean(5, 5), WINDOW)).toEqual({ step: 2, opportunities: 25, problems: 0 });
    expect(helpStep(clean(10, 5), WINDOW)).toEqual({ step: 3, opportunities: 50, problems: 0 });
  });

  it("stays when there are too few checks, however good", () => {
    expect(step(clean(10, 1))).toBe(1);
    expect(step(clean(5, 4))).toBe(2);
    expect(step(clean(9, 4))).toBe(2);
    expect(step(clean(10, 4))).toBe(3);
  });

  it("never follows from one good week, or from a few", () => {
    expect(step(weeks([200, 0]))).toBe(1);
    expect(step(weeks([100, 0], [100, 0], [100, 0]))).toBe(1);
    expect(step(weeks([100, 0], [1, 0], [1, 0], [1, 0]))).toBe(2);
    expect(step(clean(7, 50))).toBe(2);
    expect(step(clean(8, 50))).toBe(3);
  });

  it("looks at the likely range, not at the rate", () => {
    // 10% both times. Only with 200 checks is the likely range below 20%.
    expect(step(weeks([5, 0], [5, 1], [5, 1], [5, 0]))).toBe(1);
    expect(step(weeks([50, 5], [50, 5], [50, 5], [50, 5]))).toBe(2);
    // 5%: with 80 checks it can still be more than 10%, with 400 it can't.
    expect(
      step(weeks([10, 0], [10, 1], [10, 0], [10, 1], [10, 0], [10, 1], [10, 0], [10, 1])),
    ).toBe(2);
    expect(step(weeks(...Array<[number, number]>(8).fill([50, 2])))).toBe(3);
  });

  it("comes back at the first sign that the last 30 days are worse", () => {
    const good: [number, number] = [20, 0];
    const before = Array<[number, number]>(8).fill(good);
    expect(step(weeks([5, 0], ...before))).toBe(3);
    // 3 of 20 in the last weeks: not proof, but enough to mark places or count again.
    expect(step(weeks([5, 1], [5, 1], [5, 1], [5, 0], ...before))).toBe(2);
    expect(step(weeks([5, 2], [5, 1], [5, 1], [5, 1], ...before))).toBe(1);
  });

  it("comes back when there is hardly any recent evidence", () => {
    const old = clean(12, 20).filter(({ day }) => day < ago(30));
    expect(step(old)).toBe(1);
    expect(step([...old, { day: ago(1), opportunities: 4, problems: 0 }])).toBe(1);
    expect(step([...old, { day: ago(1), opportunities: 5, problems: 0 }])).toBe(3);
  });

  it("ignores what is outside the window", () => {
    const outside = [{ day: ago(90), opportunities: 500, problems: 500 }];
    expect(helpStep([...clean(10, 5), ...outside], WINDOW).problems).toBe(0);
  });
});
