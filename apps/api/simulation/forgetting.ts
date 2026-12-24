/**
 * Simulated juniors who learn from coaching and then forget, at a known rate (M6.8). The five
 * juniors of the history (profiles.ts) break rules no matter how they were coached, so they
 * can't show whether the repeat rates are calculated correctly. These can. Pure, small and
 * never written to a database.
 *
 * The chances were chosen before the first run and are not to be changed to make a test pass.
 * They are made up: nobody knows how fast juniors forget.
 */
import type { Coached, CoachedOutcome, Draft, RuleHistory } from "@groundwork/core";
import { between, randomFor } from "./random.js";

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-01-01T09:00:00Z");

/** The chance to break a rule less than 2 weeks after the last coaching, up to 6, and later. */
type Forgetting = readonly [soon: number, later: number, latest: number];
/** Before the first coaching. A problem that is handed in as it was teaches nothing. */
const UNTAUGHT = 0.45;
export const WORKED_OUT: Forgetting = [0.1, 0.25, 0.4];
export const SHOWN: Forgetting = [0.25, 0.4, 0.45];

/** How a problem ends, and what is remembered of it. The shares add up to 1. */
const ENDINGS: readonly { outcome: CoachedOutcome; share: number; memory: Forgetting | null }[] = [
  { outcome: "fixed_after_flag", share: 0.25, memory: WORKED_OUT },
  { outcome: "fixed_after_question", share: 0.25, memory: WORKED_OUT },
  { outcome: "fixed_after_pointer", share: 0.15, memory: WORKED_OUT },
  { outcome: "revealed", share: 0.15, memory: SHOWN },
  { outcome: "short_on_time", share: 0.1, memory: SHOWN },
  { outcome: "overridden", share: 0.1, memory: null },
];

const JUNIORS = 8;
const RULES = 4;
const DAYS = 182;
export const END = new Date(START + DAYS * DAY);

/** `chance` is the truth: how likely this first draft was to break the rule. */
export type KnownDraft = Draft & { chance: number };
export type KnownHistory = RuleHistory<KnownDraft> & { junior: string; rule: string };

/**
 * A firm of juniors, each with a few rules that come up every 1 to 7 days for half a year.
 * With `alwaysSame`, coaching changes nothing and each first draft has that chance.
 */
export function forgettingFirm(seed: string, alwaysSame?: number): KnownHistory[] {
  return Array.from({ length: JUNIORS * RULES }, (_, i) => {
    const [junior, rule] = [`junior-${i % JUNIORS}`, `rule-${Math.floor(i / JUNIORS)}`];
    const random = randomFor(`forgetting/${seed}/${junior}/${rule}`);
    const drafts: KnownDraft[] = [];
    const coached: Coached[] = [];
    let memory: { of: Forgetting; since: number } | null = null;
    for (let day = between(random, 1, 7); day < DAYS; day += between(random, 1, 7)) {
      const chance = alwaysSame ?? (memory ? chanceAfter(memory.of, day - memory.since) : UNTAUGHT);
      const at = new Date(START + day * DAY);
      const work = `${junior}/${rule}/${day}`;
      const isBroken = random() < chance;
      drafts.push({ at, work, broken: isBroken, chance });
      if (!isBroken) continue;
      const { outcome, memory: of } = endingFor(random());
      coached.push({ at: new Date(at.getTime() + DAY / 24), work, outcome });
      if (of) memory = { of, since: day + 1 / 24 };
    }
    return { junior, rule, drafts, coached };
  });
}

const chanceAfter = ([soon, later, latest]: Forgetting, days: number) =>
  days < 14 ? soon : days < 42 ? later : latest;

function endingFor(chance: number) {
  let left = chance;
  for (const ending of ENDINGS) {
    left -= ending.share;
    if (left < 0) return ending;
  }
  return ENDINGS[0] as (typeof ENDINGS)[0];
}
