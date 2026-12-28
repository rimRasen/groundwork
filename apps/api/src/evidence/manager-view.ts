/**
 * What a manager sees of a junior (M7.1, D-013), and the junior under "What my manager
 * sees". Both get it from `managerView`, so there is one answer and not two that have to be
 * kept the same. Everything comes from the frozen months in `skill_snapshots` and from what
 * the junior shared: never from evidence, checks or conversations, which row-level security
 * doesn't let a manager read either.
 */
import {
  addMonths,
  type EmailContent,
  estimate,
  lastFinishedMonth,
  type Month,
  monthOf,
  tellablePeriods,
  tellNumbers,
  type WorkpaperContent,
  wholeMonths,
} from "@groundwork/core";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { managerAssignments, skillSnapshots, skills, users } from "../db/schema.js";
import { AppError } from "../errors.js";
import { latestVersions } from "../playbook/playbook.js";
import { type SheetForOthers, sheetForOthers } from "../work/shown-sheet.js";
import type { Estimate } from "./progress.js";
import { about, readQuestions, unanswered } from "./questions.js";
import { logView } from "./view-log.js";

export const MonthText = z.string().regex(/^2\d{3}-(0[1-9]|1[0-2])$/);
export const ChosenMonth = z.object({ month: MonthText.optional() });

/** The last finished month, unless another finished one was chosen. */
function finishedMonth(now: Date, chosen?: Month): Month {
  const last = lastFinishedMonth(now);
  if (chosen !== undefined && chosen > last) {
    throw new AppError("invalid_input", 422, undefined, { fields: ["month"] });
  }
  return chosen ?? last;
}

/** The frozen months of these juniors, up to the last finished one. */
export async function readSnapshots(tx: Transaction, juniorIds: string[], now: Date) {
  const last = lastFinishedMonth(now);
  const rows = await tx
    .select({
      juniorId: skillSnapshots.juniorId,
      skill: { id: skills.key, area: skills.area, name: skills.name },
      month: skillSnapshots.month,
      opportunities: skillSnapshots.opportunities,
      problems: skillSnapshots.problems,
      trend: skillSnapshots.trend,
    })
    .from(skillSnapshots)
    .innerJoin(skills, eq(skills.id, skillSnapshots.skillId))
    .where(inArray(skillSnapshots.juniorId, juniorIds))
    .orderBy(asc(skills.key), asc(skillSnapshots.month));
  return rows
    .map((row) => ({ ...row, month: monthOf(row.month) }))
    .filter((row) => row.month <= last);
}
export type Snapshot = Awaited<ReturnType<typeof readSnapshots>>[number];

/** The months to choose from, newest first. */
export const monthsIn = (rows: Snapshot[]): Month[] =>
  [...new Set(rows.map((row) => row.month))].sort().reverse();

/**
 * One junior's skills in a month, from their frozen counts, before anything is left out for
 * managers. Only skills with a row for that
 * month, so "nothing happened" (zeros) and "not frozen" (no skill) stay different.
 *
 * The name of the trend is the frozen one. The two periods behind it aren't stored, so they
 * are added up from the frozen months. Those can differ a little from the events the trend
 * was named from; when they no longer lead to the same name, the periods are left out
 * instead of contradicting it.
 */
export function skillsIn(month: Month, rows: Snapshot[]): Estimate[] {
  const since = rows
    .filter((row) => row.opportunities > 0)
    .map((row) => row.month)
    .sort()[0];
  return rows
    .filter((row) => row.month === month)
    .map(({ skill, trend }) => {
      const counts = rows
        .filter((row) => row.skill.id === skill.id)
        .map((row) => ({ ...row, day: wholeMonths(row.month).from }));
      const numbers = estimate(counts, wholeMonths(month), month, since ?? null);
      return {
        skill,
        ...numbers,
        trend:
          numbers.trend.label === trend ? numbers.trend : { label: trend, now: null, before: null },
      };
    });
}

