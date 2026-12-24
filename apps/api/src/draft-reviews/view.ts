/**
 * What a junior gets of their review of an AI draft (M15.2). The answer comes in only after
 * the review is finished, and what is wrong in a missed problem only at the last hint level.
 */
import type { Rule } from "@groundwork/core";
import type { draftReviewMarks, draftReviewProblems, draftReviews } from "../db/schema.js";
import type { ExerciseWork, Plant } from "../exercises/plant.js";
import { hint, type Level, nextLevel, type Topic } from "../mentor/hints.js";
import { hints as words } from "../mentor/words.js";

export type Review = typeof draftReviews.$inferSelect;
type Mark = typeof draftReviewMarks.$inferSelect;
type Problem = typeof draftReviewProblems.$inferSelect;
/** A planted problem with the firm's rule for it. */
export type Known = { plant: Plant; rule: Rule; document: string };

type Parts = {
  review: Review;
  marks: Mark[];
  /** Both empty while the review is open: then nobody has asked for the answer. */
  problems: Problem[];
  known: Known[];
  work: ExerciseWork;
};

export function viewOf({ review, marks, problems, known, work }: Parts) {
  const { id, attempt, startedAt, finishedAt, decision } = review;
  return {
    id,
    attempt,
    startedAt,
    marks: marks.map(({ id, location, span, quote, reason, certainty, caught }) => ({
      ...{ id, location, span, quote, reason, certainty },
      /** The problems found with it; empty if this place was fine. */
      problems: finishedAt
        ? problems.filter(({ rule }) => caught?.includes(rule)).map((problem) => problem.id)
        : null,
    })),
    result:
      finishedAt && decision
        ? {
            finishedAt,
            decision,
            // In the order of the exercise's file, which says nothing about them.
            problems: known.flatMap((one) => {
              const problem = problems.find(({ rule }) => rule === one.plant.rule);
              return problem ? [problemView(problem, one, work, attempt)] : [];
            }),
          }
        : null,
  };
}
export type ReviewView = ReturnType<typeof viewOf>;

/** Fields are picked, not removed, so nothing about a missed problem slips out early. */
function problemView(problem: Problem, known: Known, work: ExerciseWork, attempt: number) {
  const { plant, rule } = known;
  const level = problem.level as Level | null;
  const isShown = level === null || level === 3;
  return {
    id: problem.id,
    caught: problem.caught,
    places: plant.places.map(({ location, span }) => ({ location, span: span ?? null })),
    level,
    nextLevel: level === null || level === 3 ? null : nextLevel(level, rule),
    messages: level === null ? [] : messagesUpTo(level, known, work, attempt),
    section: isShown || level === 2 ? { ...rule.source } : null,
    solution: isShown
      ? {
          rule: { id: rule.id, title: rule.title, statement: rule.statement },
          changes: plant.changes,
          consequence: plant.consequence,
        }
      : null,
  };
}

/** The mentor's prepared words, the same as for real work. At level 3 the planted change
 * itself is the example. */
function messagesUpTo(level: Level, known: Known, work: ExerciseWork, attempt: number) {
  const { rule, plant, document } = known;
  const topic: Topic = {
    rule,
    places: plant.places,
    unsure: false,
    work,
    section: {
      document: { id: rule.source.document, name: document },
      section: rule.source.section,
      title: "",
      text: "",
    },
    // The next time, the rule's other question.
    question: attempt - 1,
  };
  return ([0, 1, 2, 3] as const)
    .filter((step) => step <= level)
    .flatMap((step) => {
      const text = step === 3 ? words.example : hint(step, topic)?.text;
      return text ? [{ level: step, text }] : [];
    });
}
