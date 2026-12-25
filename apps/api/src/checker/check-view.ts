/**
 * A check as the junior gets it (M4.5): the `CheckView` of docs/design/api/work-and-checks.md.
 * Nothing in it may tell which rule a finding is about, the order included.
 */
import { desc, eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { checks, findings, ruleVersions, workItemRevisions, workItems } from "../db/schema.js";
import { AppError } from "../errors.js";
import { loadThreads, threadViews } from "../mentor/threads.js";
import { selfReviewIn } from "../self-review/self-review.js";
import { byPlace } from "./by-place.js";

/** If the server stopped halfway, nobody ends the check. So one that has been running for
 * more than two minutes counts as failed. A healthy one ends before (JUDGING_LIMIT_MS). */
export const statusNow = sql<(typeof checks.$inferSelect)["status"]>`(case
  when ${checks.status} = 'running' and ${checks.startedAt} < now() - interval '2 minutes'
  then 'failed' else ${checks.status} end)`;

export type CheckView = Awaited<ReturnType<typeof readCheck>>;

export const readCheck = (db: Database, junior: Person, checkId: string) =>
  asPerson(db, junior, (tx) => viewOf(tx, eq(checks.id, checkId)));

/** The newest check of the item, whichever text it was made on. */
export function readNewestCheck(db: Database, junior: Person, workItemId: string) {
  return asPerson(db, junior, async (tx) => {
    if (!z.uuid().safeParse(workItemId).success) throw new AppError("work_item_not_found", 404);
    const [item] = await tx
      .select({ id: workItems.id })
      .from(workItems)
      .where(eq(workItems.id, workItemId));
    if (!item) throw new AppError("work_item_not_found", 404);
    return viewOfNewest(tx, workItemId);
  });
}

export const viewOfNewest = (tx: Transaction, workItemId: string) =>
  viewOf(tx, eq(workItemRevisions.workItemId, workItemId));

export const newestCheck = (tx: Transaction, workItemId: string) =>
  findCheck(tx, eq(workItemRevisions.workItemId, workItemId));

async function findCheck(tx: Transaction, which: SQL) {
  const [check] = await tx
    .select({
      workItemId: workItemRevisions.workItemId,
      checkId: checks.id,
      revision: workItemRevisions.number,
      trigger: checks.trigger,
      status: statusNow,
      startedAt: checks.startedAt,
      finishedAt: checks.finishedAt,
    })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(which)
    .orderBy(desc(checks.createdAt))
    .limit(1);
  if (!check) throw new AppError("not_checked_yet", 404);
  return check;
}

async function viewOf(tx: Transaction, which: SQL) {
  const check = await findCheck(tx, which);
  const found = await tx
    .select({
      id: findings.id,
      ruleId: ruleVersions.ruleId,
      kind: findings.kind,
      location: findings.location,
      span: findings.span,
      quote: findings.quote,
    })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .where(eq(findings.checkId, check.checkId));
  const threads = await loadThreads(tx, check);
  const threadOf = new Map(threads.map((thread) => [thread.ruleId, thread.id]));
  const { workItemId: _, ...shown } = check;
  return {
    ...shown,
    findings: found.sort(byPlace).map(({ ruleId, id, ...finding }) => ({
      id,
      /** Null only for a check from before conversations existed. */
      threadId: threadOf.get(ruleId) ?? null,
      ...finding,
    })),
    threads: threadViews(threads),
    selfReview: await selfReviewIn(tx, check, threadOf),
    // Until its slice: fading help, M6.7.
    hidden: 0,
  };
}
