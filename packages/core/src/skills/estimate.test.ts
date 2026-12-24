/** The formulas and worked examples of docs/design/skill-model.md. */
import { describe, expect, it } from "vitest";
import {
  type Counts,
  changeRange,
  compare,
  type DayCounts,
  estimate,
  hardForEveryone,
  independenceOf,
  labelOf,
  rangeOf,
  rateOf,
  trendStart,
} from "./estimate.js";
import { wholeMonths } from "./periods.js";

/** "3 of 20" */
const of = (problems: number, opportunities: number): Counts => ({ problems, opportunities });
const pct = (value: number | undefined) => Math.round((value ?? Number.NaN) * 100);
const rangeIn = (counts: Counts) => {
  const range = rangeOf(counts);
  return [pct(range?.low), pct(range?.high)];
};

describe("the worked examples", () => {
  it.each([
    ["1, November", of(3, 20), 15, [6, 32], "early_signal"],
    ["1, October", of(10, 20), 50, [33, 67], "needs_work"],
    ["3, before the dispute", of(2, 6), 33, [12, 65], "developing_or_needs_work"],
    ["3, after the dispute", of(1, 6), 17, [4, 50], "early_signal"],
  ])("%s", (_, counts, rate, range, label) => {
    expect(pct(rateOf(counts) ?? undefined)).toBe(rate);
    expect(rangeIn(counts)).toEqual(range);
    expect(labelOf(counts)).toBe(label);
  });

  it("1: the trend from October to November", () => {
    const change = changeRange(of(10, 20), of(3, 20));
    expect([pct(change.low), pct(change.high)]).toEqual([-57, -6]);
    expect(compare(of(10, 20), of(3, 20))).toBe("improving");
    expect(compare(of(3, 20), of(10, 20))).toBe("slipping");
  });

  it("1: had October been 5 of 20", () => {
    const change = changeRange(of(5, 20), of(3, 20));
    expect([pct(change.low), pct(change.high)]).toEqual([-34, 15]);
    expect(compare(of(5, 20), of(3, 20))).toBe("no_clear_change");
  });

  it("1: coaching", () => {
    const outcomes = ["fixed_after_question", "fixed_after_pointer", "short_on_time"];
    expect(independenceOf(outcomes.map((outcome) => ({ outcome, count: 1 })))).toEqual({
      fixedYourself: 2,
      closed: 3,
    });
  });

  it("4: three checks are not enough, also when all were fine", () => {
    expect(rateOf(of(0, 3))).toBeNull();
    expect(rangeOf(of(0, 3))).toBeNull();
    expect(labelOf(of(0, 3))).toBe("not_enough_evidence");
  });
});

describe("rate and range", () => {
  it("start at exactly 5 opportunities", () => {
    expect(rateOf(of(0, 4))).toBeNull();
    expect(rateOf(of(0, 5))).toBe(0);
    expect(rangeOf(of(4, 4))).toBeNull();
    expect(rangeOf(of(5, 5))?.high).toBe(1);
    expect(rangeOf(of(0, 5))?.low).toBe(0);
  });

  it("are not rounded", () => {
    expect(rateOf(of(1, 6))).toBe(1 / 6);
    // Solves (rate - x)^2 = 1.645^2 * x(1 - x) / n, which defines the Wilson range.
    for (const [k, n] of [
      [3, 20],
      [1, 6],
      [0, 7],
      [59, 60],
    ] as const) {
      const { low, high } = rangeOf(of(k, n)) as { low: number; high: number };
      for (const x of [low, high]) {
        expect((k / n - x) ** 2).toBeCloseTo((1.645 ** 2 * x * (1 - x)) / n, 12);
      }
    }
  });
});

describe("the label", () => {
  // The fewest checks for each, from docs/spikes/skill-signal.md.
  it.each([
    [0, 24, "strong_or_developing"],
    [0, 25, "strong"],
    [0, 6, "early_signal"],
    [0, 7, "strong_or_developing"],
    [5, 5, "needs_work"],
    [44, 100, "needs_work"],
  ])("%i of %i is %s", (k, n, label) => {
    expect(labelOf(of(k, n))).toBe(label);
  });

  it("is a single Developing from 44 checks on, not earlier", () => {
    const single = (n: number) =>
      Array.from({ length: n + 1 }, (_, k) => labelOf(of(k, n))).includes("developing");
    expect(Array.from({ length: 39 }, (_, i) => i + 5).some(single)).toBe(false);
    expect(single(44)).toBe(true);
  });

  it("is decided by the range itself, not by what is shown of it", () => {
    // Both are shown as 10%.
    const [above, below] = [of(19, 133), of(19, 134)];
    expect([above, below].map((counts) => pct(rangeOf(counts)?.low))).toEqual([10, 10]);
    expect([above, below].map(labelOf)).toEqual(["developing", "strong_or_developing"]);
  });
});

