/** Which skills a readiness report names, and on what evidence (M7.4). */
import { describe, expect, it } from "vitest";
import { labelOf } from "./estimate.js";
import type { Month } from "./periods.js";
import { readinessOf, tellChange } from "./readiness.js";
import { tellablePeriods } from "./small-counts.js";

/** Months from July 2026 on, each as [problems, opportunities]. */
const months = (...counts: [number, number][]) =>
  counts.map(([problems, opportunities], i) => ({
    month: `2026-${String(7 + i).padStart(2, "0")}` as Month,
    ...{ opportunities, problems },
  }));
const said = (...counts: [number, number][]) => {
  const { list, statement } = readinessOf(months(...counts));
  return list && `${list} ${statement.reason}`;
};

describe("the five simulated profiles", () => {
  it("a fast learner's skill is a strength because it improved, although the whole period is mixed", () => {
    const { list, statement } = readinessOf(months([10, 20], [8, 20], [4, 20], [1, 20], [1, 20]));
    expect(list).toBe("strengths");
    expect(statement).toMatchObject({
      ...{
        reason: "change",
        problems: 24,
        opportunities: 100,
        rate: 0.24,
        label: "developing_or_needs_work",
      },
      change: {
        label: "improving",
        before: { from: "2026-07", to: "2026-09", problems: 22, opportunities: 60 },
        now: { from: "2026-10", to: "2026-11", problems: 2, opportunities: 40 },
      },
    });
  });

  it("slow but steady progress that can't be told from chance is no statement", () => {
    expect(said([5, 20], [5, 20], [4, 20], [4, 20], [3, 20])).toBeNull();
  });

  it("a plateau above 30% needs support, and says nothing about a change", () => {
    const { list, statement } = readinessOf(months([9, 20], [9, 20], [8, 20], [9, 20], [9, 20]));
    expect([list, statement.reason, statement.change]).toEqual(["needsSupport", "level", null]);
    expect(statement).toMatchObject({ problems: 44, opportunities: 100, label: "needs_work" });
  });

  it("a good start and a slip needs support because it changed, although the whole is mixed", () => {
    const { list, statement } = readinessOf(
      months([4, 40], [5, 40], [5, 40], [12, 40], [12, 40], [13, 40]),
    );
    expect([list, statement.reason, statement.label]).toEqual([
      ...["needsSupport", "change", "developing"],
    ]);
    expect(statement.change).toMatchObject({
      ...{ label: "slipping", before: { problems: 14 }, now: { problems: 37 } },
    });
  });

  it("a rule everyone fails shows as a skill that needs support", () => {
    expect(said([6, 8], [5, 8], [6, 8], [6, 8], [5, 8])).toBe("needsSupport level");
  });
});

describe("the level over the whole period", () => {
  it.each([
    // The mock-up's skills (docs/design/screens/report.html).
    ["Confidentiality", [11, 148], "strengths level"],
    ["Sign-offs", [3, 41], "strengths level"],
    ["Arithmetic and agreement", [6, 57], null],
    ["Email structure", [35, 178], null],
    ["Tick marks", [12, 44], null],
    ["Disclaimers and assurance", [41, 90], "needsSupport level"],
    ["Conclusions", [11, 23], "needsSupport level"],
    // Exactly 10% and 20 checks are enough; one check fewer isn't.
    ["at the edge", [2, 20], "strengths level"],
    ["just above 10%", [3, 29], null],
    ["thin and clean", [0, 19], null],
    ["clean", [0, 20], "strengths level"],
    // 2 of 6 is 33%, but could be 12%.
    ["an uncertain weakness", [2, 6], null],
    ["an early signal", [3, 20], null],
  ] as [string, [number, number], string | null][])("%s", (_name, counts, expected) => {
    expect(said(counts)).toBe(expected);
  });

  it("below 5 checks is never a statement, whatever they say", () => {
    for (const counts of [
      [0, 4],
      [4, 4],
      [0, 0],
    ] as [number, number][]) {
      const { list, statement } = readinessOf(months(counts));
      expect(list).toBeNull();
      expect(statement).toMatchObject({ rate: null, range: null, label: "not_enough_evidence" });
    }
    expect(readinessOf([]).list).toBeNull();
  });
});

