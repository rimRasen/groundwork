/** Which skills a readiness report names, and on what evidence (M7.4). */
import { describe, expect, it } from "vitest";
import type { Month } from "./periods.js";
import { readinessOf } from "./readiness.js";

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
