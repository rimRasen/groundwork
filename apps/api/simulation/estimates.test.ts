/**
 * Does the skill model find the truth? Each simulated junior's real error rates are known
 * (profiles.ts), so what the model reports can be compared with them (M6.6). Without a
 * database: that the services count exactly these first drafts is tested in
 * test/simulated-history.test.ts, and checked again whenever the history is written.
 *
 * How often these tests could fail by chance: the seed is fixed, so either always or never.
 * With another seed, a skill model that is right would fail the comparison of one junior less
 * than once in 1,000 times. The limit is calculated for that below, not chosen.
 */
import {
  type Counts,
  compare,
  estimate,
  hardForEveryone,
  type ReadinessList,
  rangeOf,
  readinessOf,
  wholeMonths,
  Z_CHANGE_OF_TWO,
} from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { playbook } from "../src/labelled/work.js";
import { type Opportunity, planItems } from "./plan.js";
import { HARD_RULE, PROFILES, type Profile, trueRate } from "./profiles.js";

const countsOf = (opportunities: Opportunity[]): Counts => ({
  opportunities: opportunities.length,
  problems: opportunities.filter((one) => one.broken).length,
});
const average = (rates: number[]) => rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
const MONTHS = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const profileOf = (key: Profile["key"]) => PROFILES.find((one) => one.key === key) as Profile;

/** The junior's opportunities per month, for one skill. */
function monthsOf(profile: Profile, skill: string): Opportunity[][] {
  const items = planItems(playbook, profile);
  return Array.from({ length: profile.months }, (_, month) =>
    items
      .filter((item) => item.month === month)
      .flatMap((item) => item.opportunities)
      .filter((one) => one.skill === skill),
  );
}

/** The chance of 0, 1, 2, ... hits when each has its own chance. */
const distribution = (chances: number[]) =>
  chances.reduce(
    (before, chance) =>
      Array.from(
        { length: before.length + 1 },
        (_, k) => (before[k] ?? 0) * (1 - chance) + (before[k - 1] ?? 0) * chance,
      ),
    [1],
  );

type Cell = { missed: boolean; chanceOfMiss: number };

/** Every skill in every month: is the true rate outside the reported range, and how likely
 * was that? A 90% range misses now and then, that is what 90% means. */
function compareWithTruth(worker: Profile, truth: Profile): Cell[] {
  return playbook.skills.flatMap(({ id: skill }) =>
    monthsOf(worker, skill).flatMap((opportunities, month) => {
      const window = wholeMonths(MONTHS[month] as string);
      const day = { day: window.from, ...countsOf(opportunities) };
      const { range } = estimate([day], window, MONTHS[month] as string, null);
      if (!range) return [];
      const rates = opportunities.map(({ rule }) => trueRate(truth, { id: rule, skill }, month));
      const isOutside = (one: { low: number; high: number }) =>
        average(rates) < one.low || average(rates) > one.high;
      const chanceOfMiss = distribution(rates).reduce((sum, chance, problems) => {
        const possible = rangeOf({ opportunities: rates.length, problems });
        return possible && isOutside(possible) ? sum + chance : sum;
      }, 0);
      return [{ missed: isOutside(range), chanceOfMiss }];
    }),
  );
}

/** The most misses that a right model stays within, but for 1 time in 1,000. */
function limitOf(cells: Cell[]): number {
  let left = 1;
  return distribution(cells.map((cell) => cell.chanceOfMiss)).findIndex((chance) => {
    left -= chance;
    return left < 0.001;
  });
}
const missesOf = (cells: Cell[]) => cells.filter((cell) => cell.missed).length;

describe("the reported ranges", () => {
  it.each(PROFILES)("contain the true rates of $name as often as they should", (profile) => {
    const cells = compareWithTruth(profile, profile);
    expect(cells).toHaveLength(profile.months * playbook.skills.length);
    // A range that promises 90% may not miss much more than 1 time in 10.
    expect(average(cells.map((cell) => cell.chanceOfMiss))).toBeLessThan(0.13);
    expect(missesOf(cells)).toBeLessThanOrEqual(limitOf(cells));
  });

  it("would not fit somebody else: the comparison can fail", () => {
    for (const [worker, truth] of [
      ["fast", "steady"],
      ["hard-rule", "plateau"],
      ["steady", "hard-rule"],
    ] as const) {
      const cells = compareWithTruth(profileOf(worker), profileOf(truth));
      expect(missesOf(cells), `${worker} as ${truth}`).toBeGreaterThan(limitOf(cells));
    }
  });
});

