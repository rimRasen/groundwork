/**
 * Plants the problems of an exercise in its clean draft (M15.1). The draft and the answer
 * come from the same step, so they can't disagree: a change that doesn't fit the clean draft,
 * or a place that isn't exact, is an error.
 */
import {
  type Cell,
  type EmailContent,
  type Problem,
  parseWorkpaper,
  type WorkpaperContent,
} from "@groundwork/core";
import type { ExerciseFile } from "./file.js";

export type ExerciseWork =
  | { type: "email"; content: EmailContent }
  | { type: "workpaper"; content: WorkpaperContent };

/** What was changed to plant a problem: words of an email, a file name or a whole cell. */
export type Change =
  /** `span` is where `now` stands in the draft. It is empty if words were only taken out. */
  | { in: "subject" | "body"; was: string; now: string; span: { start: number; end: number } }
  | { in: "attachments"; was: string; now: "" }
  | { in: "cell"; cell: string; was: string | number; now: string | number };

/** One known problem. The checker describes a place the same way. */
export type Plant = {
  rule: string;
  subtlety: "obvious" | "subtle";
  consequence: string;
  places: Problem[];
  /** Where a junior's mark counts too, though the checker doesn't point there (M15.2). */
  accept: Problem[];
  changes: Change[];
};
export type Planted = { work: ExerciseWork; plants: Plant[] };

type FileOf<T extends ExerciseFile["type"]> = Extract<ExerciseFile, { type: T }>;

export function applyPlants(file: ExerciseFile): Planted {
  try {
    return file.type === "email" ? plantInEmail(file) : plantInWorkpaper(file);
  } catch (error) {
    throw new Error(`${file.id}: ${(error as Error).message}`);
  }
}

/** The draft before anything was planted in it. */
export function cleanWork(file: ExerciseFile): ExerciseWork {
  const clean: ExerciseFile =
    file.type === "email" ? { ...file, plants: [] } : { ...file, plants: [] };
  return applyPlants(clean).work;
}

function plantInEmail({ clean, plants }: FileOf<"email">): Planted {
  const content = { ...clean, attachments: [...clean.attachments] };
  const made = plants.map(() => [] as Change[]);
  plants.forEach((plant, i) => {
    for (const change of plant.changes) {
      if ("detach" in change) {
        const at = content.attachments.indexOf(change.detach);
        if (at < 0) throw new Error(`"${change.detach}" is not attached`);
        content.attachments.splice(at, 1);
        made[i]?.push({ in: "attachments", was: change.detach, now: "" });
        continue;
      }
      const { in: field, find, put } = change;
      const start = placeOf(content[field], find);
      const end = start + find.length;
      // What was changed before and stands further down moves along.
      for (const other of made.flat()) {
        if (other.in !== field) continue;
        if (other.span.start < end && start < other.span.end) {
          throw new Error(`two changes are about "${find}"`);
        }
        if (other.span.start < end) continue;
        other.span.start += put.length - find.length;
        other.span.end += put.length - find.length;
      }
      content[field] = replaceOnce(content[field], find, put);
      const span = { start, end: start + put.length };
      made[i]?.push({ in: field, was: find, now: put, span });
    }
  });
  const placed = ({ location, words }: FileOf<"email">["plants"][number]["places"][number]) => {
    if (words === undefined) return { location };
    const text = location === "email.subject" ? content.subject : content.body;
    const start = placeOf(text, words);
    return { location, span: { start, end: start + words.length }, quote: words };
  };
  return {
    work: { type: "email", content },
    plants: plants.map(({ changes: _, places, accept, ...about }, i) => ({
      ...about,
      changes: made[i] ?? [],
      places: places.map(placed),
      accept: accept.map(placed),
    })),
  };
}

function plantInWorkpaper({ clean, plants }: FileOf<"workpaper">): Planted {
  const rows: Cell[][] = clean.map((row) => [...row]);
  const read = (name: string) => {
    const { row, column } = positionOf(name);
    return rows[row]?.[column] ?? "";
  };
  for (const change of plants.flatMap((plant) => plant.changes)) {
    const { row, column } = positionOf(change.cell);
    const now = read(change.cell);
    const cells = rows[row];
    if (!cells) throw new Error(`the sheet has no row for ${change.cell}`);
    if ("find" in change) {
      cells[column] = replaceOnce(String(now), change.find, change.put);
    } else {
      if (now !== change.from) throw new Error(`${change.cell} holds "${now}"`);
      cells[column] = change.to;
    }
  }
  const parsed = parseWorkpaper(rows.map((row) => Array.from(row, (cell) => cell ?? null)));
  if (!parsed.ok) throw new Error(`not the template: ${JSON.stringify(parsed.issues)}`);
  const placed = (place: FileOf<"workpaper">["plants"][number]["accept"][number]) => {
    const { location, cells, words } = place;
    if (!cells) return { location };
    if (words === undefined) return { location, span: { cells } };
    if (!cells.some((cell) => String(read(cell)).includes(words))) {
      throw new Error(`"${words}" is not in ${cells.join(", ")}`);
    }
    return { location, span: { cells }, quote: words };
  };
  return {
    work: { type: "workpaper", content: parsed.workpaper },
    plants: plants.map(({ changes, places, accept, ...about }) => ({
      ...about,
      changes: [...new Set(changes.map(({ cell }) => cell))].map((cell) => {
        const { row, column } = positionOf(cell);
        return { in: "cell", cell, was: clean[row]?.[column] ?? "", now: read(cell) };
      }),
      places: places.map(placed),
      accept: accept.map(placed),
    })),
  };
}

/** "C11" is row 10, column 2, counted from 0. */
const positionOf = (cell: string) => ({
  row: Number(cell.slice(1)) - 1,
  column: cell.charCodeAt(0) - "A".charCodeAt(0),
});

function placeOf(text: string, words: string): number {
  const at = text.indexOf(words);
  if (at < 0) throw new Error(`"${words}" is not in the text`);
  if (text.indexOf(words, at + 1) >= 0) throw new Error(`"${words}" is in the text twice`);
  return at;
}

function replaceOnce(text: string, find: string, put: string): string {
  const at = placeOf(text, find);
  return text.slice(0, at) + put + text.slice(at + find.length);
}
