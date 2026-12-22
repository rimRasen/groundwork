/** Finding exact places in a text, for evidence spans. */
import type { Location } from "../playbook/index.js";
import type { EmailWork, Problem } from "./types.js";

type Span = { start: number; end: number };

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches any of these phrases as whole words, across line breaks. Not the "u" in "U.S.". */
export function phrases(list: string[]): RegExp[] {
  if (list.length === 0) return [];
  // The longest first, so "see WP D" is preferred to "see".
  const any = [...list]
    .sort((a, b) => b.length - a.length)
    .map((phrase) => literal(phrase.trim()).replace(/\s+/g, "\\s+"))
    .join("|");
  return [
    new RegExp(
      `(?<![\\p{L}\\p{N}&'’-]|\\p{L}\\.)(?:${any})(?![\\p{L}\\p{N}&'’-]|\\.\\p{L})`,
      "giu",
    ),
  ];
}

/** Every match of the patterns. Matches with only spaces between them count as one. */
export function findSpans(text: string, patterns: RegExp[]): Span[] {
  const spans = patterns
    .flatMap((pattern) => [...text.matchAll(pattern)])
    .filter((match) => match[0].length > 0)
    .map((match) => ({ start: match.index, end: match.index + match[0].length }))
    .sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && text.slice(last.end, span.start).trim() === "") {
      last.end = Math.max(last.end, span.end);
    } else merged.push(span);
  }
  return merged;
}

export function problemAt(text: string, span: Span, location: Location): Problem {
  return { location, span, quote: text.slice(span.start, span.end) };
}

/** Problems for every match in the subject and the body. */
export function findInEmail(
  { content }: EmailWork,
  patterns: RegExp[],
  location: Location,
): Problem[] {
  const { subject, body } = content;
  return [
    ...findSpans(subject, patterns).map((span) => problemAt(subject, span, "email.subject")),
    ...findSpans(body, patterns).map((span) => problemAt(body, span, location)),
  ];
}
