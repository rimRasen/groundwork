/**
 * What the evidence events say about a junior's skills (M6.2, docs/design/skill-model.md).
 * The arithmetic is in packages/core (`skills/estimate.ts`); here the events are read.
 */
import {
  type Counts,
  type Days,
  estimate,
  hardForEveryone,
  independenceOf,
  lastDays,
  lastFinishedMonth,
  type Month,
  monthOf,
  type SkillNumbers,
  trendStart,
  wholeMonths,
} from "@groundwork/core";
import { and, asc, between, eq, inArray, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { evidenceEvents, rules, skills } from "../db/schema.js";

/** How far back the live view looks. */
export const LIVE_DAYS = 90;

export type Estimate = { skill: { id: string; area: string; name: string } } & SkillNumbers;

/** The day in UTC, as in core's `Day`. The one place that decides on which day an event is. */
const day = sql<string>`to_char(${evidenceEvents.occurredAt} at time zone 'UTC', 'YYYY-MM-DD')`;
const counts = {
  opportunities: sql<number>`count(*)::int`,
  problems: sql<number>`(count(*) filter (where ${evidenceEvents.result} = 'error'))::int`,
};
/** Coached but not scored events are in no number at all (D-019). */
export const isScored = inArray(evidenceEvents.status, ["counted", "corrected"]);
const firstDrafts = and(eq(evidenceEvents.kind, "first_draft"), isScored);

/** The junior's first drafts per skill and day, and the month of the first one of all. */
export async function readFirstDrafts(tx: Transaction, juniorId: string) {
  const days = await tx
    .select({ skill: evidenceEvents.skillId, day, ...counts })
    .from(evidenceEvents)
    .where(and(eq(evidenceEvents.juniorId, juniorId), firstDrafts))
    .groupBy(evidenceEvents.skillId, sql`2`)
    .orderBy(sql`2`);
  return { days, since: days[0] ? monthOf(days[0].day) : null };
}

/** The junior's own first drafts by rule. Only their numbers about AI drafts compare rules
 * (M15.3), for the junior alone. */
export async function countOwnRules(
  tx: Transaction,
  juniorId: string,
  window: Days,
): Promise<Map<string, Counts>> {
  const all = await tx
    .select({ rule: rules.key, ...counts })
    .from(evidenceEvents)
    .innerJoin(rules, eq(rules.id, evidenceEvents.ruleId))
    .where(
      and(eq(evidenceEvents.juniorId, juniorId), firstDrafts, between(day, window.from, window.to)),
    )
    .groupBy(rules.key);
  return new Map(all.map(({ rule, ...own }) => [rule, own]));
}

/** One skill's numbers for a finished month, and the first month its trend depends on. */
export async function estimateMonth(
  tx: Transaction,
  juniorId: string,
  skillId: string,
  month: Month,
) {
  const { days, since } = await readFirstDrafts(tx, juniorId);
  const own = days.filter((one) => one.skill === skillId);
  return {
    ...estimate(own, wholeMonths(month), month, since),
    trendStart: trendStart(own, month, since),
  };
}

/**
 * One estimate for every skill of the organization, also without evidence. `month` is the
 * finished month the trend is about: for a snapshot (M6.3) the month that is the window.
 * Works for the junior and for a job; row-level security keeps to the organization.
 */
export async function estimateSkills(
  tx: Transaction,
  juniorId: string,
  window: Days,
  month: Month,
): Promise<Estimate[]> {
  const all = await tx
    .select({ uuid: skills.id, id: skills.key, area: skills.area, name: skills.name })
    .from(skills)
    .orderBy(asc(skills.key));
  const { days, since } = await readFirstDrafts(tx, juniorId);
  return all.map(({ uuid, ...skill }) => ({
    skill,
    ...estimate(
      days.filter((one) => one.skill === uuid),
      window,
      month,
      since,
    ),
  }));
}

/** For the junior only: how they got to the fix is never shown to a manager (D-013). */
async function readIndependence(tx: Transaction, juniorId: string, window: Days) {
  const outcomes = await tx
    .select({ outcome: sql<string>`${evidenceEvents.outcome}`, count: sql<number>`count(*)::int` })
    .from(evidenceEvents)
    .where(
      and(
        eq(evidenceEvents.juniorId, juniorId),
        eq(evidenceEvents.kind, "coaching"),
        isScored,
        between(day, window.from, window.to),
      ),
    )
    .groupBy(evidenceEvents.outcome);
  return independenceOf(outcomes);
}

/** The junior's own live numbers. */
export function myProgress(db: Database, junior: Person, now = new Date()) {
  const window = lastDays(now, LIVE_DAYS);
  return asPerson(db, junior, async (tx) => ({
    window,
    skills: await estimateSkills(tx, junior.user.id, window, lastFinishedMonth(now)),
    coaching: await readIndependence(tx, junior.user.id, window),
  }));
}

/**
 * The rules most juniors of the organization struggle with, and how many had enough checks
 * to say so. Nothing in the answer is about one of them. Needs a transaction that acts as
 * the system: a person reads nobody else's events. A request asks the database function
 * `app_hard_for_everyone` instead, which a test compares with this one.
 */
export async function rulesHardForEveryone(tx: Transaction, window: Days) {
  const perJunior = await tx
    .select({ rule: rules.key, ...counts })
    .from(evidenceEvents)
    .innerJoin(rules, eq(rules.id, evidenceEvents.ruleId))
    .where(and(firstDrafts, between(day, window.from, window.to)))
    .groupBy(rules.key, evidenceEvents.juniorId)
    .orderBy(asc(rules.key));
  const byRule = new Map<string, Counts[]>();
  for (const { rule, ...one } of perJunior) byRule.set(rule, [...(byRule.get(rule) ?? []), one]);
  return [...byRule].flatMap(([id, juniors]) => {
    const hard = hardForEveryone(juniors);
    return hard ? [{ id, ...hard }] : [];
  });
}