describe("a change within the period", () => {
  it("is no strength while the later months can still be 'needs work'", () => {
    // 90% to 60%: clearly better, and still a problem more often than not.
    const { list, statement } = readinessOf(months([18, 20], [18, 20], [12, 20], [12, 20]));
    expect([list, statement.reason, statement.change?.label]).toEqual([
      ...["needsSupport", "level", "improving"],
    ]);
  });

  it("for the worse needs support, although the whole period looks fine", () => {
    expect(said([0, 40], [0, 40], [9, 40], [9, 40])).toBe("needsSupport change");
  });

  it("for the worse that can still be 'strong' is in neither list", () => {
    // 0% to 10%, likely from 5% on.
    const { list, statement } = readinessOf(months([0, 60], [6, 60]));
    expect([list, statement.change?.label, statement.label]).toEqual([
      ...[null, "slipping", "strong"],
    ]);
  });

  it("isn't looked for in one month, and needs 5 checks on both sides", () => {
    expect(readinessOf(months([10, 20])).statement.change).toBeNull();
    expect(readinessOf(months([4, 4], [0, 40])).statement.change).toBeNull();
  });

  it("doesn't depend on the order in which the months come", () => {
    const some = months([10, 20], [8, 20], [1, 20], [1, 20]);
    expect(readinessOf([...some].reverse())).toEqual(readinessOf(some));
  });
});

/** D-033: a statement that rests on a change is read with the later months first. */
describe("what is told of a change", () => {
  const changeOf = (...counts: [number, number][]) => {
    const all = months(...counts);
    const { list, statement } = readinessOf(all);
    const { change, label } = statement;
    if (!change) throw new Error("no change");
    return { list, label, change, told: tellChange(change, tellablePeriods(all)) };
  };

  it("a strength has the label of its later months beside the whole period's", () => {
    const { list, label, told } = changeOf([9, 20], [9, 20], [3, 20], [3, 20]);
    expect([list, label]).toEqual(["strengths", "developing_or_needs_work"]);
    expect(told).toMatchObject({
      before: { from: "2026-07", to: "2026-08", problems: 18, opportunities: 40 },
      now: { from: "2026-09", to: "2026-10", problems: 6, opportunities: 40, rate: 0.15 },
    });
    expect(told.now?.label).toBe("strong_or_developing");
    expect(told.now?.range?.low).toBeCloseTo(0.08, 2);
    expect(told.now?.range?.high).toBeCloseTo(0.26, 2);
  });

  it("so has a skill that needs support", () => {
    const { list, label, told } = changeOf([1, 30], [1, 30], [4, 10], [4, 10]);
    expect([list, label]).toEqual(["needsSupport", "strong_or_developing"]);
    expect(told.now).toMatchObject({ problems: 8, opportunities: 20 });
    expect(told.now?.label).toBe("developing_or_needs_work");
  });

  it("a half whose number isn't told has no label either", () => {
    const { list, told } = changeOf([10, 20], [9, 20], [1, 20], [0, 3]);
    expect(list).toBe("strengths");
    expect(told).toMatchObject({ label: "improving", before: { problems: 19 }, now: null });
  });

  it("the label says nothing that the told numbers don't", () => {
    let seed = 11;
    const next = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * below);
    };
    // Every way the small months can have gone, for months that a reader sees in full otherwise.
    const waysOf = (amounts: number[], big: number[]) =>
      amounts.reduce<[number, number][][]>(
        (ways, checks, i) =>
          ways.flatMap((way) =>
            (checks < 5 ? Array.from({ length: checks + 1 }, (_, k) => k) : [big[i] ?? 0]).map(
              (problems): [number, number][] => [...way, [problems, checks]],
            ),
          ),
        [[]],
      );
    let [labels, wouldTell] = [0, 0];
    for (let round = 0; round < 400; round++) {
      const amounts = Array.from({ length: 5 }, () => [1, 2, 3, 4, 20, 20, 20][next(7)] ?? 0);
      const big = amounts.map((checks, i) => (i < 3 ? 12 - next(8) : next(4)) * (checks / 20));
      const isTold = tellablePeriods(months(...amounts.map((n): [number, number] => [0, n])));
      /** For all that a reader is told already: the labels that come with it. */
      const seen = new Map<string, { told: Set<string>; naive: Set<string> }>();
      for (const way of waysOf(amounts, big)) {
        const all = months(...way);
        const { list, statement } = readinessOf(all);
        if (statement.reason !== "change" || !statement.change) continue;
        const totals = all.flatMap((first, i) =>
          all.slice(i).map((last) => {
            const inside = all.filter((one) => one.month >= first.month && one.month <= last.month);
            return isTold({ from: first.month, to: last.month })
              ? inside.reduce((sum, one) => sum + one.problems, 0)
              : null;
          }),
        );
        const known = JSON.stringify([totals, list, statement.label]);
        const entry = seen.get(known) ?? { told: new Set(), naive: new Set() };
        seen.set(known, entry);
        const { now } = tellChange(statement.change, isTold);
        entry.told.add(`${now?.label} ${now?.range?.low} ${now?.range?.high}`);
        entry.naive.add(labelOf(statement.change.now));
        if (now) labels++;
      }
      for (const { told, naive } of seen.values()) {
        expect(told.size, `${amounts}`).toBe(1);
        if (naive.size > 1) wouldTell++;
      }
    }
    // Hiding every label would pass too, and so would months where none gives anything away.
    expect(labels).toBeGreaterThan(100);
    expect(wouldTell).toBeGreaterThan(5);
  });
});
