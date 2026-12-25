/**
 * Where an email's findings are marked while its text changes (M4.6). Pure.
 *
 * A finding points at the text that was checked. A trace remembers which pieces of that text
 * are still there, and where they are now. A mark moves along with its words, and goes away
 * for good once they change: words that were removed and typed again are new words.
 */
import type { Look } from "./conversations";
import type { Finding } from "./use-check";
import type { EmailContent } from "./work-items";

/** Where the marked words start and end, for `slice`. */
export type Span = readonly [start: number, end: number];

export type Mark = {
  id: string;
  kind: Finding["kind"];
  field: "subject" | "body" | "attachments";
  /** Without a span, this place is marked as a whole. */
  place: "words" | "subject" | "whole" | "end" | "attachments";
  span?: Span;
  look?: Look;
};

/** The place that a finding without words is about. */
export function wholePlace(location: string): Exclude<Mark["place"], "words"> {
  if (location === "email.subject") return "subject";
  if (location === "email.body") return "whole";
  return location === "email.attachments" ? "attachments" : "end";
}

/** The checked text from `from` to `to` starts at `at` now. */
type Piece = { from: number; to: number; at: number };
type Trace = {
  text: string;
  /** The checked text. Missing after a reload. */
  checked?: string;
  /** The length of the checked text. */
  length: number;
  pieces: Piece[];
  touched: boolean;
};
export type Traces = {
  subject: Trace;
  body: Trace;
  attachments: { text: string; touched: boolean };
  /** Where the end of the checked email starts: its closing words. */
  end: number;
  /** False if the checked text isn't known, only a later one. */
  known: boolean;
};

const isWord = (text: string, at: number) => /[\p{L}\p{N}]/u.test(text.charAt(at));

function start(text: string): Trace {
  const pieces = text ? [{ from: 0, to: text.length, at: 0 }] : [];
  return { text, checked: text, length: text.length, pieces, touched: false };
}

/** What happened between two texts, seen as one replaced part. */
function followText(trace: Trace, next: string): Trace {
  const { text } = trace;
  if (text === next) return trace;
  const shortest = Math.min(text.length, next.length);
  let before = 0;
  while (before < shortest && text[before] === next[before]) before++;
  let after = 0;
  while (after < shortest - before && text.at(-1 - after) === next.at(-1 - after)) after++;
  const oldEnd = text.length - after;
  const newEnd = next.length - after;

  const pieces: Piece[] = [];
  for (const { from, to, at } of trace.pieces) {
    const end = at + to - from;
    // What was typed right at a word belongs to it, so the rest of that word has changed too.
    let left = Math.min(end, before);
    if (left === before && isWord(next, before)) while (left > at && isWord(next, left - 1)) left--;
    if (left > at) pieces.push({ from, to: from + left - at, at });
    let right = Math.max(at, oldEnd);
    const shift = newEnd - oldEnd;
    if (right === oldEnd && newEnd > 0 && isWord(next, newEnd - 1)) {
      while (right < end && isWord(text, right)) right++;
    }
    if (right < end) pieces.push({ from: from + right - at, to, at: right + shift });
  }
  return { ...trace, text: next, pieces, touched: true };
}

/** Where these words of the checked text are now. Undefined if anything in them changed. */
function find({ pieces }: Trace, from: number, to: number): Span | undefined {
  const piece = pieces.find((one) => one.from <= from && to <= one.to);
  return piece && [piece.at + from - piece.from, piece.at + to - piece.from];
}

/** Where words of one text are in the next one. Undefined if anything in them changed. */
export function wordsAfter(was: string, now: string, span: { start: number; end: number }) {
  const found = find(followText(start(was), now), span.start, span.end);
  return found && { start: found[0], end: found[1] };
}

const CLOSING =
  /^(?:(?:with )?(?:kind|best|warm) (?:regards|wishes)|regards|(?:many )?thanks|thank you|yours \w+|sincerely|cheers)\b[^\n.!?]{0,15}$/gim;
/** From the closing words on, or else the last paragraph. */
function endOf(body: string): number {
  const closing = [...body.matchAll(CLOSING)].at(-1);
  return closing ? closing.index : body.trimEnd().lastIndexOf("\n\n") + 1;
}

const listed = (attachments: string[]) => attachments.join("\n");