describe("the change", () => {
  it("counts exactly 10 points as 10 points", () => {
    // 0.5 - 0.4 is 0.09999999999999998 to a computer.
    expect(compare(of(500, 1000), of(400, 1000))).toBe("improving");
    expect(compare(of(400, 1000), of(500, 1000))).toBe("slipping");
    expect(compare(of(500, 1000), of(401, 1000))).toBe("no_clear_change");
  });

  it("needs 5 opportunities in both periods", () => {
    expect(compare(of(4, 4), of(0, 100))).toBe("not_enough_evidence");
    expect(compare(of(100, 100), of(0, 4))).toBe("not_enough_evidence");
    expect(compare(of(5, 5), of(0, 5))).toBe("improving");
  });

  it("is never both ways at once, and the same in both directions", () => {
    const opposite = { improving: "slipping", slipping: "improving" } as Record<string, string>;
    for (let i = 0; i <= 12; i++) {
      for (let j = 0; j <= 9; j++) {
        const there = compare(of(i, 12), of(j, 9));
        expect(compare(of(j, 9), of(i, 12))).toBe(opposite[there] ?? there);
      }
    }
  });
});

describe("a junior whose true rate never changes", () => {
  /** The chance of 0, 1, 2, ... problems in `n` opportunities. */
  function chances(n: number, rate: number) {
    let ways = 1;
    return Array.from({ length: n + 1 }, (_, k) => {
      const chance = ways * rate ** k * (1 - rate) ** (n - k);
      ways = (ways * (n - k)) / (k + 1);
      return chance;
    });
  }
  /** The chance of a trend at each true rate, added up over every possible outcome. */
  function falseTrends(before: number, now: number, rates: number[]) {
    const shown: [number, number][] = [];
    for (let i = 0; i <= before; i++) {
      for (let j = 0; j <= now; j++) {
        const label = compare(of(i, before), of(j, now));
        if (label === "improving" || label === "slipping") shown.push([i, j]);
      }
    }
    return rates.map((rate) => {
      const [b, a] = [chances(before, rate), chances(now, rate)];
      return shown.reduce((sum, [i, j]) => sum + (b[i] as number) * (a[j] as number), 0);
    });
  }

  it.each([
    // true rate:  5%   10%   20%   30%   40%   50%
    [5, 5, [0.2, 1.0, 3.8, 5.8, 6.2, 6.1]],
    [10, 10, [0.1, 0.9, 3.0, 3.7, 4.0, 4.2]],
    [20, 20, [0.2, 1.7, 4.5, 5.3, 4.8, 4.3]],
    [40, 40, [1.5, 3.9, 5.1, 4.8, 5.2, 5.7]],
    [60, 60, [1.8, 4.1, 4.6, 5.2, 5.1, 5.5]],
    [20, 5, [1.7, 3.6, 4.2, 4.4, 5.3, 5.6]],
    [20, 40, [1.5, 2.8, 4.5, 4.7, 5.1, 5.5]],
  ])(
    "with %i and %i checks, a trend is shown in at most about 1 month in 16",
    (before, now, expected) => {
      const found = falseTrends(before, now, [0.05, 0.1, 0.2, 0.3, 0.4, 0.5]);
      expect(found.map((chance) => Math.round(chance * 1000) / 10)).toEqual(expected);
    },
  );

  it("even the worst case is below 1 month in 10, with 6 and 7 checks", () => {
    // The rule is the same for a rate and its opposite, and in both directions.
    const rates = Array.from({ length: 50 }, (_, i) => (i + 1) / 100);
    let [worst, worstFrom20] = [0, 0];
    for (let before = 5; before <= 30; before++) {
      for (let now = before; now <= 30; now++) {
        const highest = Math.max(...falseTrends(before, now, rates));
        worst = Math.max(worst, highest);
        if (before >= 20) worstFrom20 = Math.max(worstFrom20, highest);
      }
    }
    expect(worst).toBeCloseTo(0.0923, 4);
    expect(falseTrends(6, 7, [0.5])[0]).toBe(worst);
    expect(worstFrom20).toBeCloseTo(0.066, 4);
  });
});

