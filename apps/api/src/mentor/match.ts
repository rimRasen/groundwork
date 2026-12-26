/**
 * Compares two versions of the same work: is a problem still at the same place, and did the
 * text there change (M5.4)? Pure. An email is compared word by word, a workpaper row by row.
 * It is a best guess: after a full rewrite nobody can say which sentence became which.
 */
import {
  type EmailContent,
  followCell,
  type InSheet,
  placesOf,
  type WorkpaperContent,
} from "@groundwork/core";
import { type MentorWork, type Place, paragraphs } from "./place.js";

/** Above this many pairs of words the changed part counts as one block. It is compared
 * inside a database transaction, so it may not take long. */
const MOST_PAIRS = 4_000_000;

/** Whether `now`, a place in `after`, is where `before` was in the older version. */
export function samePlace(before: Place, now: Place, was: MentorWork, is: MentorWork): boolean {
  // Something is missing: there are no words to follow.
  if (!before.span || !now.span) return before.location === now.location;
  if (was.type === "workpaper" && is.type === "workpaper") {
    const cells = cellsOf(now);
    const [old, current] = [placesOf(was.content), placesOf(is.content)];
    const rows = alignRows(was.content, is.content);
    return cellsOf(before).some((cell) => {
      const place = old.at.get(cell);
      const next = place && followCell(place, current, rows);
      return next !== undefined && cells.includes(next);
    });
  }
  if (was.type !== "email" || is.type !== "email") return false;
  if (inSubject(before) !== inSubject(now)) return false;
  // The same words, only moved, are not a problem that was solved.
  if (before.quote && before.quote === now.quote) return true;
  const [old, current] = [textOf(before, was.content), textOf(now, is.content)];
  const [from, to] = [wordsAt(old, before.span), wordsAt(current, now.span)];
  const partner = alignWords(old, current);
  let start = from.first;
  while (start >= 0 && partner(start) === undefined) start--;
  let end = from.last;
  while (partner(end) === undefined) end++;
  const first = (partner(start) as number) + (start === from.first ? 0 : 1);
  const last = (partner(end) as number) - (end === from.last ? 0 : 1);
  return to.first <= last && first <= to.last;
}

/** Whether the paragraph or the row around a place changed. Words added right before or
 * after a paragraph count: the fix can be a sentence next to it. */
export function changedAt(place: Place, was: MentorWork, is: MentorWork): boolean {
  if (was.type === "workpaper" && is.type === "workpaper") {
    const rows = alignRows(was.content, is.content);
    const [old, current] = [placesOf(was.content), placesOf(is.content)];
    return cellsOf(place).some((cell) => {
      const before = old.at.get(cell);
      const now = current.at.get((before && followCell(before, current, rows)) ?? "");
      return !before || !now || rowText(was.content, before) !== rowText(is.content, now);
    });
  }
  if (was.type !== "email" || is.type !== "email") return true;
  const [old, current] = [textOf(place, was.content), textOf(place, is.content)];
  const { span } = place;
  const around =
    span && "start" in span
      ? paragraphs(old).filter((one) => one.start < span.end && span.start < one.end)
      : [{ start: 0, end: old.length }];
  const partner = alignWords(old, current);
  return around.some((paragraph) => {
    const { first, last } = wordsAt(old, paragraph);
    const start = partner(first - 1);
    if (start === undefined) return true;
    for (let i = first; i <= last + 1; i++) {
      if (partner(i) !== start + i - first + 1) return true;
    }
    return false;
  });
}

// --- Emails --------------------------------------------------------------------------------

const inSubject = (place: Place) => place.location === "email.subject";
const textOf = (place: Place, { subject, body }: EmailContent) =>
  inSubject(place) ? subject : body;

const wordsOf = (text: string) => [...text.matchAll(/\S+/g)];

/** The first and last word a span touches. */
function wordsAt(text: string, span: NonNullable<Place["span"]>) {
  const { start, end } = "start" in span ? span : { start: 0, end: text.length };
  const words = wordsOf(text);
  const first = words.findIndex((word) => word.index + word[0].length > start);
  const last = words.findLastIndex((word) => word.index < end);
  return { first: first < 0 ? words.length : first, last };
}

/**
 * Which word of the new text each word of the old one became, or undefined if it is gone:
 * the longest common sequence of words. The positions just before the first word and just
 * after the last one belong together too, so a search always ends there.
 */
function alignWords(old: string, current: string): (word: number) => number | undefined {
  const a = wordsOf(old).map(([word]) => word);
  const b = wordsOf(current).map(([word]) => word);
  const partner = new Map([
    [-1, -1],
    [a.length, b.length],
  ]);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    partner.set(start, start++);
  }
  let [endA, endB] = [a.length, b.length];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) partner.set(--endA, --endB);

  const [rows, columns] = [endA - start, endB - start];
  if (rows * columns <= MOST_PAIRS) {
    // common[i, j]: the longest common sequence of what follows word i and word j.
    const width = columns + 1;
    const common = new Uint16Array((rows + 1) * width);
    const at = (i: number, j: number) => common[i * width + j] as number;
    const same = (i: number, j: number) => a[start + i] === b[start + j];
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = columns - 1; j >= 0; j--) {
        common[i * width + j] = same(i, j)
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
      }
    }
    for (let i = 0, j = 0; i < rows && j < columns; ) {
      if (same(i, j)) partner.set(start + i++, start + j++);
      else if (at(i + 1, j) >= at(i, j + 1)) i++;
      else j++;
    }
  }
  return (word) => partner.get(word);
}

// --- Workpapers ----------------------------------------------------------------------------

const cellsOf = ({ span }: Place) => (span && "cells" in span ? span.cells : []);

/** Which row of the new sheet each line and legend entry of the old one became. */
function alignRows(old: WorkpaperContent, current: WorkpaperContent) {
  const named = (from: { row: number; name: string }[], to: { row: number; name: string }[]) => {
    const rows = new Map<number, number>();
    const left = [...to];
    const take = (at: number) => left.splice(at, 1)[0]?.row;
    const renamed = from.filter(({ row, name }) => {
      const at = left.findIndex((one) => one.name === name);
      if (at < 0) return true;
      rows.set(row, take(at) as number);
      return false;
    });
    // The others in their order: a line whose description was corrected is the same line.
    for (const { row } of renamed) {
      const next = take(0);
      if (next) rows.set(row, next);
    }
    return rows;
  };
  const lines = ({ lines }: WorkpaperContent) =>
    lines.map(({ row, description }) => ({ row, name: description }));
  const legend = ({ legend }: WorkpaperContent) =>
    legend.map(({ row, symbol }) => ({ row, name: symbol }));
  return {
    lines: named(lines(old), lines(current)),
    legend: named(legend(old), legend(current)),
  };
}

/** What a line, an entry or a part says, without its row: that changes when a line is added
 * above it. */
function rowText(content: WorkpaperContent, { part, row, value }: InSheet): string {
  const { header, signoff, lines, legend, totals, trial_balance, unreconciled } = content;
  const [name = ""] = part.split(".");
  const own = (content.layout?.own.lines ?? []).filter((one) => one.row === row);
  const parts: Record<string, unknown> = {
    ...{ ...header, ...signoff, totals, trial_balance, unreconciled },
    conclusion: content.conclusion,
    lines: [lines.find((one) => one.row === row), own.map((one) => [one.column, one.value])],
    legend: legend.find((one) => one.row === row),
  };
  const found = name in parts ? parts[name] : value;
  return JSON.stringify(found, (key, value) => (key === "row" ? undefined : value));
}
