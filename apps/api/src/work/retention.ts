/**
 * How long the text of someone's work is kept (D-013, M3.8). Once a day this:
 *
 * 1. closes items nobody has touched for more than 90 days, so an abandoned draft
 *    doesn't keep its text forever;
 * 2. clears every copy of the text of items closed more than 90 days ago.
 *
 * Checks, opportunities, findings (without their quote), outcomes and evidence events stay.
 * It is safe to run at any time, any number of times. `now` is passed in for the tests.
 */
import { and, inArray, isNull, ne, sql } from "drizzle-orm";
import { asSystem, type CanTransact, type Transaction } from "../db/request.js";
import { organizations, workItems } from "../db/schema.js";

export const RETENTION_DAYS = 90;

export type RetentionResult = { closed: number; cleared: number };

export async function runRetention(db: CanTransact, now: Date): Promise<RetentionResult> {
  const all = await asSystem(db, null, (tx) =>
    tx.select({ id: organizations.id }).from(organizations),
  );
  const total = { closed: 0, cleared: 0 };
  const errors: unknown[] = [];
  for (const { id } of all) {
    // One organization's failure must not keep another's text longer than promised.
    try {
      const done = await asSystem(db, id, async (tx) => ({
        closed: await closeUntouched(tx, now),
        cleared: await clearText(tx, now),
      }));
      total.closed += done.closed;
      total.cleared += done.cleared;
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, `retention failed for ${errors.length} organization(s)`);
  }
  return total;
}

/** Older than this is past the limit; exactly 90 days is not yet. */
const limit = (now: Date) => {
  const date = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return sql`${date.toISOString()}::timestamptz`;
};

/** Checks, coaching and disputes don't change the item's own row, so they are asked too. A
 * report of a missed problem isn't activity: a manager's must not keep a junior's text longer. */
const lastTouched = sql`greatest(
  work_items.updated_at,
  (select max(s.created_at) from self_reviews s where s.work_item_id = work_items.id),
  (select max(greatest(r.created_at, c.created_at, c.finished_at, d.created_at, d.decided_at))
    from work_item_revisions r
    left join checks c on c.revision_id = r.id
    left join findings f on f.check_id = c.id
    left join disputes d on d.finding_id = f.id
    where r.work_item_id = work_items.id),
  (select max(greatest(t.created_at, t.closed_at, m.created_at))
    from mentor_threads t left join mentor_messages m on m.thread_id = t.id
    where t.work_item_id = work_items.id))`;

async function closeUntouched(tx: Transaction, now: Date): Promise<number> {
  const untouched = and(ne(workItems.status, "closed"), sql`${lastTouched} < ${limit(now)}`);
  // Lock first, then look again: the junior may have come back to it in the meantime.
  const found = await tx
    .select({ id: workItems.id })
    .from(workItems)
    .where(untouched)
    .for("update");
  const ids = found.map((item) => item.id);
  const closed = await tx
    .update(workItems)
    .set({ status: "closed", closedAt: now })
    .where(and(inArray(workItems.id, ids), untouched))
    .returning({ id: workItems.id });
  return closed.length;
}

/** Every column in WORK_TEXT_COLUMNS needs a statement here; a test fails if one is missing. */
async function clearText(tx: Transaction, now: Date): Promise<number> {
  const isExpired = sql`work_items.status = 'closed'
    and coalesce(work_items.closed_at, work_items.updated_at) < ${limit(now)}`;
  const expired = sql`(select work_items.id from work_items where ${isExpired})`;
  const expiredFindings = sql`(select f.id from findings f
    join checks c on c.id = f.check_id
    join work_item_revisions r on r.id = c.revision_id
    where r.work_item_id in ${expired})`;

  // These don't look at text_cleared_at, so text written after an earlier run goes too.
  await tx.execute(sql`update work_item_revisions set content = null
    where content is not null and work_item_id in ${expired}`);
  await tx.execute(sql`update self_reviews set marks = null
    where marks is not null and work_item_id in ${expired}`);
  await tx.execute(sql`update findings set quote = null
    where quote is not null and id in ${expiredFindings}`);
  await tx.execute(sql`update mentor_messages set body = null
    where body is not null and thread_id in
      (select t.id from mentor_threads t where t.work_item_id in ${expired})`);
  await tx.execute(sql`update disputes set reason = null
    where reason is not null and finding_id in ${expiredFindings}`);
  await tx.execute(sql`update missed_problems set note = null
    where note is not null and check_id in
      (select c.id from checks c join work_item_revisions r on r.id = c.revision_id
        where r.work_item_id in ${expired})`);
  // Without the text there is nothing left to show, so the junior's choice goes with it.
  await tx.execute(sql`delete from shared_examples where work_item_id in ${expired}`);

  const cleared = await tx
    .update(workItems)
    .set({ textClearedAt: now })
    .where(and(isNull(workItems.textClearedAt), isExpired))
    .returning({ id: workItems.id });
  return cleared.length;
}
