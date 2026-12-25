import { describe, expect, it } from "vitest";
import type { Counts } from "./estimate.js";
import { judgmentOf, type ReviewedDraft, type ReviewMark, spottingOf } from "./judgment.js";

const mark = (right: boolean, certainty: ReviewMark["certainty"] = "fairly_sure") => ({
  ...{ right, certainty },
});
const draft = (caught: boolean[], marks: ReviewMark[] = []): ReviewedDraft => ({
  planted: caught.map((one, i) => ({ rule: `R${i}`, caught: one })),
  marks,
});
const times = <T>(count: number, make: (i: number) => T) =>
  Array.from({ length: count }, (_, i) => make(i));

describe("problems caught", () => {
  it("is a share of the planted problems, with the skill model's range", () => {
    const { found } = judgmentOf([draft([true, true, false]), draft([]), draft([true, true])]);
    expect(found).toMatchObject({ count: 4, of: 5, rate: 0.8 });
    expect(found.range?.low).toBeCloseTo(0.4353, 3);
    expect(found.range?.high).toBeCloseTo(0.9541, 3);
  });

  it("has no rate below 5 problems, but says how many there were", () => {
    const { found } = judgmentOf([draft([true, true, false]), draft([true])]);
    expect(found).toEqual({ count: 3, of: 4, rate: null, range: null });
  });
});

describe("false alarms", () => {
  const fine = draft([]);
  it("is a share of the drafts, so many needless marks in one count once", () => {
    const { falseAlarms } = judgmentOf([
      draft(
        [],
        times(9, () => mark(false)),
      ),
      draft([true], [mark(true), mark(true)]),
      ...[fine, fine, fine],
    ]);
    expect(falseAlarms).toMatchObject({ count: 1, of: 5, rate: 0.2 });
  });

  it("counts a draft with a real problem too, when something else was marked", () => {
    const { falseAlarms } = judgmentOf([draft([true], [mark(true), mark(false)])]);
    expect(falseAlarms).toEqual({ count: 1, of: 1, rate: null, range: null });
  });

  it("doesn't make one wrong mark by a careful reviewer look terrible", () => {
    // It is their only mark: of their marks, 100% would be wrong.
    const { falseAlarms } = judgmentOf([draft([], [mark(false)]), ...times(9, () => fine)]);
    expect(falseAlarms.rate).toBe(0.1);
  });
});

describe("being sure", () => {
  const marks = (right: number, wrong: number, certainty: ReviewMark["certainty"]) => [
    ...times(right, () => mark(true, certainty)),
    ...times(wrong, () => mark(false, certainty)),
  ];
  const of = (...all: ReviewMark[][]) => judgmentOf([draft([], all.flat())]).certainty;

  it("compares the very sure marks with all others", () => {
    const some = of(marks(9, 1, "very_sure"), marks(1, 5, "fairly_sure"), marks(1, 3, "not_sure"));
    expect(some.sure).toMatchObject({ count: 9, of: 10, rate: 0.9 });
    expect(some.lessSure).toMatchObject({ count: 2, of: 10, rate: 0.2 });
    expect(some.sureIsRight).toBe("more_often");
  });

  it("says when being sure is no sign, or the wrong one", () => {
    const same = of(marks(6, 4, "very_sure"), marks(5, 5, "not_sure"));
    expect(same.sureIsRight).toBe("no_clear_difference");
    const reversed = of(marks(2, 8, "very_sure"), marks(9, 1, "not_sure"));
    expect(reversed.sureIsRight).toBe("less_often");
  });

  it("compares nothing with fewer than 5 marks on either side", () => {
    expect(of(marks(4, 0, "very_sure"), marks(0, 9, "not_sure"))).toMatchObject({
      ...{ sure: { count: 4, of: 4, rate: null, range: null }, sureIsRight: null },
    });
    expect(of(marks(9, 0, "very_sure"))).toMatchObject({ sure: { rate: 1 }, sureIsRight: null });
  });
});

// --- Simulated reviewers -------------------------------------------------------------------

/** The same numbers every time (mulberry32). */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** As in data/exercises: 8 drafts with nothing wrong, 19 with 28 problems between them. */
const PLANTED = [
  1, 0, 2, 0, 1, 2, 1, 0, 1, 0, 1, 3, 1, 0, 2, 3, 0, 2, 1, 2, 1, 1, 1, 1, 1, 0, 0,
];
/** Places in a draft that are fine and could be marked. */
const FINE_PLACES = 12;

/** `finds` is the chance to mark a problem, `flags` to mark a place that is fine; `sure` how
 * often they are very sure of a right and of a wrong mark. */
