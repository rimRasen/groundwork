/**
 * Help that fades (M6.7, docs/design/fading.md): in which skills a piece of work gives less
 * help, and which of its problems are held back for that. For the junior only: no evidence, no
 * snapshot and no answer to anyone else depends on it.
 *
 * It is decided once, at the first check of the work, and stored. Calculated anew it could
 * change under a check that is on the page: a decided dispute, another check that ends or a
 * rule that gets scored all change the evidence of the days before it.
 */
import {
  type Day,
  type Help,
  type HelpStep,
  helpStep,
  lastDays,
  type Rule,
} from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { lessHelp, skills, type workItems } from "../db/schema.js";
import { LIVE_DAYS, readFirstDrafts } from "../evidence/progress.js";
import { latestVersions } from "../playbook/playbook.js";

type Skill = { id: string; name: string };
type LessStep = Exclude<HelpStep, 1>;

/**
 * The skills with less help from now on. A skill that has only critical or unscored rules is
 * never one of them: the first are never held back, and about the others nobody knows enough.
 */
async function skillsWithLessHelp(
  tx: Transaction,
  junior: { juniorId: string; organizationId: string },
  now: Date,
) {
  const { days } = await readFirstDrafts(tx, junior.juniorId);
  const window = lastDays(now, LIVE_DAYS);
  const rules = (await latestVersions(tx, junior.organizationId)).filter(
    ({ enabled, scored, rule }) => enabled && scored && !isCritical(rule),
  );
  const all = await tx
    .select({ uuid: skills.id, id: skills.key, name: skills.name })
    .from(skills)
    .where(eq(skills.organizationId, junior.organizationId))
    .orderBy(skills.key);
  return all.flatMap(({ uuid, ...skill }) => {
    const own = rules.filter(({ rule }) => rule.skill === skill.id);
    const { step, ...counts } = helpStep(ofSkill(days, uuid), window);
    return step === 1 || own.length === 0 ? [] : [{ uuid, skill, step, ...counts, rules: own }];
  });
}

const ofSkill = (days: ({ skill: string; day: Day } & Omit<Help, "step">)[], uuid: string) =>
  days.filter(({ skill }) => skill === uuid);

const isCritical = ({ severity }: Pick<Rule, "severity">) => severity === "critical";

/** Where the junior's next piece of work gives less help, and the numbers it follows from. */
export function myLessHelp(db: Database, junior: Person, now = new Date()) {
  const about = { juniorId: junior.user.id, organizationId: junior.organization.id };
  return asPerson(db, junior, async (tx) => {
    const less = await skillsWithLessHelp(tx, about, now);
    return {
      skills: less.map(
        ({ skill, step, opportunities, problems }): LessHelp => ({
          ...{ skill, step, opportunities, problems },
        }),
      ),
    };
  });
}

/** Decides for this piece of work. Call it with its first check, before that has results. */
export async function decideHelp(
  tx: Transaction,
  item: Pick<typeof workItems.$inferSelect, "id" | "organizationId" | "juniorId" | "type">,
) {
  const { id: workItemId, organizationId, juniorId, type } = item;
  // The database's time, which a simulation sets.
  const [time] = await tx.execute<{ now: string }>(
    sql`select (extract(epoch from now()) * 1000)::text as now`,
  );
  const less = await skillsWithLessHelp(tx, item, new Date(Number(time?.now)));
  const rows = less.flatMap(({ uuid: skillId, step, opportunities, problems, rules }) => {
    const ruleIds = rules
      .filter(({ rule }) => rule.applies_to === type)
      .map(({ ruleId }) => ruleId);
    const about = { organizationId, juniorId, workItemId, skillId, ruleIds };
    return ruleIds.length > 0 ? [{ ...about, step, opportunities, problems }] : [];
  });
  if (rows.length > 0) await tx.insert(lessHelp).values(rows);
}

/** Gives this piece of work all help, for good. Nothing remembers that it ever had less. */
export const giveAllHelp = (tx: Transaction, workItemId: string) =>
  tx.delete(lessHelp).where(eq(lessHelp.workItemId, workItemId));

export type LessHelp = { skill: Skill; step: LessStep; opportunities: number; problems: number };

/** The skills with less help in this piece of work, and why. Nothing here depends on what a
 * check has found. */
export async function readLessHelp(tx: Transaction, workItemId: string): Promise<LessHelp[]> {
  const rows = await tx
    .select({
      skill: { id: skills.key, name: skills.name },
      step: lessHelp.step,
      opportunities: lessHelp.opportunities,
      problems: lessHelp.problems,
    })
    .from(lessHelp)
    .innerJoin(skills, eq(skills.id, lessHelp.skillId))
    .where(eq(lessHelp.workItemId, workItemId))
    .orderBy(skills.key);
  return rows.map((row) => ({ ...row, step: row.step as LessStep }));
}

/** The step of each rule that can be held back in this piece of work. */
export async function stepsByRule(
  tx: Transaction,
  workItemId: string,
): Promise<Map<string, LessStep>> {
  const rows = await tx
    .select({ step: lessHelp.step, ruleIds: lessHelp.ruleIds })
    .from(lessHelp)
    .where(eq(lessHelp.workItemId, workItemId));
  return new Map(
    rows.flatMap(({ step, ruleIds }) => ruleIds.map((id) => [id, step as LessStep] as const)),
  );
}

type Conversation = {
  rule: Pick<Rule, "severity">;
  /** The check isn't sure that it is a problem. */
  unsure: boolean;
  spotted: boolean;
  dispute: string | null;
  messages: readonly unknown[];
};

/**
 * Whether a problem is held back, and how. Never a critical one, whatever was stored: a rule
 * can become critical later. Never one that the junior has marked, talked about or disputed:
 * they know of it. And never an uncertain one, which is a question and not a problem.
 */
export function heldBack(
  { rule, unsure, spotted, dispute, messages }: Conversation,
  step: LessStep | undefined,
): LessStep | null {
  if (!step || isCritical(rule) || unsure || spotted || dispute || messages.length > 0) return null;
  return step;
}
