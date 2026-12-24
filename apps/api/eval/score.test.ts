/** Every expected number here was worked out by hand from docs/eval/targets.md. */
import { likelyRange } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import {
  type Example,
  judgeAgainst,
  type Label,
  precisionAt,
  score,
  type Verdict,
} from "./score.js";

const times = (count: number, label: Label, ...verdicts: Verdict[]): Example[] =>
  Array.from({ length: count }, () => ({ label, verdicts }));

/** 8 of 10 found and 1 of 20 wrongly flagged, with one uncertain answer on each side. */
const mixed = [
  ...times(8, "breaks", "broken"),
  ...times(1, "breaks", "uncertain"),
  ...times(1, "breaks", "followed"),
  ...times(1, "follows", "broken"),
  ...times(1, "follows", "uncertain"),
  ...times(18, "follows", "followed"),
];
const inThreeRuns = (examples: Example[]): Example[] =>
  examples.map(({ label, verdicts: [verdict = "followed"] }) => ({
    label,
    verdicts: [verdict, verdict, verdict],
  }));

describe("the likely range", () => {
  const range = (count: number, total: number) =>
    likelyRange({ opportunities: total, problems: count });

  it("gives the 90% range", () => {
    // 8 of 10: (0.8 + 0.1353 ± 1.645 × 0.15088) / 1.2706
    expect(range(8, 10).low).toBeCloseTo(0.541, 3);
    expect(range(8, 10).high).toBeCloseTo(0.931, 3);
  });

  it("starts at exactly 0 and ends at exactly 1", () => {
    expect(range(0, 20).low).toBe(0);
    expect(range(0, 20).high).toBeCloseTo(0.119, 3); // 2.706 / 22.706
    expect(range(20, 20).high).toBe(1);
  });
});

describe("precisionAt", () => {
  it("gives the table in targets.md: 75% found, 13% wrongly flagged", () => {
    expect(precisionAt(0.5, 0.75, 0.13)).toBeCloseTo(0.85, 2);
    expect(precisionAt(0.2, 0.75, 0.13)).toBeCloseTo(0.59, 2);
    expect(precisionAt(0.1, 0.75, 0.13)).toBeCloseTo(0.39, 2);
    expect(precisionAt(0.05, 0.75, 0.13)).toBeCloseTo(0.23, 2);
  });

  it("doesn't exist when nothing would be flagged", () => {
    expect(precisionAt(0.1, 0, 0)).toBeNull();
  });
});

describe("score", () => {
  it("counts an uncertain answer as neither found nor wrongly flagged", () => {
    const result = score(mixed);
    expect(result.recall).toMatchObject({ count: 8, total: 10, rate: 0.8 });
    expect(result.falseAlarms).toMatchObject({ count: 1, total: 20, rate: 0.05 });
    expect(result.uncertain).toEqual({ breaking: 1, following: 1 });
  });

  it("calculates precision at a 10% problem rate, and at the bad ends of both ranges", () => {
    const { precision } = score(mixed);
    expect(precision?.value).toBeCloseTo(0.64, 5); // 0.08 / (0.08 + 0.045)
    expect(precision?.low).toBeCloseTo(0.235, 2); // 0.0541 / (0.0541 + 0.9 × 0.196)
  });

  it("has no rate without examples", () => {
    expect(score([])).toMatchObject({
      recall: null,
      falseAlarms: null,
      precision: null,
      agreement: null,
      quotes: null,
    });
    const onlyFollowing = score(times(3, "follows", "followed"));
    expect(onlyFollowing.recall).toBeNull();
    expect(onlyFollowing.falseAlarms).toMatchObject({ count: 0, total: 3 });
    expect(onlyFollowing.precision).toBeNull();
  });

  it("counts a problem that wasn't found, whatever the reason", () => {
    const result = score([
      ...times(1, "breaks", "broken"),
      ...times(1, "breaks", "not_judged"),
      ...times(1, "breaks", "not_applicable"),
      ...times(1, "breaks", "followed"),
    ]);
    expect(result.recall).toMatchObject({ count: 1, total: 4 });
  });

  it("keeps work the rule doesn't apply to out of both rates", () => {
    const result = score([
      ...times(4, "follows", "followed"),
      ...times(1, "does_not_apply", "not_applicable"),
      ...times(2, "does_not_apply", "broken"),
      ...times(1, "does_not_apply", "uncertain"),
    ]);
    expect(result.falseAlarms).toMatchObject({ count: 0, total: 4 });
    expect(result.outside).toEqual({ total: 4, flagged: 2, uncertain: 1 });
  });

  it("uses the first run for the rates and all runs for the agreement", () => {
    const result = score([
      { label: "breaks", verdicts: ["broken", "followed", "followed"] },
      { label: "breaks", verdicts: ["followed", "followed", "followed"] },
      { label: "follows", verdicts: ["followed", "followed", "broken"] },
      { label: "follows", verdicts: ["followed", "followed", "followed"] },
    ]);
    expect(result.recall).toMatchObject({ count: 1, total: 2 });
    expect(result.falseAlarms).toMatchObject({ count: 0, total: 2 });
    expect(result.agreement).toMatchObject({ count: 2, total: 4, runs: 3 });
  });

  it("has no agreement after one run", () => {
    expect(score(mixed).agreement).toBeNull();
  });

  it("counts the quotes found among the answers that called the rule broken", () => {
    const result = score([
      ...times(2, "breaks", "broken"),
      ...times(1, "follows", "uncertain"),
      ...times(1, "breaks", "not_judged"),
      ...times(5, "follows", "followed"),
    ]);
    expect(result.quotes).toMatchObject({ count: 3, total: 4 });
  });
});

