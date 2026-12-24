/**
 * Evidence events (M6.1, docs/design/skill-model.md): the only source for every number about
 * a junior. They are written in the transaction of what caused them, and the caller has
 * locked the work item, so running a step twice counts nothing twice.
 */
import type { Location } from "@groundwork/core";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Transaction } from "../db/request.js";
import {
  checks,
  disputes,
  evidenceEvents,
  findings,
  mentorThreads,
  ruleVersions,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { changedAt, samePlace } from "../mentor/match.js";
import type { MentorWork, Place } from "../mentor/place.js";
import { recalculateSnapshots } from "./snapshots.js";

type Owner = { organizationId: string; juniorId: string };
/** What a check found out about a rule that applied. */
type Judged = {
  ruleId: string;
  versionId: string;
  /** Whether the rule version was scored when the check ran, not now (D-019). */
  scored: boolean;
  findings: { kind: "problem" | "question" }[];
  lines?: { total: number; failed: number } | undefined;
};

/**
 * One event per opportunity, if this is the item's first check. Called with each part of the
 * results, so the exact rules, the model's rules and a retry add up to one set. All get the
 * time the check was started: that is when the junior handed over the draft.
 */
export async function recordFirstDraft(
  tx: Transaction,
  owner: Owner,
  checkId: string,
  results: Judged[],
) {
  if (results.length === 0) return;
  const [first] = await tx
    .select({ workItemId: workItemRevisions.workItemId, occurredAt: checks.createdAt })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(
      and(
        eq(checks.id, checkId),
        sql`not exists (select 1 from checks c join work_item_revisions r on r.id = c.revision_id
          where r.work_item_id = ${workItemRevisions.workItemId}
            and c.created_at < ${checks.createdAt})`,
      ),
    );
  if (!first) return;
  await tx
    .insert(evidenceEvents)
    .values(
      results.map(({ ruleId, versionId, scored, findings: found, lines }) => ({
        organizationId: owner.organizationId,
        juniorId: owner.juniorId,
        ...first,
        checkId,
        ruleId,
        ruleVersionId: versionId,
        skillId: sql`(select skill_id from rule_versions where id = ${versionId})`,
        kind: "first_draft" as const,
        result: found.length > 0 ? ("error" as const) : ("correct" as const),
        status: scored && !isUnsure(found) ? ("counted" as const) : ("not_scored" as const),
        linesTotal: lines?.total,
        linesFailed: lines?.failed,
      })),
    )
    .onConflictDoNothing();
}

/** The checker isn't certain of anything it found. */
const isUnsure = (found: Judged["findings"]) =>
  found.length > 0 && found.every(({ kind }) => kind === "question");

/**
 * Makes the events of a conversation say how it ended. Call it after every change of its
 * outcome: a closed one has one event, one that goes on or is fine as it is has none. So an
 * old outcome never stays beside a later one.
 */
export async function recordCoaching(tx: Transaction, threadId: string) {
  const [thread] = await tx.select().from(mentorThreads).where(eq(mentorThreads.id, threadId));
  if (!thread) throw new Error(`thread ${threadId} was not found`);
  const { outcome, closedAt, organizationId, juniorId, workItemId, ruleId, ruleVersionId } = thread;
  const ofThread = and(eq(evidenceEvents.threadId, threadId), eq(evidenceEvents.kind, "coaching"));
  if (!outcome || !closedAt || outcome === "fine_as_it_is") {
    await tx.delete(evidenceEvents).where(ofThread);
    return;
  }
  const changed = await tx
    .update(evidenceEvents)
    .set({ outcome, occurredAt: closedAt })
    .where(ofThread)
    .returning({ id: evidenceEvents.id });
  if (changed.length > 0) return;

  // The last check that found the problem says how sure it was.
  const [last] = await tx
    .select({
      checkId: findings.checkId,
      isUnsure: sql<boolean>`bool_and(${findings.kind} = 'question')`,
      skillId: ruleVersions.skillId,
      scored: ruleVersions.scored,
    })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(
      and(eq(workItemRevisions.workItemId, workItemId), eq(findings.ruleVersionId, ruleVersionId)),
    )
    .groupBy(findings.checkId, checks.createdAt, ruleVersions.id)
    .orderBy(desc(checks.createdAt))
    .limit(1);
  if (!last) throw new Error(`thread ${threadId} has no finding`);
  // The first check kept whether the rule was scored then. For a later one nothing did, so
  // it is as it is now.
  const [draft] = await tx
    .select({ status: evidenceEvents.status })
    .from(evidenceEvents)
    .where(
      and(
        eq(evidenceEvents.checkId, last.checkId),
        eq(evidenceEvents.ruleId, ruleId),
        eq(evidenceEvents.kind, "first_draft"),
      ),
    );
  const isScored = draft ? draft.status !== "not_scored" : last.scored;
  await tx.insert(evidenceEvents).values({
    ...{ organizationId, juniorId, workItemId, ruleId, ruleVersionId, threadId },
    ...{ skillId: last.skillId, checkId: last.checkId },
    kind: "coaching",
    outcome,
    status: isScored && !last.isUnsure ? "counted" : "not_scored",
    occurredAt: closedAt,
  });
}

/**
 * An upheld dispute: the junior was right, so the first draft was correct (`decideDispute`
 * calls this after setting the dispute to `upheld`, in the same transaction). An event that isn't scored
 * becomes correct too but stays out of every rate. Call it in a transaction that acts as the
 * system: an admin can read neither the events nor the checks, and gets an error. The
 * month-end numbers it was part of are corrected with it (D-024).
 *
 * Answers whether the first draft's event is about this problem. It is not when the problem
 * came later, or when the junior had fixed or rewritten what the first check found: then the
 * decision says nothing about the first draft.
 */
export async function correctFirstDraft(tx: Transaction, disputeId: string): Promise<boolean> {
  const [disputed] = await tx
    .select({
      findingId: findings.id,
      checkId: findings.checkId,
      ruleId: ruleVersions.ruleId,
      workItemId: workItems.id,
      type: workItems.type,
    })
    .from(disputes)
    .innerJoin(findings, eq(findings.id, disputes.findingId))
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(and(eq(disputes.id, disputeId), eq(disputes.status, "upheld")))
    .for("update", { of: workItems });
  if (!disputed) throw new Error(`${disputeId} is not an upheld dispute that can be read here`);
  const [event] = await tx
    .select({ id: evidenceEvents.id, checkId: evidenceEvents.checkId })
    .from(evidenceEvents)
    .where(
      and(
        eq(evidenceEvents.workItemId, disputed.workItemId),
        eq(evidenceEvents.ruleId, disputed.ruleId),
        eq(evidenceEvents.kind, "first_draft"),
      ),
    );
  if (!event?.checkId || !(await isAboutDraft(tx, disputed, event.checkId))) return false;
  const [corrected] = await tx
    .update(evidenceEvents)
    .set({
      result: "correct",
      status: sql`case when ${evidenceEvents.status} = 'counted' then 'corrected'
        else ${evidenceEvents.status} end`,
    })
    .where(and(eq(evidenceEvents.id, event.id), eq(evidenceEvents.result, "error")))
    .returning();
  // One that isn't scored was in no number, so no number changes.
  if (corrected?.status === "corrected") await recalculateSnapshots(tx, corrected);
  return true;
}

type Disputed = {
  findingId: string;
  checkId: string;
  ruleId: string;
  type: MentorWork["type"];
};

/**
 * Whether the disputed finding is one the first check made. There is one dispute per
 * conversation, so it speaks for all places its check found. On a later check it must be a
 * problem of the first draft that is still there, and so must every other place the first
 * check found: one that is gone was fixed, not disputed, and is still an error.
 */
async function isAboutDraft(tx: Transaction, disputed: Disputed, firstCheckId: string) {
  if (disputed.checkId === firstCheckId) return true;
  const found = await tx
    .select({
      id: findings.id,
      checkId: findings.checkId,
      location: findings.location,
      span: findings.span,
      quote: findings.quote,
      content: workItemRevisions.content,
    })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(
      and(
        inArray(findings.checkId, [firstCheckId, disputed.checkId]),
        eq(ruleVersions.ruleId, disputed.ruleId),
      ),
    );
  // Its text was cleared (retention.ts): nobody can compare any more.
  if (found.some(({ content }) => content === null)) return false;
  // Written by the work item service only, so it fits the type.
  const workOf = ({ content }: { content: unknown }) =>
    ({ type: disputed.type, content }) as MentorWork;
  const placeOf = (one: (typeof found)[number]): Place => ({
    ...one,
    location: one.location as Location,
  });
  const before = found.filter(({ checkId }) => checkId === firstCheckId);
  // The disputed one first, so that it is the one that gets matched.
  const left = found
    .filter(({ checkId }) => checkId === disputed.checkId)
    .sort((a, b) => Number(b.id === disputed.findingId) - Number(a.id === disputed.findingId));
  for (const old of before) {
    const at = left.findIndex((now) =>
      isSameProblem(placeOf(old), placeOf(now), workOf(old), workOf(now)),
    );
    if (at < 0) return false;
    left.splice(at, 1);
  }
  return before.length > 0 && !left.some(({ id }) => id === disputed.findingId);
}

/** At the same place, about the same words. If something is missing there are no words. */
function isSameProblem(old: Place, now: Place, was: MentorWork, is: MentorWork): boolean {
  if (!samePlace(old, now, was, is)) return false;
  if (!old.span && !now.span) return true;
  return Boolean(old.quote && old.quote === now.quote) || !changedAt(old, was, is);
}
