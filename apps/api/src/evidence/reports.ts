/**
 * Readiness reports (M7.4, D-016): what the frozen months of a period show about a junior,
 * for a decision that people make. There is no score, no total and no recommendation, and
 * nothing in it comes from anywhere but `skill_snapshots`, the junior's own comments and, as
 * a yes or no for each skill, whether many juniors find a rule in it hard (D-029).
 *
 * draft (managers only) → shared → commented → final. It can become final once the junior says
 * that they are done, or 7 days after sharing (D-030). Until then a report has no numbers of
 * its own: each reading takes them from the snapshots, so a month corrected after an upheld
 * dispute is right everywhere. Final freezes them (D-024). A draft can be deleted, which leaves
 * a trace. Which step is allowed, and by whom, is enforced by the database as well (last
 * changed by migration `report_rules`).
 */
import {
  monthOf,
  type Period,
  type Readiness,
  rangeOf,
  rateOf,
  readinessOf,
  tellablePeriods,
  tellNumbers,
  wholeMonths,
} from "@groundwork/core";
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { deletedDrafts, numberQuestions, readinessReports, users } from "../db/schema.js";
import { AppError } from "../errors.js";
import {
  MonthText,
  monthsIn,
  readSnapshots,
  type Snapshot,
  skillsHardForMany,
  skillsIn,
  toldEstimate,
} from "./manager-view.js";
import type { Estimate } from "./progress.js";
import { about, type Question, readDatedQuestions } from "./questions.js";
import { logView } from "./view-log.js";

export const ReportPeriod = z.object({ from: MonthText, to: MonthText });
export type ReportPeriod = z.infer<typeof ReportPeriod>;

export const ReportComments = z.object({
  comments: z
    .array(
      z.object({
        section: z.enum(["skills", "strengths", "needs_support"]),
        // PostgreSQL can't store the null character.
        text: z
          .string()
          .trim()
          .min(1)
          .max(2_000)
          .refine((text) => !text.includes(String.fromCharCode(0))),
      }),
    )
    .refine((all) => new Set(all.map((one) => one.section)).size === all.length),
});
export type ReportComments = z.infer<typeof ReportComments>;
export const IsDone = z.object({ done: z.boolean() });

/**
 * Whether at least half of the juniors find a rule in this skill hard, so that a reader looks at the standard
 * and the training too. `false` claims nothing: there may be too few juniors to say it. It
 * never decides which list a skill is in.
 */
type HardForMany = { hardForMany: boolean };
/** A skill in one of the two lists, with the evidence for it. The sentence comes in M7.5. */
export type Statement = { skill: Estimate["skill"] } & Readiness & HardForMany;
type Content = {
  skills: (Estimate & HardForMany)[];
  strengths: Statement[];
  needsSupport: Statement[];
};

/**
 * The content as both read it: without the numbers of problems that rest on fewer than 5
 * checks, and without the totals that would give one away (`tellablePeriods`). Final reports
 * hold all counts, so this is done on every reading and never stored. Which months are small
 * depends on all months of the junior, so that no two reports give one away together; for the
 * months of this report, the counts in it decide.
 */
function toldContent(content: Content, rows: Snapshot[], { from, to }: ReportPeriod) {
  const tellable = new Map(
    content.skills.map(({ skill, months }) => {
      const frozen = new Set(months.map((one) => one.month));
      const others = rows.filter((row) => row.skill.id === skill.id && !frozen.has(row.month));
      return [skill.id, tellablePeriods([...others, ...months])];
    }),
  );
  const isTellable = (skill: Statement["skill"], period: ReportPeriod) =>
    tellable.get(skill.id)?.(period) ?? false;
  const statements = (all: Statement[]) =>
    all.map(({ change, ...one }) => {
      const half = (period: Period) => (isTellable(one.skill, period) ? period : null);
      return {
        ...tellNumbers(one, isTellable(one.skill, { from, to })),
        change: change && {
          label: change.label,
          before: half(change.before),
          now: half(change.now),
        },
      };
    });
  return {
    skills: content.skills.map((one) => ({
      ...toldEstimate(one, { from, to }, (period) => isTellable(one.skill, period)),
      hardForMany: one.hardForMany,
    })),
    strengths: statements(content.strengths),
    needsSupport: statements(content.needsSupport),
  };
}

