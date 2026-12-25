/**
 * Compares the places a junior marked before the first check with what that check found
 * (M5.8). Only places, by the same rules as for an AI draft (../draft-reviews/match.ts). Pure.
 */
import type { Problem } from "@groundwork/core";
import { isAtPlace, type MarkPlace } from "../draft-reviews/match.js";
import type { MentorWork } from "../mentor/place.js";

export type Found = Pick<Problem, "location"> & {
  ruleId: string;
  span: NonNullable<Problem["span"]> | null;
};

/**
 * The rules whose problem is at each mark's place, in the order of the marks. One rule is one
 * problem, as it is one conversation: marking any of its places is enough. A mark at none of
 * them isn't wrong: the check can miss things.
 */
export function rulesAtMarks(marks: MarkPlace[], found: Found[], work: MentorWork): string[][] {
  const places = new Map<string, Problem[]>();
  for (const { ruleId, location, span } of found) {
    const place = { location, ...(span && { span }) };
    places.set(ruleId, [...(places.get(ruleId) ?? []), place]);
  }
  return marks.map((mark) =>
    [...places].flatMap(([ruleId, problem]) => (isAt(mark, problem, work) ? [ruleId] : [])),
  );
}

function isAt(mark: MarkPlace, places: Problem[], work: MentorWork): boolean {
  // Only an empty subject has no words to mark. No exercise has one.
  if (!mark.span && mark.location === "email.subject") {
    return places.some(({ location, span }) => location === "email.subject" && !span);
  }
  return isAtPlace(mark, { places, accept: [], changes: [] }, work);
}
