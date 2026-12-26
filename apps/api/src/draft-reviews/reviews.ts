/**
 * A junior reviews an AI draft with known problems (M15.2, D-027). It has its own tables, and
 * nothing here writes work items, checks or evidence: practice never becomes a skill number.
 *
 * The answer is asked for in one place, `knownProblems`, and only for a finished review or to
 * finish one.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import {
  certainty,
  draftDecision,
  draftReviewMarks,
  draftReviewProblems,
  draftReviews,
  playbookDocuments,
} from "../db/schema.js";
import { AppError, NotFoundError } from "../errors.js";
import { answerOf, draftOf, type ExerciseDraft, exerciseIds } from "../exercises/exercises.js";
import { type Level, nextLevel } from "../mentor/hints.js";
import { latestVersions } from "../playbook/playbook.js";
import { isAtPlace, type MarkPlace } from "./match.js";
import { Place, readPlace } from "./places.js";
import { type Known, type Review, type ReviewView, viewOf } from "./view.js";

const About = {
  reason: z.string().trim().min(1).max(500),
  certainty: z.enum(certainty.enumValues),
};
export const NewMark = z.object({ place: Place, ...About });
export const MarkChange = z.object(About);
export const Decision = z.object({ decision: z.enum(draftDecision.enumValues) });

/** More than any draft has places worth marking. */
const MOST_MARKS = 40;

/** Marks point into the text they were made in, and a draft can be edited later. */
const versionOf = ({ work }: ExerciseDraft) =>
  createHash("sha256").update(JSON.stringify(work)).digest("hex").slice(0, 16);

// --- Reading ---------------------------------------------------------------------------

export function listDrafts(db: Database, person: Person) {
  return asPerson(db, person, async (tx) => {
    const reviews = await tx.select().from(draftReviews).orderBy(desc(draftReviews.attempt));
    const offered = await offeredTo(tx, person);
    return exerciseIds().flatMap((id) => {
      const draft = draftOf(id);
      if (!draft) return [];
      const [newest] = reviews.filter((review) => review.exerciseId === id && fits(review, draft));
      if (!newest && !offered(id)) return [];
      const { work, engagement } = draft;
      return {
        id,
        type: work.type,
        title: work.type === "email" ? work.content.subject : work.content.header.title,
        engagement,
        state: !newest
          ? ("new" as const)
          : newest.finishedAt
            ? ("finished" as const)
            : ("started" as const),
        finishedAt: newest?.finishedAt ?? null,
      };
    });
  });
}

/** The draft, labelled as an exercise, with the junior's newest review of this very text. */
export function openDraft(db: Database, person: Person, id: string) {
  return asPerson(db, person, async (tx) => {
    const draft = draftOf(id);
    if (!draft) throw new NotFoundError("exercise_not_found");
    const review = await newestReview(tx, id);
    const isCurrent = review && fits(review, draft);
    if (!isCurrent && !(await offeredTo(tx, person))(id)) {
      throw new NotFoundError("exercise_not_found");
    }
    return { ...draft, review: isCurrent ? await read(tx, person, review) : null };
  });
}

const fits = (review: Review, draft: ExerciseDraft) => review.draftVersion === versionOf(draft);

async function newestReview(tx: Transaction, exerciseId: string): Promise<Review | undefined> {
  const [review] = await tx
    .select()
    .from(draftReviews)
    .where(eq(draftReviews.exerciseId, exerciseId))
    .orderBy(desc(draftReviews.attempt))
    .limit(1);
  return review;
}

/** A draft is offered only if the firm's playbook has a rule in use for each of its problems.
 * Without one there is nothing to coach with. Its answer stays in here. */
async function offeredTo(tx: Transaction, person: Person) {
  const rules = await latestVersions(tx, person.organization.id);
  const inUse = new Set(rules.filter(({ enabled }) => enabled).map(({ id }) => id));
  return (id: string) =>
    (answerOf(id)?.reveal() ?? []).every(({ rule }) => inUse.has(rule)) && inUse.size > 0;
}