/** What a final report froze. One from before D-029 doesn't have the field. */
function frozenContent(stored: unknown): Content {
  const { skills, strengths, needsSupport } = stored as Content;
  const complete = <T extends HardForMany>(all: T[]) =>
    all.map((one) => ({ ...one, hardForMany: one.hardForMany ?? false }));
  return {
    skills: complete(skills),
    strengths: complete(strengths),
    needsSupport: complete(needsSupport),
  };
}

/** What a reader must always be told next to the numbers. The web app has the sentences. */
const NOTES = [
  "measured_before_groundworks_help",
  "other_tools_may_have_been_used",
  "people_decide",
  "only_about_written_work",
] as const;
type Note = (typeof NOTES)[number] | "junior_has_not_commented";

/** The report's numbers, from the junior's months as they are now. Skills are in the usual order. */
async function contentOf(
  tx: Transaction,
  { organization }: Person,
  rows: Snapshot[],
  { from, to }: ReportPeriod,
): Promise<Content> {
  const hard = await skillsHardForMany(tx, organization.id, to);
  const content: Content = { skills: [], strengths: [], needsSupport: [] };
  // The trend is the one frozen for the last month, as on the junior's page.
  for (const { skill, trend } of skillsIn(to, rows)) {
    const months = rows
      .filter((row) => row.skill.id === skill.id && row.month >= from && row.month <= to)
      .map(({ month, opportunities, problems }) => ({ month, opportunities, problems }));
    const { list, statement } = readinessOf(months);
    const { opportunities, problems, rate, range, label } = statement;
    const hardForMany = hard.has(skill.id);
    content.skills.push({
      ...{ skill, opportunities, problems, rate, range, label, trend, hardForMany },
      months: months.map((one) => ({ ...one, rate: rateOf(one), range: rangeOf(one) })),
    });
    if (list) content[list].push({ skill, ...statement, hardForMany });
  }
  return content;
}

const manager = alias(users, "manager");
/** The reports this person can read: row-level security leaves out all others. */
function findReports(tx: Transaction, where?: SQL) {
  return tx
    .select({
      report: readinessReports,
      junior: { id: users.id, name: users.name },
      manager: { id: manager.id, name: manager.name },
    })
    .from(readinessReports)
    .innerJoin(users, eq(users.id, readinessReports.juniorId))
    .leftJoin(manager, eq(manager.id, readinessReports.managerId))
    .where(where)
    .orderBy(desc(readinessReports.createdAt), desc(readinessReports.id));
}

const isUuid = (id: string) => z.uuid().safeParse(id).success;
const notFound = () => new AppError("report_not_found", 404);

/** One that isn't theirs, a draft for the junior, and one that doesn't exist: all the same. */
async function findReport(tx: Transaction, id: string) {
  const [found] = isUuid(id) ? await findReports(tx, eq(readinessReports.id, id)) : [];
  if (!found) throw notFound();
  return found;
}

/** For what belongs to a report: the report, if this person can read it. */
export const requireReport = async (tx: Transaction, id: string) =>
  (await findReport(tx, id)).report;

const periodOf = (report: { periodStart: string; periodEnd: string }): ReportPeriod => ({
  from: monthOf(report.periodStart),
  to: monthOf(report.periodEnd),
});

