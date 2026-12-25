/**
 * What waits for a person, for the page they open first (M9.3). Nobody is notified, and it
 * says nothing about work, a mistake or a finding: only that a person asked, answered or
 * finished a step. Whatever a manager's line says, the junior has on their own pages (D-013):
 * their question, and the state of a report that was shared. A draft isn't there, so it has no
 * line either.
 *
 * A line goes away once the step is done. Whether an answer was read isn't stored, so those
 * stay for a week. Reading this isn't a look at a junior's page (view-log.ts).
 */
import { type SQL, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson } from "../db/request.js";

type Junior = { id: string; name: string };
/** One for each kind. `count` says how many there are, the rest is about the oldest. */
export type Waiting = { count: number } & (
  | { kind: "question"; junior: Junior; month: string }
  | { kind: "report_ready"; junior: Junior; reportId: string }
  | { kind: "report_shared"; reportId: string }
  | { kind: "question_answered"; month: string }
  | { kind: "dispute_answered"; workItemId: string }
);

const isNew = (moment: SQL) => sql`${moment} > now() - interval '7 days'`;
const count = sql`(count(*) over ())::int as count`;

/** Row-level security leaves out what isn't about this person, or a junior of theirs. */
export function whatWaits(db: Database, person: Person): Promise<{ waiting: Waiting[] }> {
  return asPerson(db, person, async (tx) => {
    const oldest = async <T extends object>(query: SQL) =>
      (await tx.execute<T & { count: number }>(sql`${query} limit 1`))[0];
    const waiting: Waiting[] = [];

    if (person.role === "manager") {
      const question = await oldest<Junior & { month: string }>(sql`
        select u.id, u.name, to_char(q.period_end, 'YYYY-MM') as month, ${count}
        from number_questions q join users u on u.id = q.junior_id
        where q.answered_at is null order by q.created_at, q.id`);
      if (question) {
        const { id, name, month, count } = question;
        waiting.push({ kind: "question", count, junior: { id, name }, month });
      }
      // When it can become final: as in `finalizeReport` and `app_readiness_report_steps`.
      const report = await oldest<Junior & { reportId: string }>(sql`
        select u.id, u.name, r.id as "reportId", ${count}
        from readiness_reports r join users u on u.id = r.junior_id
        where r.state in ('shared', 'commented')
          and (r.done_at is not null or r.shared_at <= now() - interval '7 days')
          and not exists (
            select 1 from number_questions q
            where q.junior_id = r.junior_id and q.answered_at is null
              and q.period_start <= r.period_end and q.period_end >= r.period_start
              and (r.done_at is null or q.created_at <= r.done_at)
              and now() < app_question_holds_until(q.created_at))
        order by r.shared_at, r.id`);
      if (report) {
        const { id, name, reportId, count } = report;
        waiting.push({ kind: "report_ready", count, junior: { id, name }, reportId });
      }
      return { waiting };
    }

    const report = await oldest<{ reportId: string }>(sql`
      select r.id as "reportId", ${count} from readiness_reports r
      where r.state in ('shared', 'commented') and r.done_at is null
      order by r.shared_at, r.id`);
    if (report) waiting.push({ kind: "report_shared", ...report });
    const question = await oldest<{ month: string }>(sql`
      select to_char(q.period_end, 'YYYY-MM') as month, ${count} from number_questions q
      where ${isNew(sql`q.answered_at`)} order by q.answered_at, q.id`);
    if (question) waiting.push({ kind: "question_answered", ...question });
    // Who changed the work afterwards has been there.
    const dispute = await oldest<{ workItemId: string }>(sql`
      select w.id as "workItemId", ${count}
      from disputes d
        join findings f on f.id = d.finding_id
        join checks c on c.id = f.check_id
        join work_item_revisions r on r.id = c.revision_id
        join work_items w on w.id = r.work_item_id
      where d.status in ('upheld', 'rejected') and ${isNew(sql`d.decided_at`)}
        and w.status <> 'closed' and w.updated_at <= d.decided_at
      order by d.decided_at, d.id`);
    if (dispute) waiting.push({ kind: "dispute_answered", ...dispute });
    return { waiting };
  });
}