describe("an estimate", () => {
  const on = (day: string, problems: number, opportunities: number): DayCounts => ({
    day,
    ...of(problems, opportunities),
  });
  const november = wholeMonths("2026-11");
  const trendIn = (days: DayCounts[], since: string | null = "2026-01") =>
    estimate(days, november, "2026-11", since).trend;

  it("counts both ends of the window and nothing outside it", () => {
    const days = [
      on("2026-10-31", 100, 100),
      on("2026-11-01", 1, 2),
      on("2026-11-30", 1, 4),
      on("2026-12-01", 100, 100),
    ];
    expect(estimate(days, november, "2026-11", "2026-10")).toMatchObject(of(2, 6));
  });

  it("without evidence has zeros and nothing else", () => {
    expect(estimate([], november, "2026-11", null)).toEqual({
      ...of(0, 0),
      ...{ rate: null, range: null, label: "not_enough_evidence" },
      trend: { label: "not_enough_evidence", now: null, before: null },
      months: ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((month) => ({
        ...{ month, rate: null, range: null },
        ...of(0, 0),
      })),
    });
  });

  it("lists each month with its own numbers", () => {
    const { months } = estimate(
      [on("2026-10-05", 10, 20), on("2026-11-05", 1, 4)],
      november,
      "2026-11",
      null,
    );
    expect(months.slice(-2)).toEqual([
      { month: "2026-10", ...of(10, 20), rate: 0.5, range: rangeOf(of(10, 20)) },
      { month: "2026-11", ...of(1, 4), rate: null, range: null },
    ]);
  });

  it("compares only months with less than six months of history", () => {
    const days = [on("2026-07-01", 0, 50), on("2026-10-31", 10, 20), on("2026-11-01", 3, 20)];
    expect(trendIn(days, "2026-07")).toEqual({
      label: "improving",
      now: { from: "2026-11", to: "2026-11", ...of(3, 20), rate: 0.15 },
      before: { from: "2026-10", to: "2026-10", ...of(10, 20), rate: 0.5 },
    });
  });

  it.each([
    [19, 20],
    [20, 19],
  ])("compares three months when months have %i and %i checks", (october, now) => {
    const days = [
      ...[on("2026-05-31", 9, 9), on("2026-06-01", 10, 10), on("2026-08-31", 5, 10)],
      ...[on("2026-09-01", 1, 1), on("2026-10-15", 0, october), on("2026-11-30", 0, now)],
      on("2026-12-01", 9, 9),
    ];
    expect(trendIn(days)).toEqual({
      label: "improving",
      now: { from: "2026-09", to: "2026-11", ...of(1, 40), rate: 1 / 40 },
      before: { from: "2026-06", to: "2026-08", ...of(15, 20), rate: 0.75 },
    });
  });

  describe("with 20 checks in both months and six months of history (D-028)", () => {
    const firstMonths = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
    const inMonths = (n: number, problems: number[]) =>
      problems.map((k, i) => on(`${firstMonths[i]}-15`, k, n));
    const quarters = [{ from: "2026-09" }, { from: "2026-06" }];
    const months = [{ from: "2026-11" }, { from: "2026-10" }];

    it.each([
      ["slow learning that no single month shows", [10, 9, 8, 6, 4, 4], "improving", quarters],
      ["a sudden slip that three months don't show", [4, 3, 4, 3, 2, 12], "slipping", months],
      ["both the same way: the longer periods", [14, 14, 14, 12, 14, 2], "improving", quarters],
      [
        "both, against each other: nothing is clear",
        [18, 18, 18, 2, 1, 12],
        "no_clear_change",
        quarters,
      ],
      ["neither", [6, 7, 6, 7, 6, 7], "no_clear_change", quarters],
    ] as const)("%s", (_, problems, label, [now, before]) => {
      expect(trendIn(inMonths(20, [...problems]))).toMatchObject({ label, now, before });
    });

    it("needs more certainty of each, because chance gets two tries", () => {
      // 95% certain, but not 97.5%: enough alone, not enough as one of two.
      const [before, now] = [of(9, 20), of(3, 20)];
      expect(compare(before, now)).toBe("improving");
      const days = inMonths(20, [6, 6, 6, 6, 9, 3]);
      expect(trendIn(days, "2026-07").label).toBe("improving");
      expect(trendIn(days, "2026-06").label).toBe("no_clear_change");
    });

    it("has only the months to go by when the three months before are empty", () => {
      const days = [on("2026-10-15", 9, 20), on("2026-11-15", 3, 20)];
      expect(trendIn(days)).toMatchObject({ label: "improving", now: months[0] });
      expect(trendStart(days, "2026-11", "2026-01")).toBe("2026-10");
    });

    it("knows how far back it looked, also when the months gave the name", () => {
      const days = inMonths(20, [4, 3, 4, 3, 2, 12]);
      expect(trendStart(days, "2026-11", "2026-06")).toBe("2026-06");
      expect(trendStart(days, "2026-11", "2026-07")).toBe("2026-10");
    });

    /** The chance of each label with 20 checks a month. The rarest outcomes, together a few
     * percent, are left out and count as if they were like the others. */
    function chancesOf(rates: number[]) {
      const binomial = (rate: number) => {
        let all = [1];
        for (let i = 0; i < 20; i++) {
          all = [...all, 0].map((x, k) => x * (1 - rate) + (all[k - 1] ?? 0) * rate);
        }
        return all;
      };
      const months = rates.map(binomial);
      const total = { improving: 0, slipping: 0 } as Record<string, number>;
      let seen = 0;
      const sums = months.slice(0, 3).reduce((a, b) => {
        const sum = Array<number>(a.length + b.length - 1).fill(0);
        for (const [i, x] of a.entries()) {
          for (const [j, y] of b.entries()) sum[i + j] = (sum[i + j] as number) + x * y;
        }
        return sum;
      });
      const [c, b, a] = months.slice(3) as [number[], number[], number[]];
      for (const [i, w] of sums.entries()) {
        for (const [j, x] of c.entries()) {
          for (const [k, y] of b.entries()) {
            for (const [l, z] of a.entries()) {
              const chance = w * x * y * z;
              if (chance < 2e-5) continue;
              seen += chance;
              const days = [
                ...[on("2026-06-15", i, 60), on("2026-09-15", j, 20)],
                ...[on("2026-10-15", k, 20), on("2026-11-15", l, 20)],
              ];
              const { label } = trendIn(days, "2026-06");
              total[label] = (total[label] ?? 0) + chance;
            }
          }
        }
      }
      expect(seen).toBeGreaterThan(0.85);
      const { improving = 0, slipping = 0 } = total;
      return { improving: improving / seen, slipping: slipping / seen };
    }

    it("finds a steady learner and a sudden slip, and seldom a change that isn't there", () => {
      expect(chancesOf([0.45, 0.41, 0.37, 0.33, 0.29, 0.25]).improving).toBeGreaterThan(0.2);
      expect(chancesOf([0.15, 0.15, 0.15, 0.15, 0.15, 0.4]).slipping).toBeGreaterThan(0.35);
      const same = chancesOf([0.35, 0.35, 0.35, 0.35, 0.35, 0.35]);
      expect(same.improving + same.slipping).toBeLessThan(0.06);
    });
  });

  it("compares three months from six months of history on, the first one included", () => {
    const days = [on("2026-06-30", 5, 5), on("2026-10-15", 0, 5), on("2026-11-15", 0, 5)];
    expect(trendIn(days, "2026-06").before).toMatchObject({ from: "2026-06", to: "2026-08" });
    expect(trendIn(days, "2026-07").before).toMatchObject({ from: "2026-10", to: "2026-10" });
    expect(trendIn(days, "2026-07").label).toBe("no_clear_change");
  });

  it("chooses the periods by the amount of evidence, never by the problems", () => {
    for (const problems of [0, 1, 19]) {
      const days = [
        on("2026-07-01", 5, 10),
        on("2026-10-01", 0, 20),
        on("2026-11-01", problems, 19),
      ];
      expect(trendIn(days).now).toMatchObject({ from: "2026-09" });
    }
  });

  it("a period with too few checks has no rate, so it is left out", () => {
    expect(trendIn([on("2026-10-01", 4, 4), on("2026-11-01", 1, 5)], "2026-10")).toEqual({
      label: "not_enough_evidence",
      now: { from: "2026-11", to: "2026-11", ...of(1, 5), rate: 0.2 },
      before: null,
    });
  });
});

