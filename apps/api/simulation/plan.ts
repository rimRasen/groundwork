/**
 * What the simulated juniors do (M6.6), decided before anything is written: which work, which
 * rules apply to it and which of them the first draft breaks. Pure and always the same, and
 * independent of the calendar, so that the counts don't change from month to month.
 */
import type { Playbook, Rule } from "@groundwork/core";
import { type Profile, trueRate } from "./profiles.js";
import { between, pick, type Random, randomFor } from "./random.js";
import {
  CLIENTS,
  EMAIL_TOPICS,
  type EmailPlan,
  WORKPAPER_TOPICS,
  type WorkpaperPlan,
} from "./work.js";

const SEED = "groundwork-1";

/** About 15 client emails and 10 workpapers a month: a little more than one a working day. */
const EMAILS = [13, 17] as const;
const WORKPAPERS = [8, 12] as const;

/**
 * Rules that aren't measured yet (D-030). They are coached and stay unscored here too, so no
 * number may change because of them: they are planned apart, from random numbers of their own.
 */
export const UNSCORED: readonly string[] = ["WP-EVID-01", "WP-EVID-02", "WP-CONC-04"];

/** How the junior deals with a problem once the mentor has flagged it. */
export type Ending = "flag" | "question" | "pointer" | "reveal" | "shortOnTime" | "leave";

export type Opportunity = { rule: string; skill: string; rate: number; broken: boolean };
export type ItemPlan = {
  key: string;
  /** 0 is the junior's first month. */
  month: number;
  work: EmailPlan | WorkpaperPlan;
  /** Every scored rule that applies to the first draft. */
  opportunities: Opportunity[];
  /** The same for the unscored rules: in no number. */
  unscored: Opportunity[];
  endings: ReadonlyMap<string, Ending>;
};

export const brokenRules = ({ opportunities, unscored }: ItemPlan) =>
  new Set([...opportunities, ...unscored].filter((one) => one.broken).map((one) => one.rule));

/** The items of a junior, in the order they are made. */
export function planItems(playbook: Playbook, profile: Profile): ItemPlan[] {
  return Array.from({ length: profile.months }, (_, month) => {
    const random = randomFor(`${SEED}/${profile.key}/${month}`);
    const types = [
      ...Array<"email">(between(random, ...EMAILS)).fill("email"),
      ...Array<"workpaper">(between(random, ...WORKPAPERS)).fill("workpaper"),
    ];
    return shuffled(random, types).map((type, i) =>
      planItem(playbook, profile, month, type, `${SEED}/${profile.key}/${month}/${i}`),
    );
  }).flat();
}

function planItem(
  playbook: Playbook,
  profile: Profile,
  month: number,
  type: "email" | "workpaper",
  key: string,
): ItemPlan {
  const random = randomFor(key);
  const apart = randomFor(`${key}/unscored`);
  const opportunities: Opportunity[] = [];
  const unscored: Opportunity[] = [];
  /** Draws whether the first draft breaks the rule. Each draw is independent of the others. */
  const draw = (rule: Rule) => {
    const isScored = !UNSCORED.includes(rule.id);
    const rate = trueRate(profile, rule, month);
    const isBroken = (isScored ? random : apart)() < rate;
    (isScored ? opportunities : unscored).push({
      rule: rule.id,
      skill: rule.skill,
      rate,
      broken: isBroken,
    });
    return isBroken;
  };
  const rules = playbook.rules.filter((rule) => rule.enabled && rule.applies_to === type);
  const drawAll = (without: Record<string, boolean>) => {
    for (const rule of rules) if (!without[rule.id]) draw(rule);
  };

  let work: ItemPlan["work"];
  if (type === "email") {
    work = {
      type,
      client: pick(random, CLIENTS),
      contact: between(random, 0, 1),
      topic: pick(random, EMAIL_TOPICS),
      asks: random() < 0.75,
      amount: random() < 0.5 ? between(random, 12, 480) * 100 : null,
      attaches: random() < 0.35,
    };
    drawAll({
      "COMM-STR-02": !work.asks,
      "COMM-DIS-01": work.amount === null,
      "COMM-STR-04": !work.attaches,
    });
  } else {
    // Without a conclusion there is none to judge, and a difference on the sheet would then
    // break WP-CONC-03 for certain. So such a sheet has no difference.
    const present = rules.find(({ id }) => id === "WP-CONC-01");
    const isMissing = present !== undefined && draw(present);
    const differs = random() < 0.45;
    work = {
      type,
      topic: pick(random, WORKPAPER_TOPICS),
      amounts: [
        between(random, 400, 1_900) * 100,
        between(random, 200, 900) * 100,
        between(random, 10, 200) * 100,
      ],
      refers: random() < 0.7,
      difference: differs && !isMissing ? between(random, 2, 9) * 100 : null,
    };
    drawAll({
      "WP-CONC-01": true,
      "WP-CONC-02": isMissing,
      "WP-CONC-03": work.difference === null,
      "WP-REF-04": !work.refers,
      // The simulated sheets say in the conclusion what was selected and which list was used.
      ...Object.fromEntries(UNSCORED.map((rule) => [rule, isMissing])),
    });
  }
  const endingsOf = (all: Opportunity[], from: Random) =>
    all.filter((one) => one.broken).map(({ rule }) => [rule, endingOf(profile, from())] as const);
  const endings = new Map([...endingsOf(opportunities, random), ...endingsOf(unscored, apart)]);
  return { key, month, work, opportunities, unscored, endings };
}

function endingOf({ coaching }: Profile, chance: number): Ending {
  let left = chance;
  for (const [ending, share] of Object.entries(coaching) as [Exclude<Ending, "leave">, number][]) {
    left -= share;
    if (left < 0) return ending;
  }
  return "leave";
}

export function shuffled<T>(random: Random, list: readonly T[]): T[] {
  const all = [...list];
  for (let i = all.length - 1; i > 0; i--) {
    const j = between(random, 0, i);
    [all[i], all[j]] = [all[j] as T, all[i] as T];
  }
  return all;
}
