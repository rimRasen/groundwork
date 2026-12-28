/** Says where a finding is, in the words a person would use (hint level 0). Pure. */
import {
  type EmailWork,
  type Location,
  type Problem,
  placeOf,
  type WorkpaperWork,
} from "@groundwork/core";
import { places as words } from "./words.js";

/** A place as the checker finds it, or as the database returns it (with nulls). */
export type Place = {
  location: Location;
  span?: Problem["span"] | null;
  quote?: string | null;
};
export type MentorWork =
  | Pick<EmailWork, "type" | "content">
  | Pick<WorkpaperWork, "type" | "content">;

type Span = { start: number; end: number };

/** More places than this aren't listed: they are all highlighted anyway. */
const MOST_NAMED = 3;
/** In a longer paragraph, naming the paragraph alone doesn't say where to look. */
const SENTENCES_IN_A_SHORT_PARAGRAPH = 3;

export function namePlaces(places: Place[], work: MentorWork): string {
  if (work.type === "workpaper") return nameCells(places, work.content);
  const { body } = work.content;
  const names = [...new Set(places.flatMap((place) => nameInEmail(place, body)))];
  return names.length > MOST_NAMED ? words.manyInEmail : words.together(names);
}

function nameInEmail({ location, span }: Place, body: string): string[] {
  if (location === "email.subject") return [words.subject];
  if (!span || !("start" in span)) {
    // Something is missing. Its usual position is a place; its name would give it away.
    const atTheEnd = location === "email.signature" || location === "email.footer";
    return [atTheEnd ? words.endOfEmail : words.wholeEmail];
  }
  if (location === "email.signature") return [words.signature];

  const all = paragraphs(body);
  const greeting = all.length > 1 && isGreeting(textAt(body, all[0])) ? 1 : 0;
  const closing = all.findLastIndex((p, i) => i >= greeting && CLOSING.test(textAt(body, p)));
  const names = all.flatMap((paragraph, i) => {
    if (!overlap(paragraph, span)) return [];
    if (i < greeting) return [words.greeting];
    if (closing >= 0 && i >= closing) return [words.endOfEmail];
    const inside = sentences(textAt(body, paragraph));
    const hit = inside.flatMap((sentence, n) =>
      overlap(shift(sentence, paragraph.start), span) ? [n] : [],
    );
    return inside.length > SENTENCES_IN_A_SHORT_PARAGRAPH && hit.length === 1
      ? [words.sentence(hit[0] as number, i - greeting)]
      : [words.paragraph(i - greeting)];
  });
  return names.length > 0 ? names : [words.wholeEmail];
}

const textAt = (text: string, span: Span | undefined) =>
  span ? text.slice(span.start, span.end) : "";
const overlap = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
const shift = (span: Span, by: number) => ({ start: span.start + by, end: span.end + by });

/** Blocks of text with an empty line between them. */
export function paragraphs(body: string): Span[] {
  return [...body.matchAll(/\S[\s\S]*?(?=\r?\n[ \t]*\r?\n|\s*$)/g)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** "Dear Ben," on its own line isn't what a person would call the first paragraph. */
const isGreeting = (text: string) => !text.includes("\n") && /^(dear|hello|hi)\b|,$/i.test(text);

/** The line that ends the email ("Thank you." with a full stop is ordinary text). What follows is the signature and the firm's notice. */
const CLOSING =
  /^(?:(?:with )?(?:kind|best|warm) (?:regards|wishes)|regards|(?:many )?thanks|thank you|yours \w+|sincerely|cheers)\b[^\n.!?]{0,15}(?:\r?\n|$)/i;

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
export function sentences(text: string): Span[] {
  return [...segmenter.segment(text)]
    .filter(({ segment }) => segment.trim() !== "")
    .map(({ index, segment }) => ({ start: index, end: index + segment.trimEnd().length }));
}

function sectionOf(location: Location): string {
  if (location.startsWith("wp.header")) return words.sections.header;
  if (location.startsWith("wp.signoff")) return words.sections.signoff;
  if (location === "wp.totals") return words.sections.totals;
  if (location === "wp.legend") return words.sections.legend;
  return words.sections.table;
}

/** All places are in the same part of the sheet: an exact rule has one location, and a rule
 * judged by a model gives one place at most. */
function nameCells(places: Place[], { layout }: WorkpaperWork["content"]): string {
  const location = places[0]?.location ?? "wp.lines";
  const written = places.some(({ quote }) => quote);
  const cells = places.flatMap(({ span }) => (span && "cells" in span ? span.cells : []));
  if (location === "wp.conclusion") {
    if (written) return words.conclusion;
    // Some firms have it above the table: then the end of the sheet is the wrong place to look.
    const isOnTop = layout && cells[0] && placeOf(cells[0]).row < layout.header_row;
    return isOnTop ? words.cells(cells.slice(0, 1), words.sections.header) : words.endOfSheet;
  }
  if (location === "wp.header.objective" && written) return words.objective;

  const section = sectionOf(location);
  const unique = [...new Set(cells)];
  if (unique.length === 0) return section;
  return unique.length > MOST_NAMED ? words.manyCells(section) : words.cells(unique, section);
}