describe("judgeAgainst", () => {
  const of = (examples: Example[], level: "state" | "count" | "deterministic", heldOut = true) =>
    judgeAgainst(score(examples), level, heldOut);

  it("holds counting to a stricter target than stating", () => {
    const examples = inThreeRuns(mixed);
    expect(of(examples, "state")).toEqual({
      recall: "meets",
      falseAlarms: "meets",
      examples: "meets",
      agreement: "meets",
      quotes: "meets",
      result: "meets",
    });
    // 1 in 20 is 5%, but its range goes up to 20%.
    expect(of(examples, "count")).toMatchObject({ falseAlarms: "fails", result: "fails" });
  });

  it("lets one false alarm in 30 through for counting, as targets.md says", () => {
    const examples = inThreeRuns([
      ...times(8, "breaks", "broken"),
      ...times(2, "breaks", "followed"),
      ...times(1, "follows", "broken"),
      ...times(29, "follows", "followed"),
    ]);
    expect(of(examples, "count").result).toBe("meets");
  });

  it("includes the limits themselves", () => {
    const examples = inThreeRuns([
      ...times(9, "breaks", "broken"),
      ...times(3, "breaks", "followed"),
      ...times(2, "follows", "broken"),
      ...times(18, "follows", "followed"),
    ]);
    expect(of(examples, "state")).toMatchObject({ recall: "meets", falseAlarms: "meets" });
  });

  it("doesn't decide on too few held-out examples", () => {
    const examples = inThreeRuns([
      ...times(9, "breaks", "broken"),
      ...times(40, "follows", "followed"),
    ]);
    expect(of(examples, "state")).toMatchObject({ examples: "fails", result: "too_few" });
    // The minimum is about held-out examples only.
    expect(of(examples, "state", false)).toMatchObject({ examples: "unknown", result: "meets" });
  });

  it("says that a rule fails even when there are too few examples", () => {
    const examples = inThreeRuns([
      ...times(1, "breaks", "broken"),
      ...times(5, "breaks", "followed"),
      ...times(5, "follows", "followed"),
    ]);
    expect(of(examples, "state").result).toBe("fails");
  });

  it("doesn't say that a rule meets everything before three runs", () => {
    expect(of(mixed, "state")).toMatchObject({ agreement: "unknown", result: "unknown" });
    const two = mixed.map((e) => ({ ...e, verdicts: [...e.verdicts, ...e.verdicts] }));
    expect(of(two, "state")).toMatchObject({ agreement: "unknown", result: "unknown" });
  });

  it("asks for the same verdict on 90% of the items to state, 95% to count", () => {
    const changing: Example = { label: "follows", verdicts: ["followed", "followed", "uncertain"] };
    const examples = [
      ...inThreeRuns([...times(10, "breaks", "broken"), ...times(18, "follows", "followed")]),
      changing,
      changing,
    ]; // 28 of 30 = 93%
    expect(of(examples, "state").agreement).toBe("meets");
    expect(of(examples, "count").agreement).toBe("fails");
  });

  it("needs every quote", () => {
    const examples = inThreeRuns([
      ...times(19, "breaks", "broken"),
      ...times(1, "breaks", "not_judged"),
      ...times(40, "follows", "followed"),
    ]);
    expect(of(examples, "state")).toMatchObject({ quotes: "fails", result: "fails" });
  });

  it("allows a deterministic rule no mistake", () => {
    const right = [...times(3, "breaks", "broken"), ...times(3, "follows", "followed")];
    expect(of(inThreeRuns(right), "deterministic").result).toBe("meets");
    const wrong = [...right, ...times(1, "follows", "broken")];
    expect(of(inThreeRuns(wrong), "deterministic")).toMatchObject({
      recall: "meets",
      falseAlarms: "fails",
      result: "fails",
    });
  });

  it("knows nothing about a rule without examples", () => {
    expect(of([], "state")).toEqual({
      recall: "unknown",
      falseAlarms: "unknown",
      examples: "fails",
      agreement: "unknown",
      quotes: "unknown",
      result: "too_few",
    });
  });
});