describe("coaching independence", () => {
  it("leaves out what was neither fixed nor shown", () => {
    const outcomes = {
      ...{ fixed_after_flag: 1, fixed_after_question: 2, fixed_after_pointer: 3 },
      ...{ revealed: 1, short_on_time: 1 },
      ...{ overridden: 10, disputed_upheld: 10, disputed_rejected: 10 },
    };
    const list = Object.entries(outcomes).map(([outcome, count]) => ({ outcome, count }));
    expect(independenceOf(list)).toEqual({ fixedYourself: 6, closed: 8 });
    expect(independenceOf([])).toEqual({ fixedYourself: 0, closed: 0 });
  });
});

describe("hard for everyone", () => {
  const [hard, half, easy, few] = [of(2, 3), of(2, 4), of(0, 9), of(2, 2)];

  it("needs half of the juniors with a problem more than half of the time", () => {
    expect(hardForEveryone([hard, hard, easy, easy])).toEqual({ juniors: 4 });
    expect(hardForEveryone([hard, hard, easy, easy, easy])).toBeNull();
    // Exactly half of the time isn't more than half.
    expect(hardForEveryone([hard, half, half, easy])).toBeNull();
  });

  it("leaves out juniors with fewer than 3 opportunities", () => {
    expect(hardForEveryone([hard, hard, easy, few, few])).toEqual({ juniors: 3 });
    expect(hardForEveryone([easy, easy, easy, few, few, few])).toBeNull();
  });

  it("says nothing about fewer than 3 juniors", () => {
    expect(hardForEveryone([hard, hard, few])).toBeNull();
    expect(hardForEveryone([])).toBeNull();
  });
});
