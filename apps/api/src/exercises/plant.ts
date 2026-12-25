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

/** One known problem. The checker describes a place the same way. */
export type Plant = {
  rule: string;
  subtlety: "obvious" | "subtle";
  consequence: string;
  places: Problem[];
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
  for (const change of plants.flatMap((plant) => plant.changes)) {
    if ("detach" in change) {
      const at = content.attachments.indexOf(change.detach);
      if (at < 0) throw new Error(`"${change.detach}" is not attached`);
      content.attachments.splice(at, 1);
    } else {
      content[change.in] = replaceOnce(content[change.in], change.find, change.put);
    }
  }
  return {
    work: { type: "email", content },
    plants: plants.map(({ changes: _, places, ...about }) => ({
      ...about,
      places: places.map(({ location, words }) => {
        if (words === undefined) return { location };
        const text = location === "email.subject" ? content.subject : content.body;
        const start = placeOf(text, words);
        return { location, span: { start, end: start + words.length }, quote: words };
      }),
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
  return {
    work: { type: "workpaper", content: parsed.workpaper },
    plants: plants.map(({ changes: _, places, ...about }) => ({
      ...about,
      places: places.map(({ location, cells, words }) => {
        if (words === undefined) return { location, span: { cells } };
        if (!cells.some((cell) => String(read(cell)).includes(words))) {
          throw new Error(`"${words}" is not in ${cells.join(", ")}`);
        }
        return { location, span: { cells }, quote: words };
      }),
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