/** And of drafts that were deleted, what is left: the same for the junior and the managers. */
export function listReports(db: Database, person: Person, juniorId?: string) {
  return asPerson(db, person, async (tx) => {
    if (juniorId !== undefined && !isUuid(juniorId)) return { reports: [], deletedDrafts: [] };
    const found = await findReports(
      tx,
      juniorId === undefined ? undefined : eq(readinessReports.juniorId, juniorId),
    );
    const deleted = await tx
      .select({ draft: deletedDrafts, junior: { id: users.id, name: users.name } })
      .from(deletedDrafts)
      .innerJoin(users, eq(users.id, deletedDrafts.juniorId))
      .where(juniorId === undefined ? undefined : eq(deletedDrafts.juniorId, juniorId))
      .orderBy(desc(deletedDrafts.deletedAt), desc(deletedDrafts.id));
    return {
      reports: found.map(({ report, junior }) => ({
        ...{ id: report.id, junior, ...periodOf(report), state: report.state },
        // Tells two reports about the same months apart.
        createdAt: report.createdAt,
      })),
      deletedDrafts: deleted.map(({ draft, junior }) => ({
        ...{ id: draft.id, junior, ...periodOf(draft), deletedAt: draft.deletedAt },
      })),
    };
  });
}

/** A question as a report has it. The day is in UTC. */
type AskedQuestion = Question & {
  askedOn: string;
  /**
   * Up to when it holds this report back, also when that is over. Null when it doesn't: it has
   * an answer, was asked after the junior was done, or the report is final.
   */
  holdsUntil: Date | null;
};
type Report = typeof readinessReports.$inferSelect;

/** Questions about a month of a report that isn't final yet, and what they mean for it. */
async function liveQuestions(tx: Transaction, report: Report) {
  const found = await readDatedQuestions(tx, report.juniorId, about(periodOf(report)));
  return found.map(({ question, askedAt, holdsUntil, isInTime }) => {
    // The database compares the same two moments (`app_readiness_report_steps`).
    const wasDone = report.doneAt !== null && askedAt > report.doneAt;
    const canHold = question.answer === null && !wasDone;
    return { question, askedAt, holdsUntil: canHold ? holdsUntil : null, isInTime };
  });
}

/**
 * Final has the questions it was made final with, by their ids: a later question about the
 * same month doesn't change it, and neither does an answer that came later. A question and
 * its answer can't be changed themselves.
 */
async function questionsOn(tx: Transaction, report: Report): Promise<AskedQuestion[]> {
  const dayOf = (moment: Date) => moment.toISOString().slice(0, 10);
  if (report.state !== "final") {
    return (await liveQuestions(tx, report)).map(({ question, askedAt, holdsUntil }) => ({
      ...{ ...question, askedOn: dayOf(askedAt), holdsUntil },
    }));
  }
  // One from before M7.7 doesn't have the first field, and before D-030 all had an answer.
  type Frozen = { questions?: string[]; unanswered?: string[] };
  const { questions = [], unanswered = [] } = report.content as Frozen;
  if (questions.length === 0) return [];
  const which = inArray(numberQuestions.id, questions);
  return (await readDatedQuestions(tx, report.juniorId, which)).map(({ question, askedAt }) => ({
    ...question,
    ...(unanswered.includes(question.id) ? { answer: null } : {}),
    ...{ askedOn: dayOf(askedAt), holdsUntil: null },
  }));
}

/**
 * The same answer for the junior and their managers, made by the same function (D-013). That
 * a manager opened it is logged for the junior.
 */