type Reviewer = { finds: number; flags: number; sure: [right: number, wrong: number] };
function review({ finds, flags, sure }: Reviewer, seed = 1) {
  const random = randomFrom(seed);
  const about = (right: boolean) =>
    mark(right, random() < sure[right ? 0 : 1] ? "very_sure" : "not_sure");
  return judgmentOf(
    PLANTED.map((problems) => {
      const caught = times(problems, () => random() < finds);
      const needless = times(FINE_PLACES, () => random() < flags).filter(Boolean);
      const right = caught.filter(Boolean);
      return draft(caught, [...right.map(() => about(true)), ...needless.map(() => about(false))]);
    }),
  );
}
const SEEDS = times(200, (i) => i + 1);
const shareOf = (reviewer: Reviewer, is: (one: ReturnType<typeof review>) => boolean) =>
  SEEDS.filter((seed) => is(review(reviewer, seed))).length / SEEDS.length;

describe("simulated reviewers", () => {
  const all: Reviewer["sure"] = [1, 1];

  it("flagging everything scores badly: every draft is a false alarm, and sure means little", () => {
    const { found, falseAlarms, tellsApart, certainty } = review({
      finds: 1,
      flags: 1,
      sure: all,
    });
    expect(found.rate).toBe(1);
    expect(falseAlarms.rate).toBe(1);
    expect(tellsApart).toBe(false);
    expect(certainty.sure.rate).toBeLessThan(0.1);
  });

  it("flagging nothing scores badly: no false alarm, and nothing caught", () => {
    const { found, falseAlarms, tellsApart, certainty } = review({
      finds: 0,
      flags: 0,
      sure: all,
    });
    expect(found.rate).toBe(0);
    expect(falseAlarms.rate).toBe(0);
    expect(tellsApart).toBe(false);
    expect(certainty).toMatchObject({ sure: { of: 0, rate: null }, sureIsRight: null });
  });

  it("marking at random scores badly, however much is marked", () => {
    for (const chance of [0.02, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 0.95]) {
      const luck = { finds: chance, flags: chance, sure: [0.5, 0.5] } satisfies Reviewer;
      expect(
        shareOf(luck, (one) => one.tellsApart === true),
        `${chance}`,
      ).toBeLessThan(0.03);
    }
  });

  it("a good and a careless one clearly come out differently", () => {
    const good: Reviewer = { finds: 0.85, flags: 0.01, sure: [0.8, 0.2] };
    const careless: Reviewer = { finds: 0.35, flags: 0.08, sure: [0.6, 0.6] };
    expect(shareOf(good, (one) => one.tellsApart === true)).toBeGreaterThan(0.95);
    expect(shareOf(careless, (one) => one.tellsApart === true)).toBeLessThan(0.03);
    // Not only on average: in nearly every pair, both likely ranges lie apart.
    const apart = SEEDS.filter((seed) => {
      const [one, other] = [review(good, seed), review(careless, seed + 1000)];
      const below = (a: typeof one.found, b: typeof one.found) =>
        (a.range?.high ?? 1) < (b.range?.low ?? 0);
      return below(other.found, one.found) && below(one.falseAlarms, other.falseAlarms);
    });
    expect(apart.length / SEEDS.length).toBeGreaterThan(0.8);
  });

  it("says nothing about telling apart until both numbers have 5", () => {
    expect(judgmentOf([]).tellsApart).toBeNull();
    expect(judgmentOf(times(4, () => draft([true, true]))).tellsApart).toBeNull();
    expect(judgmentOf(times(9, () => draft([]))).tellsApart).toBeNull();
    expect(judgmentOf(times(5, () => draft([true]))).tellsApart).toBe(true);
  });
});

describe("following a rule and spotting it", () => {
  const writing = (all: Record<string, [problems: number, opportunities: number]>) =>
    new Map<string, Counts>(
      Object.entries(all).map(([rule, [problems, opportunities]]) => [
        ...([rule, { problems, opportunities }] as const),
      ]),
    );
  /** Five reviews, each with a problem of R0 and one of R1. */
  const reviews = times(5, (i) => draft([i === 0, true]));

  it("looks at the planted problems of the rules that the junior follows, and only at those", () => {
    // R0 is followed: at most 1 problem in 10 checks. R1 isn't.
    expect(spottingOf(reviews, writing({ R0: [1, 10], R1: [2, 10], R9: [0, 50] }))).toMatchObject({
      ...{ rules: 1, count: 1, of: 5, rate: 0.2 },
    });
    expect(spottingOf(reviews, writing({ R0: [0, 5], R1: [0, 5] }))).toMatchObject({
      ...{ rules: 2, count: 6, of: 10, rate: 0.6 },
    });
  });

  it("says nothing without 5 checks of the rule, or 5 planted problems", () => {
    expect(spottingOf(reviews, writing({}))).toBeNull();
    expect(spottingOf(reviews, writing({ R0: [0, 4], R1: [0, 4] }))).toBeNull();
    expect(spottingOf(reviews.slice(1), writing({ R0: [0, 50] }))).toBeNull();
  });
});
