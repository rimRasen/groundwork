/**
 * A check as the junior gets it (M4.5): the `CheckView` of docs/design/api/work-and-checks.md.
 * Nothing in it may tell which rule a finding is about, the order included.
 */
import { LOCATIONS } from "@groundwork/core";
import { desc, eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { checks, findings, workItemRevisions, workItems } from "../db/schema.js";
import { AppError } from "../errors.js";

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
    return viewOf(tx, eq(workItemRevisions.workItemId, workItemId));
  });
}

async function viewOf(tx: Transaction, which: SQL) {
  const [check] = await tx
    .select({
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
  const found = await tx
    .select({
      id: findings.id,
      /** Conversations come with M5.2. */
      threadId: sql<string | null>`null`,
      kind: findings.kind,
      location: findings.location,
      span: findings.span,
      quote: findings.quote,
    })
    .from(findings)
    .where(eq(findings.checkId, check.checkId));
  return {
    ...check,
    findings: found.sort(byPlace),
    // Empty until their slices: conversations M5.2, self-review M5.8, fading help M6.7.
    threads: [],
    selfReview: null,
    hidden: 0,
  };
}

type Place = Pick<typeof findings.$inferSelect, "id" | "location" | "span">;

/** By place in the work. The database gives them in the order of the rules, which would say
 * something about them. For the same place the id decides, which is random. */
function byPlace(a: Place, b: Place): number {
  const [x, y] = [placeOf(a), placeOf(b)];
  return x.part - y.part || x.start - y.start || (a.id < b.id ? -1 : 1);
}

const PARTS = Object.keys(LOCATIONS);
function placeOf({ location, span }: Place) {
  const start = !span ? 0 : "start" in span ? span.start : Number(span.cells[0]?.slice(1) ?? 0);
  return { part: PARTS.indexOf(location), start };
}