/** The planted problems with the firm's rules. Never for a review that stays open. */
async function knownProblems(tx: Transaction, person: Person, id: string): Promise<Known[]> {
  const rules = await latestVersions(tx, person.organization.id);
  const documents = await tx
    .select({ key: playbookDocuments.key, name: playbookDocuments.name })
    .from(playbookDocuments);
  return (answerOf(id)?.reveal() ?? []).map((plant) => {
    const rule = rules.find((one) => one.id === plant.rule)?.rule;
    if (!rule) throw new Error(`${id}: the playbook has no ${plant.rule}`);
    const { document } = rule.source;
    return { plant, rule, document: documents.find((d) => d.key === document)?.name ?? document };
  });
}

async function read(tx: Transaction, person: Person, review: Review): Promise<ReviewView> {
  const draft = currentDraft(review);
  const marks = await marksOf(tx, review.id);
  const isFinished = review.finishedAt !== null;
  const problems = isFinished
    ? await tx.select().from(draftReviewProblems).where(eq(draftReviewProblems.reviewId, review.id))
    : [];
  const known = isFinished ? await knownProblems(tx, person, review.exerciseId) : [];
  return viewOf({ review, marks, problems, known, work: draft.work });
}

const marksOf = (tx: Transaction, reviewId: string) =>
  tx
    .select()
    .from(draftReviewMarks)
    .where(eq(draftReviewMarks.reviewId, reviewId))
    .orderBy(asc(draftReviewMarks.createdAt), asc(draftReviewMarks.id));

function currentDraft(review: Review): ExerciseDraft {
  const draft = draftOf(review.exerciseId);
  if (!draft || !fits(review, draft)) throw new AppError("draft_changed", 409);
  return draft;
}

// --- Reviewing ---------------------------------------------------------------------------

/**
 * Starts a review, or goes on with the one that is open. A finished draft can be reviewed
 * again: the attempt number tells that the junior has seen the answers by then.
 */
export function startReview(db: Database, person: Person, exerciseId: string) {
  return asPerson(db, person, async (tx) => {
    const draft = draftOf(exerciseId);
    if (!draft) throw new NotFoundError("exercise_not_found");
    let newest = await newestReview(tx, exerciseId);
    if (newest && !newest.finishedAt) {
      if (fits(newest, draft)) return read(tx, person, newest);
      // Its marks point into a text that is gone, and its answers were never shown.
      await tx.delete(draftReviews).where(eq(draftReviews.id, newest.id));
      newest = await newestReview(tx, exerciseId);
    }
    if (!(await offeredTo(tx, person))(exerciseId)) throw new NotFoundError("exercise_not_found");
    const [started] = await tx
      .insert(draftReviews)
      .values({
        ...ownedBy(person),
        exerciseId,
        type: draft.work.type,
        attempt: (newest?.attempt ?? 0) + 1,
        draftVersion: versionOf(draft),
      })
      // Pressed twice at once: the other one started it.
      .onConflictDoNothing()
      .returning();
    const review = started ?? (await newestReview(tx, exerciseId));
    if (!review) throw new Error(`no review of ${exerciseId} was started`);
    return read(tx, person, review);
  });
}

const ownedBy = (person: Person) => ({
  organizationId: person.organization.id,
  juniorId: person.user.id,
});

/** Runs a change of an open review. It is locked, so nothing is added while it is finished. */
function changeOpen(
  db: Database,
  person: Person,
  id: string,
  change: (tx: Transaction, review: Review, draft: ExerciseDraft) => Promise<Review | undefined>,
): Promise<ReviewView> {
  return asPerson(db, person, async (tx) => {
    const reviewId = asId(id, "review_not_found");
    // The database hides a finished review from a query that wants to change it.
    const [review] = await tx
      .select()
      .from(draftReviews)
      .where(eq(draftReviews.id, reviewId))
      .for("update");
    if (!review) {
      const found = await tx.$count(draftReviews, eq(draftReviews.id, reviewId));
      throw found ? new AppError("review_finished", 409) : new NotFoundError("review_not_found");
    }
    const changed = await change(tx, review, currentDraft(review));
    return read(tx, person, changed ?? review);
  });
}

/** A database id that isn't one would be a failed query, not an unknown id. */
function asId(id: string, code: string): string {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(code);
  return id;
}

