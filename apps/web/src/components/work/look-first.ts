/** What a junior marks in their own work before its first check (M5.8). Pure. */
import { type AnyWork, isInSubject, isSamePlace, type Place, wordsOf } from "../marking/places";
import { fingerprint, wordsAfter } from "./marks";

export type OwnMark = Place & { id: string };

export function toggled(marks: OwnMark[], { location, span }: Place): OwnMark[] {
  const others = marks.filter((mark) => !isSamePlace(mark, { location, span }));
  if (others.length < marks.length) return others;
  return [...marks, { id: `${location} ${JSON.stringify(span)}`, location, span }];
}

const isEmptySubject = (work: AnyWork) => work.type === "email" && work.content.subject === "";

/**
 * The marks in the next version of the work. In an email a mark moves along with its words and
 * goes once they change; that something is missing can still be true. Another version of a
 * workpaper is another sheet, so nothing in it is marked.
 */
export function moved(marks: OwnMark[], was: AnyWork, now: AnyWork): OwnMark[] {
  if (marks.length === 0 || was.content === now.content) return marks;
  if (was.type !== "email" || now.type !== "email") {
    return JSON.stringify(was.content) === JSON.stringify(now.content) ? marks : [];
  }
  return marks.flatMap((mark) => {
    const words = wordsOf(mark);
    if (!words) return isInSubject(mark) && !isEmptySubject(now) ? [] : [mark];
    const field = isInSubject(mark) ? "subject" : "body";
    const span = wordsAfter(was.content[field], now.content[field], words);
    return span ? [{ ...mark, span }] : [];
  });
}

/** Tells whether a text is the one that kept marks belong to, without holding any of it. */
const printOf = ({ content }: AnyWork) =>
  "subject" in content
    ? fingerprint(content.subject, content.body)
    : fingerprint(JSON.stringify(content));

/** For a reload. */
export const toKeep = (marks: OwnMark[], work: AnyWork) =>
  JSON.stringify({ print: printOf(work), marks });

export function fromKept(kept: string | null, work: AnyWork): OwnMark[] {
  const copy = JSON.parse(kept ?? "null");
  return copy?.print === printOf(work) ? copy.marks : [];
}
