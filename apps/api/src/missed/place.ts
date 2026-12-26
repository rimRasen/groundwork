/** Where in a piece of work a missed problem is, as a person names it (M8.4). */
import {
  type EmailContent,
  type Problem,
  placesOf,
  type Work,
  type WorkpaperContent,
} from "@groundwork/core";
import { z } from "zod";
import { materialOf } from "../checker/material.js";

/** Marked words in an email, cells of a workpaper, or null when something is missing. */
export const Place = z
  .union([
    z.strictObject({
      field: z.enum(["subject", "body"]),
      start: z.int().min(0),
      end: z.int().min(1),
    }),
    z.strictObject({ cells: z.array(z.string().max(10)).min(1).max(50) }),
  ])
  .nullable();
export type Place = z.infer<typeof Place>;

/** "b10, C10" as ["B10", "C10"]. */
export const cellsFrom = (text: string) => [
  ...new Set(
    text
      .toUpperCase()
      .split(/[\s,;]+/)
      .filter(Boolean),
  ),
];

/** Undefined when the place isn't in this work. */
export function findPlace(
  type: Work["type"],
  content: unknown,
  place: NonNullable<Place>,
): Problem | undefined {
  if ("cells" in place) {
    return type === "workpaper"
      ? placeOfCells(content as WorkpaperContent, cellsFrom(place.cells.join(" ")))
      : undefined;
  }
  if (type !== "email") return undefined;
  const { field, start, end } = place;
  const text = (content as EmailContent)[field];
  const quote = text.slice(start, end);
  if (end > text.length || quote.trim() === "") return undefined;
  return { location: `email.${field}`, span: { start, end }, quote };
}

/** Cells of the sheet's parts and lines. An empty one counts too. */
export function placeOfCells(content: WorkpaperContent, cells: string[]): Problem | undefined {
  if (!content.layout) return placeInTemplate(content, cells);
  const { at } = placesOf(content);
  const found = cells.flatMap((cell) => at.get(cell) ?? []);
  const filled = found.filter(({ value }) => value !== "");
  const [first] = [...filled, ...found];
  if (!first || found.length < cells.length) return undefined;
  // A text over several rows is one text.
  const quote = [...new Set(filled.map(({ value }) => value))].join(" | ");
  return { location: first.location, span: { cells }, ...(quote ? { quote } : {}) };
}

/** Our template has six columns, in rows that this sheet has. */
function placeInTemplate(content: WorkpaperContent, cells: string[]): Problem | undefined {
  const { pieces, original } = materialOf({
    type: "workpaper",
    content,
    context: { engagementIndex: [], staffInitials: [] },
  });
  const parts = [content.totals, content.trial_balance, content.unreconciled, content.conclusion];
  const rows = [...content.lines, ...content.legend, ...parts].map(({ row }) => row);
  const isThere = (cell: string) => {
    const row = Number(/^[A-F]([1-9]\d*)$/.exec(cell)?.[1]);
    return row <= 7 || rows.includes(row);
  };
  if (cells.length === 0 || !cells.every(isThere)) return undefined;
  const filled = pieces.filter(({ cell }) => cell !== undefined && cells.includes(cell));
  const quote = filled.map(({ start, end }) => original.slice(start, end)).join(" | ");
  return {
    location: filled[0]?.location ?? partOf(content, cells[0] as string),
    span: { cells },
    ...(quote ? { quote } : {}),
  };
}

/** An empty cell has no words that say where it is. */
function partOf(content: WorkpaperContent, cell: string): Problem["location"] {
  const row = Number(cell.slice(1));
  if (row === 5) return "wp.header.objective";
  if (row < 5) return "wp.header";
  if (row === 6) return "wp.signoff.preparer";
  if (row === 7) return "wp.signoff.reviewer";
  if (content.lines.some((line) => line.row === row)) {
    return cell.startsWith("F") ? "wp.lines.tick" : "wp.lines";
  }
  if (content.legend.some((entry) => entry.row === row)) return "wp.legend";
  return content.conclusion.row === row ? "wp.conclusion" : "wp.totals";
}