export const addMark = (db: Database, person: Person, id: string, mark: z.infer<typeof NewMark>) =>
  changeOpen(db, person, id, async (tx, review, draft) => {
    const { place, ...about } = mark;
    const found = readPlace(place, draft.work);
    if (!found) throw new AppError("invalid_input", 422, undefined, { fields: ["place"] });
    const marks = await tx.$count(draftReviewMarks, eq(draftReviewMarks.reviewId, review.id));
    if (marks >= MOST_MARKS) throw new AppError("too_many_marks", 409);
    const added = await tx
      .insert(draftReviewMarks)
      .values({ ...ownedBy(person), reviewId: review.id, ...found, ...about })
      .onConflictDoNothing()
      .returning({ id: draftReviewMarks.id });
    if (added.length === 0) throw new AppError("already_marked", 409);
    return undefined;
  });

const markIn = (review: Review, markId: string) =>
  and(
    eq(draftReviewMarks.id, asId(markId, "mark_not_found")),
    eq(draftReviewMarks.reviewId, review.id),
  );

export const changeMark = (
  db: Database,
  person: Person,
  id: string,
  markId: string,
  about: z.infer<typeof MarkChange>,
) =>
  changeOpen(db, person, id, async (tx, review) => {
    const changed = await tx
      .update(draftReviewMarks)
      .set(about)
      .where(markIn(review, markId))
      .returning({ id: draftReviewMarks.id });
    if (changed.length === 0) throw new NotFoundError("mark_not_found");
    return undefined;
  });

/** Removing one that is already gone is fine. */
export const removeMark = (db: Database, person: Person, id: string, markId: string) =>
  changeOpen(db, person, id, async (tx, review) => {
    await tx.delete(draftReviewMarks).where(markIn(review, markId));
    return undefined;
  });

/** Compares the marks with the planted problems, stores both, and closes the review for good. */
export const finishReview = (
  db: Database,
  person: Person,
  id: string,
  { decision }: z.infer<typeof Decision>,
) =>
  changeOpen(db, person, id, async (tx, review, { work }) => {
    const known = await knownProblems(tx, person, review.exerciseId);
    const found = new Set<string>();
    for (const mark of await marksOf(tx, review.id)) {
      const caught = known
        .filter(({ plant }) => isAtPlace(mark as MarkPlace, plant, work))
        .map(({ plant }) => plant.rule);
      for (const rule of caught) found.add(rule);
      await tx.update(draftReviewMarks).set({ caught }).where(eq(draftReviewMarks.id, mark.id));
    }
    if (known.length > 0) {
      await tx.insert(draftReviewProblems).values(
        known.map(({ plant: { rule } }) => ({
          ...ownedBy(person),
          reviewId: review.id,
          rule,
          caught: found.has(rule),
          // The mentor starts by saying where to look.
          level: found.has(rule) ? null : 0,
        })),
      );
    }
    const [finished] = await tx
      .update(draftReviews)
      .set({ decision, finishedAt: new Date() })
      .where(and(eq(draftReviews.id, review.id), isNull(draftReviews.finishedAt)))
      .returning();
    if (!finished) throw new Error(`review ${review.id} was not finished`);
    return finished;
  });

// --- Coaching ------------------------------------------------------------------------------

/** The next hint about a missed problem. Before the review is finished there are none. */
export function showHint(
  db: Database,
  person: Person,
  id: string,
  problemId: string,
  level: Exclude<Level, 0>,
): Promise<ReviewView> {
  return asPerson(db, person, async (tx) => {
    const reviewId = asId(id, "review_not_found");
    const [review] = await tx.select().from(draftReviews).where(eq(draftReviews.id, reviewId));
    if (!review) throw new NotFoundError("review_not_found");
    currentDraft(review);
    const [problem] = await tx
      .select()
      .from(draftReviewProblems)
      .where(
        and(
          eq(draftReviewProblems.id, asId(problemId, "problem_not_found")),
          eq(draftReviewProblems.reviewId, reviewId),
        ),
      )
      .for("update");
    if (!problem || problem.level === null) throw new NotFoundError("problem_not_found");
    // Pressed twice: the hint is there already.
    if (level > problem.level) {
      const known = await knownProblems(tx, person, review.exerciseId);
      const rule = known.find(({ plant }) => plant.rule === problem.rule)?.rule;
      const next = rule && problem.level < 3 && nextLevel(problem.level as 0 | 1 | 2, rule);
      if (level !== next) throw new AppError("level_not_next", 409);
      await tx
        .update(draftReviewProblems)
        .set({ level })
        .where(eq(draftReviewProblems.id, problem.id));
    }
    return read(tx, person, review);
  });
}
