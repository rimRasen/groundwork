import { describe, expect, it } from "vitest";
import { type Coached, type Draft, followUps, lastingOf, summarize } from "./lasting.js";

const START = Date.parse("2026-06-01T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const on = (day: number) => new Date(START + day * DAY);
const draft = (day: number, broken = false, work = `work-${day}`): Draft => ({
  ...{ at: on(day), work, broken },
});
/** Closed an hour after the first draft of the same work. */
const coached = (
  day: number,
  outcome: Coached["outcome"] = "fixed_after_flag",
  work = `work-${day}`,
): Coached => ({ at: new Date(on(day).getTime() + DAY / 24), work, outcome });

/** The state of each problem's follow-ups, long after everything. */
const states = (problems: Coached[], drafts: Draft[], now = on(400)) =>
  followUps({ coached: problems, drafts }, now).map(({ checks: c }) => [
    ...[c.next.state, c.twoWeeks.state, c.sixWeeks.state],
  ]);

describe("the follow-ups of a coached problem", () => {
  it("are the next first draft, and the first ones from 2 and from 6 weeks on", () => {
    const drafts = [
      ...[draft(0, true), draft(3), draft(13), draft(15, true), draft(16)],
      ...[draft(41), draft(43), draft(44, true)],
    ];
    const [only] = followUps({ coached: [coached(0)], drafts }, on(400));
    expect(only?.checks.next).toMatchObject({ state: "held", draft: { at: on(3) } });
    expect(only?.checks.twoWeeks).toMatchObject({ state: "repeated", draft: { at: on(15) } });
    expect(only?.checks.sixWeeks).toMatchObject({ state: "held", draft: { at: on(43) } });
  });

  it("start at the moment the conversation was closed, not with the work it was about", () => {
    const closed = { ...coached(2), at: on(2) };
    expect(states([closed], [draft(2, true), draft(2.1)])[0]?.[0]).toBe("held");
    // A draft handed over at the very moment, or before, isn't a follow-up.
    expect(states([closed], [draft(1), draft(2)])[0]?.[0]).toBe("waiting");
  });

  it("include the first moment of a window and not its end", () => {
    const closed = { ...coached(0), at: on(0) };
    const second = (day: number) => states([closed], [draft(day)])[0]?.[1];
    const third = (day: number) => states([closed], [draft(day)])[0]?.[2];
    expect([13.99, 14, 27.99, 28].map(second)).toEqual(["missed", "held", "held", "missed"]);
    expect([41.99, 42, 69.99, 70].map(third)).toEqual(["missed", "held", "held", "missed"]);
  });

  it("that haven't happened are waited for, until it is too late", () => {
    const closed = { ...coached(0), at: on(0) };
    const at = (day: number) => states([closed], [draft(0, true)], on(day))[0];
    expect(at(27)).toEqual(["waiting", "waiting", "waiting"]);
    expect(at(28)).toEqual(["waiting", "missed", "waiting"]);
    expect(at(70)).toEqual(["waiting", "missed", "missed"]);
  });

  it("answer for one problem only: the one closed last", () => {
    const drafts = [draft(0, true), draft(0.02, true), draft(20, true)];
    const problems = [coached(0, "revealed"), coached(0.02, "fixed_after_flag")];
    // In any order of input.
    for (const input of [problems, [...problems].reverse()]) {
      const found = followUps({ coached: input, drafts }, on(400));
      expect(found.map((one) => [one.outcome, one.checks.next.state])).toEqual([
        ["revealed", "shared"],
        ["fixed_after_flag", "repeated"],
      ]);
      expect(found[0]?.checks.twoWeeks.state).toBe("shared");
    }
  });

  it("say when the rule was coached again in between", () => {
    const drafts = [draft(0, true), draft(5, true), draft(16)];
    const [first, second] = followUps(
      { coached: [coached(0), coached(5, "revealed")], drafts },
      on(400),
    );
    expect(first?.checks.next).toMatchObject({ state: "repeated", coachedAgain: false });
    expect(first?.checks.twoWeeks).toMatchObject({ state: "held", coachedAgain: true });
    expect(second?.checks.twoWeeks).toMatchObject({ state: "missed", coachedAgain: false });
  });

  it("are compared with the first drafts before the problem, without the one that had it", () => {
    const drafts = [draft(0), draft(1, true), draft(2), draft(3, true), draft(4)];
    const found = followUps({ coached: [coached(1), coached(3)], drafts }, on(400));
    expect(found.map(({ before }) => before)).toEqual([
      { opportunities: 1, problems: 0 },
      { opportunities: 3, problems: 1 },
    ]);
    // A problem that wasn't in a first draft: everything handed over before it was closed.
    const [later] = followUps({ coached: [coached(3.5)], drafts }, on(400));
    expect(later?.before).toEqual({ opportunities: 4, problems: 2 });
  });
});

describe("the summary", () => {
  /** Problems 100 days apart, each with one follow-up two days later. */
  const pairs = (repeated: boolean[]) =>
    followUps(
      {
        coached: repeated.map((_, i) => coached(i * 100)),
        drafts: repeated.flatMap((again, i) => [draft(i * 100, true), draft(i * 100 + 2, again)]),
      },
      on(10_000),
    );

  it("has counts, and a rate with its likely range from 5 on", () => {
    const four = summarize(pairs([true, false, false, true]), "next");
    expect(four).toMatchObject({ answered: 4, repeated: 2, rate: null, range: null });
    const five = summarize(pairs([true, false, false, true, false]), "next");
    expect(five).toMatchObject({ answered: 5, repeated: 2, rate: 0.4 });
    expect(five.range?.low).toBeCloseTo(0.143, 2);
    expect(five.range?.high).toBeCloseTo(0.727, 2);
  });

  it("counts what has no answer separately, never as a success", () => {
    const drafts = [draft(0, true), draft(0.02, true), draft(1), draft(90, true)];
    const found = followUps({ coached: [coached(0), coached(0.02), coached(90)], drafts }, on(91));
    expect(summarize(found, "next")).toMatchObject({
      ...{ coached: 3, answered: 1, repeated: 0, shared: 1, waiting: 1, missed: 0 },
    });
    expect(summarize(found, "twoWeeks")).toMatchObject({
      ...{ coached: 3, answered: 0, repeated: 0, shared: 0, waiting: 1, missed: 2 },
    });
  });

  it("shows separately where the rule wasn't coached again in between", () => {
    const drafts = [draft(0, true), draft(5, true), draft(16), draft(22, true), draft(60)];
    const found = followUps({ coached: [coached(0), coached(5), coached(22)], drafts }, on(400));
    // Day 16 answers for day 0, with day 5 in between. Day 22 answers for day 5.
    expect(summarize(found, "twoWeeks")).toMatchObject({
      ...{ answered: 2, repeated: 1, alone: { opportunities: 1, problems: 1, range: null } },
    });
  });

  it("compares the same problems before and after", () => {
    const { before } = summarize(pairs([true, false]), "next");
    // The first problem has no earlier first draft, so only the second is compared.
    expect(before).toEqual({ compared: 1, rate: 1, repeated: 0 });
    expect(summarize(pairs([true]), "next").before).toBeNull();
  });
});

describe("what a junior has made stick", () => {
  /** Ten first drafts, all with the problem unless said otherwise, then clean ones. */
  const history = (
    clean: number,
    over: { last?: Coached["outcome"]; every?: number; good?: number } = {},
  ) => {
    const { last, every = 5, good = 0 } = over;
    const isBroken = (i: number) => i >= good;
    return {
      coached: Array.from({ length: 10 }, (_, i) => i)
        .filter(isBroken)
        .map((i) => coached(i, i === 9 ? last : undefined)),
      drafts: [
        ...Array.from({ length: 10 }, (_, i) => draft(i, isBroken(i))),
        ...Array.from({ length: clean }, (_, i) => draft(10 + (i + 1) * every)),
      ],
    };
  };

  it("is a rule that was broken often and not once since the coaching", () => {
    // The draft with the last problem is on neither side: it had to be broken.
    expect(lastingOf(history(10, { good: 3 }))).toEqual({
      since: coached(9).at,
      latest: on(60),
      before: { opportunities: 9, problems: 6 },
      after: { opportunities: 10, problems: 0 },
    });
  });

  it("needs a clean first draft after six weeks", () => {
    expect(lastingOf(history(10, { every: 4 }))).toBeNull();
    expect(lastingOf(history(10, { every: 4.2 }))).not.toBeNull();
  });

  it("needs at least 5 clean first drafts, and 5 before", () => {
    expect(lastingOf(history(4, { every: 20 }))).toBeNull();
    expect(lastingOf(history(5, { every: 20 }))).not.toBeNull();
    const short = history(20);
    const without = (count: number) => ({ ...short, drafts: short.drafts.slice(count) });
    expect(lastingOf(without(4))).not.toBeNull();
    expect(lastingOf(without(5))).toBeNull();
  });

  it("isn't one the junior seldom broke: that long without a problem is chance", () => {
    const drafts = Array.from({ length: 40 }, (_, i) => draft(i * 4, i === 3 || i === 9));
    expect(lastingOf({ coached: [coached(12), coached(36)], drafts })).toBeNull();
  });

  it("ends with the next problem, in a first draft or a later one", () => {
    const again = history(10);
    expect(lastingOf({ ...again, drafts: [...again.drafts, draft(61, true)] })).toBeNull();
    expect(lastingOf({ ...again, coached: [...again.coached, coached(61)] })).toBeNull();
  });

  it("isn't one that was handed in with the problem, or never coached", () => {
    expect(lastingOf(history(10, { last: "overridden" }))).toBeNull();
    expect(lastingOf(history(10, { last: "revealed" }))).not.toBeNull();
    expect(lastingOf({ ...history(10), coached: [] })).toBeNull();
  });
});
