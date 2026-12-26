/**
 * A junior questions a skill's number, and one of their managers answers (M7.7). A question
 * is about whole months: the one shown on the manager's page, or all of a report. Until it is
 * answered, and for ten working days at most (D-030), no report that covers one of these
 * months becomes final; `finalizeReport` and the database both see to it.
 */
import { monthOf, wholeMonths } from "@groundwork/core";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson } from "../db/request.js";
import { numberQuestions, skills } from "../db/schema.js";
import { AppError } from "../errors.js";
import { MonthText, readSnapshots } from "./manager-view.js";
import { unanswered } from "./questions.js";
import { lockJunior, requireReport } from "./reports.js";

const Text = z
  .string()
  .trim()
  .min(1)
  .max(1_000)
  // PostgreSQL can't store the null character.
  .refine((text) => !text.includes(String.fromCharCode(0)));

export const NewQuestion = z
  .object({
    skill: z.string(),
    month: MonthText.optional(),
    reportId: z.string().optional(),
    text: Text,
  })
  .refine((one) => (one.month === undefined) !== (one.reportId === undefined), {
    path: ["month"],
  });
export type NewQuestion = z.infer<typeof NewQuestion>;
export const Answer = z.object({ text: Text });

export function askAboutNumber(
  db: Database,
  junior: Person,
  { skill, month, reportId, text }: NewQuestion,
  now = new Date(),
) {
  return asPerson(db, junior, async (tx) => {
    // Whoever makes a report final locks the same row (`app_lock_junior`), so this question
    // is either seen by them or finds a final report.
    await tx.execute(sql`select app_lock_me()`);
    let period = { from: month ?? "", to: month ?? "" };
    if (reportId !== undefined) {
      const report = await requireReport(tx, reportId);
      if (report.state === "final") throw new AppError("report_final", 409);
      period = { from: monthOf(report.periodStart), to: monthOf(report.periodEnd) };
    }
    const wrong = (field: string) =>
      new AppError("invalid_input", 422, undefined, { fields: [field] });
    const shown = (await readSnapshots(tx, [junior.user.id], now)).filter(
      (row) => row.month === period.to,
    );
    if (shown.length === 0) throw wrong("month");
    if (!shown.some((row) => row.skill.id === skill)) throw wrong("skill");
    const [found] = await tx.select({ id: skills.id }).from(skills).where(eq(skills.key, skill));
    if (!found) throw wrong("skill");

    const { from: periodStart, to: periodEnd } = wholeMonths(period.from, period.to);
    const [asked] = await tx
      .insert(numberQuestions)
      .values({
        ...{ organizationId: junior.organization.id, juniorId: junior.user.id },
        ...{ skillId: found.id, periodStart, periodEnd, text },
      })
      // The same skill and months, still without an answer (`one_open_question`).
      .onConflictDoNothing()
      .returning({ id: numberQuestions.id });
    if (!asked) throw new AppError("already_asked", 409);
    return asked;
  });
}

/**
 * Once, by whichever manager is first. An answer can't be changed: the junior may ask again.
 * It waits for a report that is being made final, which says whether there was an answer.
 */
export function answerQuestion(
  db: Database,
  person: Person,
  id: string,
  { text }: z.infer<typeof Answer>,
) {
  return asPerson(db, person, async (tx) => {
    const isThis = eq(numberQuestions.id, id);
    const [question] = z.uuid().safeParse(id).success
      ? await tx.select({ juniorId: numberQuestions.juniorId }).from(numberQuestions).where(isThis)
      : [];
    if (!question || !(await lockJunior(tx, question.juniorId)))
      throw new AppError("question_not_found", 404);
    const [answered] = await tx
      .update(numberQuestions)
      .set({ answer: text, answeredBy: person.user.id, answeredAt: sql`now()` })
      .where(and(isThis, unanswered))
      .returning({ id: numberQuestions.id });
    if (!answered) throw new AppError("already_answered", 409);
    return { answered: true as const };
  });
}