/**
 * An estimate as managers read it, and the junior where they see what managers see: without
 * the numbers of problems that rest on fewer than 5 checks, and without the totals that would
 * give one away (`tellablePeriods`). The number of checks, the label and the trend's name stay.
 */
export function toldEstimate(
  { trend, months, ...estimate }: Estimate,
  period: { from: Month; to: Month },
  isTellable: ReturnType<typeof tellablePeriods>,
) {
  const periodOf = (one: Estimate["trend"]["now"]) => (one && isTellable(one) ? one : null);
  return {
    ...tellNumbers(estimate, isTellable(period)),
    trend: { label: trend.label, now: periodOf(trend.now), before: periodOf(trend.before) },
    months: months.map((one) => tellNumbers(one, isTellable({ from: one.month, to: one.month }))),
  };
}
export type ToldEstimate = ReturnType<typeof toldEstimate>;

/** `skillsIn` for a manager. Takes all rows of the junior, because the totals depend on them. */
const toldSkillsIn = (month: Month, rows: Snapshot[]): ToldEstimate[] =>
  skillsIn(month, rows).map((one) =>
    toldEstimate(
      one,
      { from: month, to: month },
      tellablePeriods(rows.filter((row) => row.skill.id === one.skill.id)),
    ),
  );

/** The juniors assigned to this manager now. */
function assignedJuniors(tx: Transaction, manager: Person, juniorId?: string) {
  return tx
    .select({ id: users.id, name: users.name })
    .from(managerAssignments)
    .innerJoin(users, eq(users.id, managerAssignments.juniorId))
    .where(
      and(
        eq(managerAssignments.managerId, manager.user.id),
        eq(managerAssignments.organizationId, manager.organization.id),
        juniorId === undefined ? undefined : eq(managerAssignments.juniorId, juniorId),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
}

export function listMyJuniors(db: Database, manager: Person) {
  return asPerson(db, manager, (tx) => assignedJuniors(tx, manager));
}

export function teamOverview(db: Database, manager: Person, chosen?: Month, now = new Date()) {
  const month = finishedMonth(now, chosen);
  return asPerson(db, manager, async (tx) => {
    const juniors = await assignedJuniors(tx, manager);
    const rows = await readSnapshots(
      tx,
      juniors.map((junior) => junior.id),
      now,
    );
    return {
      month,
      months: monthsIn(rows),
      juniors: juniors.map((junior) => ({
        ...junior,
        skills: toldSkillsIn(
          month,
          rows.filter((row) => row.juniorId === junior.id),
        ),
      })),
      /** Written in M7.5. */
      summary: null,
    };
  });
}

/** The submitted version of an email or a workpaper. */
type SharedWork =
  | { type: "email"; content: EmailContent }
  | { type: "workpaper"; content: WorkpaperContent };
type SharedSheet = { id: string; type: "workpaper"; title: string | null; note: string } & {
  sheet: SheetForOthers;
};
type SharedExample = { id: string; title: string | null; note: string } & SharedWork;

/** Nobody but the junior can read the work, so the database hands out this much of it. */
async function readSharedWork(tx: Transaction, juniorId: string) {
  const rows = await tx.execute<SharedExample>(
    sql`select id, type, title, note, content from app_shared_examples(${juniorId}::uuid)`,
  );
  const sharedExamples: SharedExample[] = [];
  /** Workpapers that aren't in our template, which the pages can't draw yet (M17.6). */
  const sharedSheets: SharedSheet[] = [];
  for (const row of rows) {
    if (row.type === "email") {
      sharedExamples.push(row);
      continue;
    }
    const { id, type, title, note } = row;
    const { content, sheet } = sheetForOthers(row.content);
    if (sheet) sharedSheets.push({ id, type, title, note, sheet });
    else if (content) sharedExamples.push({ id, type, title, note, content });
  }
  return { sharedExamples, ...(sharedSheets.length > 0 ? { sharedSheets } : {}) };
}

/** The one answer about a junior, for their manager and for themselves. */
async function managerView(
  tx: Transaction,
  junior: { id: string; name: string },
  month: Month,
  now: Date,
) {
  const rows = await readSnapshots(tx, [junior.id], now);
  return {
    junior,
    month,
    months: monthsIn(rows),
    skills: toldSkillsIn(month, rows),
    ...(await readSharedWork(tx, junior.id)),
    // Those about this month, and every one that waits for an answer: nothing else tells a
    // manager that there is one.
    questions: await readQuestions(
      tx,
      junior.id,
      or(unanswered, about({ from: month, to: month })),
    ),
  };
}

/** A junior of another firm, of another manager now, and one who doesn't exist: the same. */
async function findJunior(tx: Transaction, manager: Person, juniorId: string) {
  const id = z.uuid().safeParse(juniorId);
  const [junior] = id.success ? await assignedJuniors(tx, manager, id.data) : [];
  if (!junior) throw new AppError("junior_not_found", 404);
  return junior;
}

/**
 * The months a report can be about, and whether a check has counted in the last six. For the
 * form that makes a report: it doesn't open the junior's page, so nothing is logged.
 */
export function monthsForReport(db: Database, manager: Person, juniorId: string, now = new Date()) {
  return asPerson(db, manager, async (tx) => {
    const junior = await findJunior(tx, manager, juniorId);
    const rows = await readSnapshots(tx, [junior.id], now);
    const sixMonthsAgo = addMonths(lastFinishedMonth(now), -5);
    return {
      months: monthsIn(rows),
      hasChecks: rows.some((row) => row.opportunities > 0 && row.month >= sixMonthsAgo),
    };
  });
}

/** For a manager. The junior sees that they opened it (view-log.ts). */
export function juniorForManager(
  db: Database,
  manager: Person,
  juniorId: string,
  chosen?: Month,
  now = new Date(),
) {
  const month = finishedMonth(now, chosen);
  return asPerson(db, manager, async (tx) => {
    const junior = await findJunior(tx, manager, juniorId);
    const view = await managerView(tx, junior, month, now);
    await logView(tx, manager, junior.id);
    return view;
  });
}

/** For the junior: the same, about themselves. */
export function myManagerView(db: Database, junior: Person, chosen?: Month, now = new Date()) {
  const month = finishedMonth(now, chosen);
  const { id, name } = junior.user;
  return asPerson(db, junior, (tx) => managerView(tx, { id, name }, month, now));
}

/**
 * The rules that were hard for everyone in the 90 days up to the end of the month, by their
 * id. The database counts, because no person can read the events of others, and it leaves out
 * rules with too few juniors (`app_hard_for_everyone` in migration `manager_visibility`).
 */
async function readHardRules(tx: Transaction, organizationId: string, month: Month) {
  const hard = await tx.execute<{ rule: string; juniors: number }>(
    sql`select rule, juniors from app_hard_for_everyone(${wholeMonths(month).from}::date)`,
  );
  const juniors = new Map([...hard].map((one) => [one.rule, one.juniors]));
  const rules = await latestVersions(tx, organizationId);
  return rules.flatMap(({ ruleId, id, rule }) => {
    const count = juniors.get(ruleId);
    return count === undefined
      ? []
      : [{ id, title: rule.title, skill: rule.skill, juniors: count }];
  });
}

export function hardForEveryoneIn(db: Database, person: Person, chosen?: Month, now = new Date()) {
  const month = finishedMonth(now, chosen);
  return asPerson(db, person, async (tx) => ({
    month,
    rules: await readHardRules(tx, person.organization.id, month),
  }));
}

/** The skills with such a rule (D-029), and nothing about which rule or how many juniors. */
export async function skillsHardForMany(
  tx: Transaction,
  organizationId: string,
  month: Month,
): Promise<ReadonlySet<string>> {
  return new Set((await readHardRules(tx, organizationId, month)).map((rule) => rule.skill));
}
