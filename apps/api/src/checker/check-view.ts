/**
 * A check as the junior gets it (M4.5): the `CheckView` of docs/design/api/work-and-checks.md.
 * Nothing in it may tell which rule a finding is about, the order included.
 */
import type { WorkpaperContent } from "@groundwork/core";
import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { checks, findings, ruleVersions, workItemRevisions, workItems } from "../db/schema.js";
import { AppError } from "../errors.js";
import { readLessHelp } from "../fading/less-help.js";
import { loadThreads, threadViews } from "../mentor/threads.js";
import { selfReviewIn } from "../self-review/self-review.js";
import { byPlace } from "./by-place.js";
import { stillThere } from "./still-there.js";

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
      rule: ruleVersions.content,
      kind: findings.kind,
      location: findings.location,
      span: findings.span,
      quote: findings.quote,
    })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .where(eq(findings.checkId, check.checkId));
  const all = await loadThreads(tx, check);
  // What is held back is left out here, not hidden by the page.
  const threads = all.filter((thread) => !thread.heldBack);
  const heldBack = new Map(
    all.flatMap(({ ruleId, heldBack }) => (heldBack ? [[ruleId, heldBack] as const] : [])),
  );
  const threadOf = new Map(threads.map((thread) => [thread.ruleId, thread.id]));
  const lessHelp = await readLessHelp(tx, check.workItemId);
  const isCounted = lessHelp.some(({ step }) => step === 2);
  const { workItemId: _, ...shown } = check;
  const told = found.filter(({ ruleId }) => !heldBack.has(ruleId)).sort(byPlace);
  return {
    ...shown,
    findings: told.map(({ ruleId, rule: _, id, ...finding }) => ({
      id,
      /** Null only for a check from before conversations existed. */
      threadId: threadOf.get(ruleId) ?? null,
      ...finding,
    })),
    newVersion: await newVersionSince(tx, check, told),
    threads: threadViews(threads),
    selfReview: await selfReviewIn(tx, check, threadOf, heldBack),
    /** The skills with less help in this work. They are the same whatever a check finds. */
    lessHelp,
    /** How many problems are held back in the skills where the junior gets their number. Null
     * while the check runs: "1" could still become "2". About the others nothing is said. */
    hidden:
      isCounted && check.status === "running"
        ? null
        : all.filter((thread) => thread.heldBack === 2 && thread.found).length,
  };
}

type Told = Pick<typeof findings.$inferSelect, "id" | "location" | "span"> & {
  rule: (typeof ruleVersions.$inferSelect)["content"];
};

/**
 * The version of a workpaper that came after the checked one, and which of these findings still
 * stand in it (M3.10). Null while the newest version is the checked one, and for an email, whose
 * marks follow the text in the browser. Only findings that the junior may know of come in here,
 * and nothing of the older sheet goes out.
 */
async function newVersionSince(
  tx: Transaction,
  { workItemId, revision }: Awaited<ReturnType<typeof findCheck>>,
  told: Told[],
) {
  // In one statement, so that the version and its content belong together.
  const versions = await tx
    .select({
      type: workItems.type,
      updatedAt: workItems.updatedAt,
      number: workItemRevisions.number,
      content: workItemRevisions.content,
    })
    .from(workItemRevisions)
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(and(eq(workItems.id, workItemId), gte(workItemRevisions.number, revision)))
    .orderBy(desc(workItemRevisions.number));
  const [newest, checked] = [versions[0], versions.at(-1)];
  if (newest?.type !== "workpaper" || newest.number === revision) return null;
  const [was, now] = [checked?.content, newest.content] as (WorkpaperContent | null)[];
  return {
    updatedAt: newest.updatedAt,
    /** Where they are now. None once the retention job has cleared the text. */
    stillThere: was && now ? stillThere(told, was, now) : [],
  };
}
