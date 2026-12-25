/**
 * What a junior marked in their own work before its first check (M5.8). Optional, for the
 * junior only, and no evidence: nothing here reads or writes a skill number.
 *
 * The marks arrive together with the request for the first check and are stored in its
 * transaction. So they are always about the text that is checked, which is frozen from then on.
 */
import { isDeepStrictEqual } from "node:util";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Transaction } from "../db/request.js";
import {
  checks,
  findings,
  ruleVersions,
  selfReviews,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import type { MarkPlace } from "../draft-reviews/match.js";
import { Place, readPlace } from "../draft-reviews/places.js";
import { AppError } from "../errors.js";
import type { MentorWork } from "../mentor/place.js";
import { type Found, rulesAtMarks } from "./compare.js";

/** An empty subject has no words that could be marked. */
const NoSubject = z.object({ location: z.literal("email.subject"), span: z.null() });

export const SelfReview = z
  .object({
    /** The version of the work that was looked at, as `GET /work-items/:id` gave it. */
    updatedAt: z.iso.datetime(),
    /** "I think it's clean". */
    looksClean: z.boolean(),
    marks: z.array(z.union([Place, NoSubject])).max(500),
  })
  // Neither of the two is skipping: then nothing is sent.
  .refine(({ looksClean, marks }) => looksClean === (marks.length === 0), { path: ["marks"] });
export type SelfReview = z.infer<typeof SelfReview>;

type Item = Pick<
  typeof workItems.$inferSelect,
  "id" | "organizationId" | "juniorId" | "type" | "updatedAt"
>;

/**
 * Stores the self-review with the first check. The caller has locked the item. The same one
 * sent again (a double click, or an answer that got lost) changes nothing.
 */
export async function storeSelfReview(
  tx: Transaction,
  item: Item,
  current: { content: unknown; isFirst: boolean },
  { updatedAt, looksClean, marks: sent }: SelfReview,
) {
  if (!current.isFirst) {
    const [stored] = await tx.select().from(selfReviews).where(eq(selfReviews.workItemId, item.id));
    const work = await firstCheckOf(tx, item.id);
    const isSame =
      stored?.looksClean === looksClean &&
      isDeepStrictEqual(stored.marks, work && placesIn(work.work, sent));
    if (!isSame) throw new AppError("already_checked", 409);
    return;
  }
  if (item.updatedAt.getTime() !== Date.parse(updatedAt)) {
    throw new AppError("changed_elsewhere", 409);
  }
  const marks = placesIn({ type: item.type, content: current.content } as MentorWork, sent);
  if (!marks) throw new AppError("invalid_input", 422, undefined, { fields: ["selfReview.marks"] });
  const { organizationId, juniorId, id: workItemId } = item;
  await tx.insert(selfReviews).values({ organizationId, juniorId, workItemId, looksClean, marks });
}

/** Undefined if the work has no such place. */
function placesIn(work: MentorWork, sent: SelfReview["marks"]): MarkPlace[] | undefined {
  const marks: MarkPlace[] = [];
  for (const place of sent) {
    const mark = placeIn(work, place);
    if (!mark) return undefined;
    const { location, span } = mark;
    if (!marks.some((one) => isDeepStrictEqual(one, { location, span }))) {
      marks.push({ location, span });
    }
  }
  return marks;
}

function placeIn(work: MentorWork, place: SelfReview["marks"][number]) {
  if (place.span === null && place.location === "email.subject") {
    const isEmpty = work.type === "email" && work.content.subject === "";
    return isEmpty ? { location: place.location, span: null, quote: null } : undefined;
  }
  return readPlace(place as Place, work);
}

/** The first check of the item, and the text it was made on. Undefined once that is cleared. */
async function firstCheckOf(tx: Transaction, workItemId: string) {
  const [first] = await tx
    .select({ checkId: checks.id, type: workItems.type, content: workItemRevisions.content })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(and(eq(workItems.id, workItemId), eq(workItemRevisions.isFirstDraft, true)))
    .orderBy(asc(checks.createdAt))
    .limit(1);
  if (!first?.content) return undefined;
  // Written by the work item service only, so it fits the type.
  const work = { type: first.type, content: first.content } as MentorWork;
  return { checkId: first.checkId, work };
}

/**
 * The item's self-review beside what its first check has found so far. Undefined when the
 * junior skipped it, or when the text has been deleted.
 */
async function compared(tx: Transaction, workItemId: string) {
  const [stored] = await tx
    .select()
    .from(selfReviews)
    .where(eq(selfReviews.workItemId, workItemId));
  if (!stored?.marks) return undefined;
  const first = await firstCheckOf(tx, workItemId);
  if (!first) return undefined;
  const found = await tx
    .select({ ruleId: ruleVersions.ruleId, location: findings.location, span: findings.span })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .where(eq(findings.checkId, first.checkId));
  const { work, checkId } = first;
  const { looksClean } = stored;
  // Written here only.
  const places = stored.marks as MarkPlace[];
  const rules = rulesAtMarks(places, found as Found[], work);
  const marks = places.map((place, i) => ({
    ...place,
    quote: placeIn(work, place as Place)?.quote ?? null,
    rules: rules[i] ?? [],
  }));
  return { checkId, looksClean, marks, found: new Set(found.map(({ ruleId }) => ruleId)) };
}

/** The rules whose problem the junior had marked. Of two equally severe problems, the mentor
 * starts with the one that isn't in here (docs/design/mentor-policy.md). */
export async function spottedRules(tx: Transaction, workItemId: string): Promise<Set<string>> {
  return new Set((await compared(tx, workItemId))?.marks.flatMap(({ rules }) => rules));
}

/**
 * What the junior gets with their first check, and with no other. Which marks were spotted is
 * told only once the check is complete: until then "1 of 2" could still become "1 of 3".
 */
export async function selfReviewIn(
  tx: Transaction,
  check: { workItemId: string; checkId: string; status: string },
  threadOf: ReadonlyMap<string, string>,
  /** The rules whose problem is held back (M6.7): 2 is counted, 3 isn't mentioned at all. */
  heldBack: ReadonlyMap<string, 2 | 3>,
) {
  const review = await compared(tx, check.workItemId);
  if (review?.checkId !== check.checkId) return null;
  const isComplete = check.status === "done";
  const threads = (rules: Iterable<string>) =>
    [...rules].flatMap((rule) => threadOf.get(rule) ?? []).sort();
  const spotted = new Set(review.marks.flatMap(({ rules }) => rules));
  const told = [...review.found].filter((rule) => heldBack.get(rule) !== 3);
  const missed = told.filter((rule) => !spotted.has(rule));
  return {
    looksClean: review.looksClean,
    marks: review.marks.map(({ rules, ...mark }) => ({
      ...mark,
      /** The conversations about this place. Empty: the check flagged nothing here. */
      threadIds: isComplete ? threads(rules) : null,
    })),
    result: isComplete
      ? { spotted: spotted.size, total: told.length, missed: threads(missed) }
      : null,
  };
}