export function readReport(db: Database, person: Person, id: string, now = new Date()) {
  return asPerson(db, person, async (tx) => {
    const { report, junior, manager } = await findReport(tx, id);
    const period = periodOf(report);
    const rows = await readSnapshots(tx, [junior.id], now);
    const content =
      report.state === "final"
        ? frozenContent(report.content)
        : await contentOf(tx, person, rows, period);
    const comments = report.comments as ReportComments["comments"];
    const questions = await questionsOn(tx, report);
    // Final without a comment only means that time passed, so the report says so itself.
    const notes: Note[] = [
      ...NOTES,
      ...(report.state !== "draft" && comments.length === 0
        ? (["junior_has_not_commented"] as const)
        : []),
    ];
    if (person.role === "manager") await logView(tx, person, junior.id, report.id);
    return {
      ...{ id: report.id, junior, manager, ...period, state: report.state },
      ...{ notes, ...toldContent(content, rows, period), comments, questions },
      createdAt: report.createdAt,
      sharedAt: report.sharedAt,
      doneAt: report.doneAt,
      finalizedAt: report.finalizedAt,
    };
  });
}

/**
 * Whoever writes or uses a junior's months waits for the others who do (`lockMember` in
 * snapshots.ts takes the same lock). False when the junior isn't this manager's.
 */
export async function lockJunior(tx: Transaction, juniorId: string): Promise<boolean> {
  const [row] = await tx.execute<{ locked: boolean }>(
    sql`select app_lock_junior(${juniorId}::uuid) as locked`,
  );
  return row?.locked ?? false;
}

/**
 * A draft. Both months must be frozen for this junior, so a report never quietly leaves out
 * a month. A draft for the same months is answered again, since it would say the same:
 * pressing twice, or two managers at once, makes one.
 */
export function createReport(
  db: Database,
  person: Person,
  juniorId: string,
  { from, to }: ReportPeriod,
  now = new Date(),
) {
  return asPerson(db, person, async (tx) => {
    if (!isUuid(juniorId) || !(await lockJunior(tx, juniorId))) {
      throw new AppError("junior_not_found", 404);
    }
    const months = monthsIn(await readSnapshots(tx, [juniorId], now));
    const wrong = Object.entries({ from, to })
      .filter(([field, month]) => !months.includes(month) || (field === "to" && month < from))
      .map(([field]) => field);
    if (wrong.length > 0) throw new AppError("invalid_input", 422, undefined, { fields: wrong });

    const { from: periodStart, to: periodEnd } = wholeMonths(from, to);
    const [same] = await tx
      .select({ id: readinessReports.id })
      .from(readinessReports)
      .where(
        and(
          eq(readinessReports.juniorId, juniorId),
          eq(readinessReports.state, "draft"),
          eq(readinessReports.periodStart, periodStart),
          eq(readinessReports.periodEnd, periodEnd),
        ),
      );
    if (same) return same;
    const [report] = await tx
      .insert(readinessReports)
      .values({
        ...{ organizationId: person.organization.id, juniorId, managerId: person.user.id },
        ...{ periodStart, periodEnd, content: {} },
      })
      .returning({ id: readinessReports.id });
    if (!report) throw new Error("the report was not stored");
    return report;
  });
}

/** From here on the junior reads and comments on it. There is no way back to a draft. */
export function shareReport(db: Database, person: Person, id: string) {
  return asPerson(db, person, async (tx) => {
    const { report } = await findReport(tx, id);
    const [shared] = await tx
      .update(readinessReports)
      .set({ state: "shared" })
      .where(and(eq(readinessReports.id, report.id), eq(readinessReports.state, "draft")))
      .returning({ id: readinessReports.id });
    if (!shared) throw new AppError("report_not_a_draft", 409);
    return { state: "shared" as const };
  });
}

/**
 * Deletes a draft that was never shared, by the manager who wrote it (D-030). The database
 * leaves its months and the day for both to read. Waits like the other steps, so that making
 * the same draft again doesn't answer with one that is just going.
 */
