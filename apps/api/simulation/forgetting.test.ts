/**
 * Do the repeat rates (M6.8) find what is known to be true? For juniors with a known
 * forgetting rate (forgetting.ts), and for the five of the history, whom coaching doesn't
 * change, so that their repeat rate is simply their error rate.
 *
 * Chance: the seeds are fixed. The limits are calculated, so that a right calculation would
 * fail each comparison with other seeds less than 1 time in 1,000.
 */
import {
  COACHED_OUTCOMES,
  type Followed,
  followUps,
  type Horizon,
  horizons,
  lastingOf,
  summarize,
} from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { playbook } from "../src/labelled/work.js";
import { mostOf } from "./chance.js";
import {
  END,
  forgettingFirm,
  type KnownDraft,
  type KnownHistory,
  SHOWN,
  WORKED_OUT,
} from "./forgetting.js";
import { plannedCoaching } from "./history.js";
import { planItems } from "./plan.js";
import { PROFILES } from "./profiles.js";

type Known = Followed<KnownDraft>;
const FIRMS = 200;
const average = (all: number[]) => all.reduce((sum, one) => sum + one, 0) / all.length;
const follow = (histories: KnownHistory[]) => histories.flatMap((one) => followUps(one, END));
const isAnswered = (horizon: Horizon) => (one: Known) =>
  ["held", "repeated"].includes(one.checks[horizon].state);
/** The true chances of the first drafts that a number is made of. */
const chancesOf = (problems: Known[], horizon: Horizon) =>
  problems
    .filter(isAnswered(horizon))
    .map(({ checks }) => (checks[horizon].draft as KnownDraft).chance);
const isWithin = (value: number, range: { low: number; high: number } | null) =>
  range !== null && value >= range.low && value <= range.high;

const firms = Array.from({ length: FIRMS }, (_, i) => follow(forgettingFirm(`firm-${i}`)));
const workedOut = (one: Known) => one.outcome.startsWith("fixed_after_");
const shown = (one: Known) => one.outcome === "revealed" || one.outcome === "short_on_time";

describe("juniors with a known forgetting rate", () => {
  const [firm = []] = firms;

  it.each(horizons)("one firm's repeat rate has the true one in its range: %s", (horizon) => {
    const { answered, range } = summarize(firm, horizon);
    expect(answered).toBeGreaterThan(100);
    expect(isWithin(average(chancesOf(firm, horizon)), range)).toBe(true);
  });

  /** Where nothing happened in between, the true chance is the very number chosen. */
  it.each([
    ["next", 0],
    ["twoWeeks", 1],
    ["sixWeeks", 2],
  ] as const)("finds the chosen chances by how it was closed: %s", (horizon, step) => {
    for (const [isOne, chances] of [
      [workedOut, WORKED_OUT],
      [shown, SHOWN],
    ] as const) {
      const { opportunities, problems } = summarize(firms.flat().filter(isOne), horizon).alone;
      const truth = chances[step];
      // Four standard errors: a right calculation is outside less than 1 time in 10,000.
      const margin = 4 * Math.sqrt((truth * (1 - truth)) / opportunities);
      expect(opportunities).toBeGreaterThan(100);
      expect(Math.abs(problems / opportunities - truth)).toBeLessThan(margin);
    }
  });

  it.each(horizons)("the ranges hold the truth 9 times in 10, over many firms: %s", (horizon) => {
    const groups = [
      (_: Known) => true,
      ...COACHED_OUTCOMES.map((outcome) => (one: Known) => one.outcome === outcome),
    ];
    for (const isOne of groups) {
      const cells = firms.flatMap((all) => {
        const group = all.filter(isOne);
        const { range } = summarize(group, horizon);
        return range ? [isWithin(average(chancesOf(group, horizon)), range)] : [];
      });
      expect(cells.length).toBeGreaterThan(FIRMS / 2);
      const misses = cells.filter((isHit) => !isHit).length;
      // 90%, and for small counts a Wilson range promises a little less.
      expect(misses).toBeLessThanOrEqual(mostOf(cells.map(() => 0.12)));
    }
  });
});

describe("juniors whom coaching doesn't change", () => {
  const same = (chance: number) =>
    Array.from({ length: FIRMS / 4 }, (_, i) => forgettingFirm(`same-${i}`, chance));

  it.each([0.1, 0.25, 0.45])("repeat a rule as often as they broke it before: %d", (chance) => {
    const { before } = summarize(same(chance).flatMap(follow), "next");
    if (!before) throw new Error("nothing to compare");
    expect(Math.abs(before.repeated / before.compared - before.rate)).toBeLessThan(0.02);
    expect(before.rate).toBeCloseTo(chance, 1);
  });

  it.each([0.1, 0.25, 0.45])("have hardly ever made a rule stick: %d", (chance) => {
    const rules = same(chance).flat();
    const stuck = rules.filter((one) => lastingOf(one) !== null).length;
    expect(stuck / rules.length).toBeLessThan(0.01);
  });
});

/**
 * The five juniors of the history break a rule with the same chance whether they were coached
 * or not. So this is the honest baseline: the repeat rate is their error rate.
 */
describe("the five juniors of the simulated history", () => {
  const NOW = new Date("2026-12-08T10:00:00Z");
  /** One list per junior. Another `luck` gives the same juniors other random numbers. */
  const firmOf = (luck = "") =>
    PROFILES.map((profile) => {
      const items = planItems(playbook, { ...profile, key: `${profile.key}${luck}` as "fast" });
      return plannedCoaching(profile, items, NOW).flatMap((one) => followUps(one, NOW));
    });
  const perJunior = firmOf();
  const withLuck = Array.from({ length: 20 }, (_, i) => firmOf(`-${i}`));

  it.each(horizons)("repeat a rule as often as they break it anyway: %s", (horizon) => {
    // The history that is seeded, all five together. It has bad luck: its juniors broke rules
    // more often than their rates say, so its 90% range can miss. Not by more than chance.
    const problems = perJunior.flat();
    const { answered, repeated } = summarize(problems, horizon);
    const chances = chancesOf(problems, horizon);
    const spread = Math.sqrt(chances.reduce((sum, one) => sum + one * (1 - one), 0)) / answered;
    expect(Math.abs(repeated / answered - average(chances))).toBeLessThan(3.29 * spread);

    // The same juniors with other luck: the ranges hold their error rate as they should.
    const cells = withLuck.flatMap((juniors) =>
      [...juniors, juniors.flat()].map((all) =>
        isWithin(average(chancesOf(all, horizon)), summarize(all, horizon).range),
      ),
    );
    expect(cells.filter((isHit) => !isHit).length).toBeLessThanOrEqual(
      mostOf(cells.map(() => 0.12)),
    );
  });

  it("repeat less than before if they were learning anyway: no proof of coaching", () => {
    const of = (key: string) =>
      summarize(perJunior[PROFILES.findIndex((one) => one.key === key)] ?? [], "sixWeeks").before;
    const change = (key: string) => {
      const before = of(key);
      if (!before) throw new Error(`nothing to compare for ${key}`);
      return before.repeated / before.compared - before.rate;
    };
    expect(change("fast")).toBeLessThan(-0.05);
    expect(change("slipping")).toBeGreaterThan(0.05);
  });
});
