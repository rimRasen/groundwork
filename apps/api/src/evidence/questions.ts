/**
 * Questions about a number, as the junior and their managers read them (M7.7, D-013). They
 * are part of the manager's page and of reports. Asking and answering: asking.ts.
 */
import { monthOf, wholeMonths } from "@groundwork/core";
import { and, asc, eq, gte, isNull, lte, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Transaction } from "../db/request.js";
import { numberQuestions, skills, users } from "../db/schema.js";
import type { Estimate } from "./progress.js";
import type { ReportPeriod } from "./reports.js";

/** The same for the junior and the manager. No days, like all on the manager's page. */
export type Question = {
  id: string;
  skill: Estimate["skill"];
  from: string;
  to: string;
  text: string;
  /** `by` is null once that manager's account is deleted. */
  answer: { text: string; by: { id: string; name: string } | null } | null;
};

export const unanswered = isNull(numberQuestions.answeredAt);
/** Questions about at least one of these months. */
export const about = ({ from, to }: ReportPeriod) => {
  const { from: first, to: last } = wholeMonths(from, to);
  return and(lte(numberQuestions.periodStart, last), gte(numberQuestions.periodEnd, first));
};

const manager = alias(users, "manager");
/**
 * Oldest first, each with when it was asked and up to when it holds a report back while it has
 * no answer (D-030). The database works that out, because it enforces it too. Row-level
 * security leaves out the questions this person may not read.
 */
export async function readDatedQuestions(tx: Transaction, juniorId: string, which?: SQL) {
  const holdsUntil = sql`app_question_holds_until(${numberQuestions.createdAt})`;
  const rows = await tx
    .select({
      question: numberQuestions,
      skill: { id: skills.key, area: skills.area, name: skills.name },
      by: { id: manager.id, name: manager.name },
      holdsUntil: holdsUntil.mapWith(numberQuestions.createdAt),
      isInTime: sql<boolean>`now() < ${holdsUntil}`,
    })
    .from(numberQuestions)
    .innerJoin(skills, eq(skills.id, numberQuestions.skillId))
    .leftJoin(manager, eq(manager.id, numberQuestions.answeredBy))
    .where(and(eq(numberQuestions.juniorId, juniorId), which))
    .orderBy(asc(numberQuestions.createdAt), asc(numberQuestions.id));
  return rows.map(({ question: row, skill, by, holdsUntil, isInTime }) => {
    const question: Question = {
      ...{ id: row.id, skill, text: row.text },
      ...{ from: monthOf(row.periodStart), to: monthOf(row.periodEnd) },
      answer: row.answer === null ? null : { text: row.answer, by },
    };
    return { question, askedAt: row.createdAt, holdsUntil, isInTime };
  });
}

export const readQuestions = async (tx: Transaction, juniorId: string, which?: SQL) =>
  (await readDatedQuestions(tx, juniorId, which)).map(({ question }) => question);
