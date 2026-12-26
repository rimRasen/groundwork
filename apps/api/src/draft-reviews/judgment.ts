/**
 * How the junior judges AI drafts (M15.3, docs/design/judgment.md), from their stored reviews.
 * Only the first finished review of a draft counts: after it they know the answer. For the
 * junior alone, live, and stored nowhere. Nothing for a manager or an admin may read this
 * without a new decision. The arithmetic is in packages/core (`skills/judgment.ts`).
 */
import { judgmentOf, lastDays, type ReviewedDraft, spottingOf } from "@groundwork/core";
import { and, eq, isNotNull } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { draftReviewMarks, draftReviewProblems, draftReviews } from "../db/schema.js";
import { countOwnRules, LIVE_DAYS } from "../evidence/progress.js";

/** An unfinished review is never counted as an attempt, so the first finished one is number 1,
 * also when the draft's text was changed later. */
const isFirst = and(eq(draftReviews.attempt, 1), isNotNull(draftReviews.finishedAt));

async function readFirstReviews(tx: Transaction, juniorId: string): Promise<ReviewedDraft[]> {
  const isMine = and(isFirst, eq(draftReviews.juniorId, juniorId));
  const reviews = await tx.select({ id: draftReviews.id }).from(draftReviews).where(isMine);
  const planted = await tx
    .select({
      reviewId: draftReviewProblems.reviewId,
      rule: draftReviewProblems.rule,
      caught: draftReviewProblems.caught,
    })
    .from(draftReviewProblems)
    .innerJoin(draftReviews, eq(draftReviews.id, draftReviewProblems.reviewId))
    .where(isMine);
  const marks = await tx
    .select({
      reviewId: draftReviewMarks.reviewId,
      certainty: draftReviewMarks.certainty,
      caught: draftReviewMarks.caught,
    })
    .from(draftReviewMarks)
    .innerJoin(draftReviews, eq(draftReviews.id, draftReviewMarks.reviewId))
    .where(isMine);
  return reviews.map(({ id }) => ({
    planted: planted
      .filter(({ reviewId }) => reviewId === id)
      .map(({ rule, caught }) => ({ rule, caught })),
    marks: marks
      .filter(({ reviewId }) => reviewId === id)
      .map(({ certainty, caught }) => ({ certainty, right: (caught ?? []).length > 0 })),
  }));
}

/**
 * `spotting` compares with the junior's own first drafts of the last 90 days, as on their
 * progress page. It says how many rules, not which: that would tell what a missed problem is
 * about before the last hint.
 */
export function myJudgment(db: Database, junior: Person, now = new Date()) {
  return asPerson(db, junior, async (tx) => {
    const reviews = await readFirstReviews(tx, junior.user.id);
    const own = await countOwnRules(tx, junior.user.id, lastDays(now, LIVE_DAYS));
    return { ...judgmentOf(reviews), spotting: spottingOf(reviews, own) };
  });
}