export function deleteDraft(db: Database, person: Person, id: string) {
  return asPerson(db, person, async (tx) => {
    const { junior } = await findReport(tx, id);
    if (!(await lockJunior(tx, junior.id))) throw notFound();
    const { report } = await findReport(tx, id);
    if (report.state !== "draft") throw new AppError("report_not_a_draft", 409);
    if (report.managerId !== person.user.id) throw new AppError("not_your_draft", 403);
    // Another manager can share it at this moment, so the condition is in the statement.
    const [deleted] = await tx
      .delete(readinessReports)
      .where(and(eq(readinessReports.id, report.id), eq(readinessReports.state, "draft")))
      .returning({ id: readinessReports.id });
    if (!deleted) throw new AppError("report_not_a_draft", 409);
    return { deleted: true as const };
  });
}

/**
 * Replaces the junior's comments. With none left the report is "shared" again, because
 * "commented" would claim that they had said something.
 */
export function commentOnReport(
  db: Database,
  person: Person,
  id: string,
  { comments }: ReportComments,
) {
  return asPerson(db, person, async (tx) => {
    const { report } = await findReport(tx, id);
    const state = comments.length > 0 ? ("commented" as const) : ("shared" as const);
    const [commented] = await tx
      .update(readinessReports)
      .set({ comments, state })
      .where(
        and(
          eq(readinessReports.id, report.id),
          inArray(readinessReports.state, ["shared", "commented"]),
        ),
      )
      .returning({ id: readinessReports.id });
    if (!commented) throw new AppError("report_final", 409);
    return { state };
  });
}

/**
 * The junior says that they are done, or takes it back while the report isn't final (D-030).
 * Saying it twice keeps the first moment, because it decides which questions still hold the
 * report back. Takes the lock of `finalizeReport`, which reads both.
 */
export function setDone(
  db: Database,
  person: Person,
  id: string,
  { done }: z.infer<typeof IsDone>,
) {
  return asPerson(db, person, async (tx) => {
    await tx.execute(sql`select app_lock_me()`);
    const { report } = await findReport(tx, id);
    const [changed] = await tx
      .update(readinessReports)
      .set({ doneAt: done ? sql`coalesce(${readinessReports.doneAt}, now())` : null })
      .where(
        and(
          eq(readinessReports.id, report.id),
          inArray(readinessReports.state, ["shared", "commented"]),
        ),
      )
      .returning({ id: readinessReports.id });
    if (!changed) throw new AppError("report_final", 409);
    return { done };
  });
}

/**
 * Freezes the numbers. The junior is locked before they are read, so a dispute about these
 * months is either decided already, and in them, or finds a final report and leaves the
 * months alone (D-024). In the same way a question, an answer and "I'm done" are either seen
 * here or find a final report. A question without an answer holds the report back for ten
 * working days; after that the report says that it had none. The database checks all of it too.
 */
export function finalizeReport(db: Database, person: Person, id: string, now = new Date()) {
  return asPerson(db, person, async (tx) => {
    const { junior } = await findReport(tx, id);
    if (!(await lockJunior(tx, junior.id))) throw notFound();
    // Read again: it may have become final while this waited.
    const { report } = await findReport(tx, id);
    if (report.state === "final") throw new AppError("report_final", 409);
    const period = periodOf(report);
    const questions = await liveQuestions(tx, report);
    if (questions.some((one) => one.holdsUntil !== null && one.isInTime)) {
      throw new AppError("unanswered_question", 409);
    }
    const content = {
      ...(await contentOf(tx, person, await readSnapshots(tx, [junior.id], now), period)),
      questions: questions.map(({ question }) => question.id),
      unanswered: questions
        .filter(({ question }) => question.answer === null)
        .map(({ question }) => question.id),
    };
    const [final] = await tx
      .update(readinessReports)
      .set({ state: "final", content })
      .where(
        and(
          eq(readinessReports.id, report.id),
          inArray(readinessReports.state, ["shared", "commented"]),
          sql`(${readinessReports.doneAt} is not null
            or ${readinessReports.sharedAt} <= now() - interval '7 days')`,
        ),
      )
      .returning({ id: readinessReports.id });
    if (!final) throw new AppError("waiting_for_junior", 409);
    return { state: "final" as const };
  });
}