/** Starts from a text just as it was checked, or, if not `known`, from a later one. */
export function startTraces({ subject, body, attachments }: EmailContent, known = true): Traces {
  return {
    subject: start(subject),
    body: start(body),
    attachments: { text: listed(attachments), touched: false },
    end: endOf(body),
    known,
  };
}

export function follow(traces: Traces, { subject, body, attachments }: EmailContent): Traces {
  const list = listed(attachments);
  const next: Traces = {
    ...traces,
    subject: followText(traces.subject, subject),
    body: followText(traces.body, body),
    attachments:
      list === traces.attachments.text ? traces.attachments : { text: list, touched: true },
  };
  const isSame =
    next.subject === traces.subject &&
    next.body === traces.body &&
    next.attachments === traces.attachments;
  return isSame ? traces : next;
}

/** The marks that still stand. */
export function marksOf(findings: Finding[], traces: Traces): Mark[] {
  return findings.flatMap((finding): Mark[] => {
    const { id, kind, location, span } = finding;
    const field = location === "email.subject" ? "subject" : "body";
    if (location === "email.attachments" && traces.attachments.touched) return [];
    if (span && "start" in span) {
      const now = placeNow(finding, span, traces[field]);
      return now ? [{ id, kind, field, place: "words", span: now }] : [];
    }

    // Something is missing here. Nobody can say which words would show that it still is.
    if (location === "email.body") return [{ id, kind, field, place: "whole" }];
    if (!traces.known) return [];
    if (location === "email.attachments") {
      return [{ id, kind, field: "attachments", place: "attachments" }];
    }
    const { subject, body, end } = traces;
    if (field === "subject") return subject.touched ? [] : [{ id, kind, field, place: "subject" }];
    const isThere =
      !body.touched || (body.length > 0 && find(body, end, body.length)?.[1] === body.text.length);
    return isThere ? [{ id, kind, field, place: "end" }] : [];
  });
}

type CheckedSpan = { start: number; end: number };

function placeNow({ quote, location }: Finding, span: CheckedSpan, trace: Trace): Span | undefined {
  const found = inChecked(trace.checked, span, quote);
  if (!found) return undefined;
  const { start, end } = found;
  // Text added anywhere to a line that is marked as a whole changes it.
  if (start === 0 && end === trace.length && trace.touched) return undefined;
  const now = find(trace, start, end);
  if (location !== "email.signature" || !now) return now;
  // A signature grows by the lines below it, up to the next empty line.
  const isLast = end === trace.length;
  if (isLast) return now[1] === trace.text.length ? now : undefined;
  return find(trace, start, Math.min(end + 2, trace.length)) && now;
}

/** The place of the quote. Another one if the text isn't the checked one: then only words that
 * are there once can be told apart. */
function inChecked(
  text: string | undefined,
  { start, end }: CheckedSpan,
  quote: string | null,
): CheckedSpan | undefined {
  if (text === undefined || quote === null || text.slice(start, end) === quote) {
    return { start, end };
  }
  const first = text.indexOf(quote);
  if (first < 0 || text.indexOf(quote, first + 1) >= 0) return undefined;
  return { start: first, end: first + quote.length };
}

/**
 * For a reload: the places without the text, which only its owner's work item may hold. The
 * text's fingerprint tells whether they still fit.
 */
export function toKeep({ subject, body, attachments, end, known }: Traces): string {
  const places = ({ length, pieces, touched }: Trace) => ({ length, pieces, touched });
  const print = fingerprint(subject.text, body.text, attachments.text);
  return JSON.stringify({
    print,
    subject: places(subject),
    body: places(body),
    attachments: attachments.touched,
    end,
    known,
  });
}

export function fromKept(kept: string, content: EmailContent): Traces | undefined {
  const list = listed(content.attachments);
  const { print, subject, body, attachments, end, known } = JSON.parse(kept);
  if (print !== fingerprint(content.subject, content.body, list)) return undefined;
  // Places in a text that was never the checked one can't be used without that text.
  if (!known) return undefined;
  return {
    subject: { ...subject, text: content.subject },
    body: { ...body, text: content.body },
    attachments: { text: list, touched: attachments },
    end,
    known,
  };
}

/** Short, and practically never the same for two texts. */
export function fingerprint(...texts: string[]): string {
  const text = JSON.stringify(texts);
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return `${text.length}:${hash}`;
}
