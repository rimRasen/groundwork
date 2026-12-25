/**
 * Compares the places a junior marked in an AI draft with the places of the planted problems
 * (M15.2). Only places: code can't judge the reason, so the page shows both side by side.
 * The same rules hold for a junior's own work and what the check found there (M5.8,
 * ../self-review/compare.ts). Pure. In words: docs/design/screens.md, "Reviewing an AI draft".
 */
import type { Location } from "@groundwork/core";
import type { ExerciseWork, Plant } from "../exercises/plant.js";
import { paragraphs } from "../mentor/place.js";

type Words = { start: number; end: number };
export type MarkPlace = {
  location: Location;
  /** None when the junior says that something is missing there. */
  span: Words | { cells: string[] } | null;
};

/** Where a problem is. The checker's findings have only their `places` (M5.8). */
type AtPlaces = Pick<Plant, "places" | "accept" | "changes">;

/** The mark counts as having found this problem: where it is, or where its exercise says that
 * a mark is as good (`accept`). */
export function isAtPlace(mark: MarkPlace, plant: AtPlaces, work: ExerciseWork): boolean {
  const others = plant.accept.map((place) => ({ ...plant, places: [place], changes: [] }));
  return [plant, ...others].some((one) => isAt(mark, one, work));
}

function isAt(mark: MarkPlace, plant: AtPlaces, work: ExerciseWork): boolean {
  if (!mark.span) return saysMissing(mark.location, plant);
  if ("cells" in mark.span) {
    return work.type === "workpaper" && atCells(mark.span.cells, plant, work.content);
  }
  return work.type === "email" && atWords(mark.location, mark.span, plant, work.content);
}

/** For problems that are something missing. The end of an email is a part of its message. */
function saysMissing(at: Location, { places }: AtPlaces): boolean {
  return places.some(({ location, span }) => {
    switch (location) {
      case "email.body":
        return !span && (at === "email.body" || at === "email.footer");
      case "email.signature":
      case "email.footer":
        return at === "email.footer";
      case "email.attachments":
        return at === "email.attachments";
      // A tick mark without an entry in the legend: either is the place.
      case "wp.lines.tick":
      case "wp.legend":
        return at === "wp.legend";
      case "wp.lines":
        return !span && at === "wp.lines";
      default:
        return false;
    }
  });
}

/** They share at least one letter, so an empty span overlaps nothing. */
const overlap = (a: Words, b: Words) => Math.max(a.start, b.start) < Math.min(a.end, b.end);

type Email = Extract<ExerciseWork, { type: "email" }>["content"];
/** The mark overlaps the words of the problem and doesn't reach into another paragraph. */
function atWords(location: Location, span: Words, plant: AtPlaces, { subject, body }: Email) {
  const field = location === "email.subject" ? "subject" : "body";
  const text = field === "subject" ? subject : body;
  const mark = trimmed(text, span);
  const inField = (at: Location) => (at === "email.subject") === (field === "subject");
  const pointed = plant.places.flatMap(({ location, span }) =>
    span && "start" in span && inField(location) ? [span] : [],
  );
  const changed = plant.changes.flatMap((change) => (change.in === field ? [change.span] : []));
  const blocks = paragraphs(text);
  // A required text that was reworded has no words of its own to point at: its paragraph has.
  const isReworded = plant.places.every(({ span }) => !span);
  const targets = [
    ...pointed,
    ...(isReworded ? blocks.filter((block) => changed.some((c) => overlap(c, block))) : changed),
  ];
  return (
    targets.some((target) => overlap(mark, target)) &&
    blocks
      .filter((block) => overlap(block, mark))
      .every((block) => targets.some((target) => overlap(block, target)))
  );
}

function trimmed(text: string, { start, end }: Words): Words {
  const words = text.slice(start, end);
  const from = start + words.length - words.trimStart().length;
  return { start: from, end: from + words.trim().length };
}

type Sheet = Extract<ExerciseWork, { type: "workpaper" }>["content"];
/** One of the marked cells belongs to the problem, and none is in a row that doesn't. */
function atCells(cells: string[], plant: AtPlaces, sheet: Sheet): boolean {
  const own = [
    ...plant.places.flatMap(({ span }) => (span && "cells" in span ? span.cells : [])),
    ...plant.changes.flatMap((change) => (change.in === "cell" ? [change.cell] : [])),
  ];
  const accepted = new Set(own.flatMap((cell) => related(cell, sheet)));
  const rows = new Set([...accepted].map(rowOf));
  return cells.some((cell) => accepted.has(cell)) && cells.every((cell) => rows.has(rowOf(cell)));
}

const rowOf = (cell: string) => Number(cell.slice(1));
const inRow = (columns: string, row: number) => [...columns].map((column) => `${column}${row}`);

/** The cells that show the same problem: which of the amounts in a row is wrong is often a
 * matter of view. */
function related(cell: string, { totals, trial_balance, unreconciled, legend }: Sheet): string[] {
  const [column, row] = [cell.charAt(0), rowOf(cell)];
  // The header and the sign-offs: a label with its value or date.
  if (row <= 7) return inRow("ABC", row);
  if (legend.some((entry) => entry.row === row)) return inRow("AB", row);
  if (!"CDE".includes(column)) return [cell];
  // The difference below the trial balance is calculated from it.
  const below = row === trial_balance.row && totals.row < row ? inRow("D", unreconciled.row) : [];
  return [...inRow("CDE", row), ...below];
}