describe("what tells the juniors apart", () => {
  const firstAndLast = (key: Profile["key"], skill: string) => {
    const months = monthsOf(profileOf(key), skill).map(countsOf);
    return [months[0], months.at(-1)] as [Counts, Counts];
  };

  it("the fast learner ends far below where they began, in most skills", () => {
    const labels = playbook.skills.map(({ id }) => compare(...firstAndLast("fast", id)));
    expect(labels.filter((label) => label === "improving").length).toBeGreaterThanOrEqual(6);
  });

  it("one skill of the one who plateaus stays where it was, and the others don't", () => {
    expect(compare(...firstAndLast("plateau", "comm.structure"))).toBe("no_clear_change");
    expect(compare(...firstAndLast("plateau", "comm.confidentiality"))).toBe("improving");
    expect(compare(...firstAndLast("plateau", "wp.referencing"))).toBe("improving");
  });

  it("the one who slips after a good start does so in the later three months", () => {
    const months = monthsOf(profileOf("slipping"), "comm.structure");
    const [before, now] = [months.slice(0, 3).flat(), months.slice(3).flat()].map(countsOf);
    expect(compare(before as Counts, now as Counts)).toBe("slipping");
  });

  it("only one rule is hard for everyone", () => {
    const hard = playbook.rules.filter(({ id }) => {
      const perJunior = PROFILES.map((profile) =>
        planItems(playbook, profile)
          // The last three months, about as long as the 90 days the app looks at.
          .filter((item) => item.month >= profile.months - 3)
          .flatMap((item) => item.opportunities)
          .filter((one) => one.rule === id),
      );
      return hardForEveryone(perJunior.map(countsOf));
    });
    expect(hard.map(({ id }) => id)).toEqual([HARD_RULE]);
  });
});

/** The readiness report (M7.4) over all of a junior's months. */
describe("a readiness report of each junior", () => {
  const readinessIn = (key: Profile["key"], skill: string) =>
    readinessOf(
      monthsOf(profileOf(key), skill).map((all, i) => ({
        month: MONTHS[i] as string,
        ...countsOf(all),
      })),
    );
  const listsOf = (key: Profile["key"]) => {
    const lists: Record<ReadinessList, string[]> = { strengths: [], needsSupport: [] };
    for (const { id } of playbook.skills) {
      const { list } = readinessIn(key, id);
      if (list) lists[list].push(id);
    }
    return lists;
  };
  /** The different changes that put a skill in a list. */
  const changesOf = (key: Profile["key"]) => [
    ...new Set(
      playbook.skills
        .map(({ id }) => readinessIn(key, id))
        .filter(({ list, statement }) => list && statement.reason === "change")
        .map(({ statement }) => statement.change?.label),
    ),
  ];

  // The rule everybody fails belongs to this skill, so it is on everyone's list.
  const FOR_ALL = "wp.tickmarks";

  it("names most skills of the fast learner as strengths", () => {
    const { strengths, needsSupport } = listsOf("fast");
    expect(strengths.length).toBeGreaterThanOrEqual(6);
    expect(needsSupport).toEqual([FOR_ALL]);
  });

  it("names the skill that stays where it was for the one who plateaus, and no other", () => {
    const { strengths, needsSupport } = listsOf("plateau");
    expect(needsSupport.sort()).toEqual(["comm.structure", FOR_ALL]);
    expect(strengths.length).toBeGreaterThanOrEqual(6);
  });

  it("names only the hard rule's skill for the one who is good at the rest", () => {
    const { strengths, needsSupport } = listsOf("hard-rule");
    expect(needsSupport).toEqual([FOR_ALL]);
    expect(strengths.length).toBeGreaterThan(0);
  });

  it("names skills that got worse for the one who slips, and none that improved", () => {
    const { needsSupport } = listsOf("slipping");
    expect(needsSupport).toEqual(expect.arrayContaining(["comm.structure", FOR_ALL]));
    expect(changesOf("slipping")).toEqual(["slipping"]);
  });

  it("names more to support than strengths for the slow and steady one", () => {
    const { strengths, needsSupport } = listsOf("steady");
    expect(needsSupport.length).toBeGreaterThan(strengths.length);
  });
});

/**
 * Why the trend looks at three months as well (D-028), calculated exactly and not simulated:
 * 4 points a month are too little to see from one month to the next.
 */
it("a slow and steady learner shows over three months, not from one month to the next", () => {
  const steady = profileOf("steady");
  for (const { id } of playbook.skills) {
    const months = monthsOf(steady, id).map((all) => all.map((one) => one.rate));
    for (const [i, now] of months.slice(1).entries()) {
      expect(chanceOfImproving(months[i] as number[], now)).toBeLessThan(0.1);
    }
  }
  // Three months against three show it more often than not, in the biggest skill.
  const structure = monthsOf(steady, "comm.structure").map((all) => all.map((one) => one.rate));
  const [before, now] = [structure.slice(0, 3).flat(), structure.slice(3).flat()];
  expect(chanceOfImproving(before, now)).toBeGreaterThan(0.5);
});

function chanceOfImproving(before: number[], now: number[]): number {
  const [b, a] = [distribution(before), distribution(now)];
  let total = 0;
  for (const [i, x] of b.entries()) {
    for (const [j, y] of a.entries()) {
      const label = compare(
        { opportunities: before.length, problems: i },
        { opportunities: now.length, problems: j },
        Z_CHANGE_OF_TWO,
      );
      if (label === "improving") total += x * y;
    }
  }
  return total;
}
