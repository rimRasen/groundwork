/** Checks a place that a junior marks in a draft, and reads the words that are there. Pure. */
import { type Location, placesOf, type WorkpaperContent } from "@groundwork/core";
import { z } from "zod";
import type { ExerciseWork } from "../exercises/plant.js";
import type { MarkPlace } from "./match.js";

const Words = z.object({ start: z.int().min(0), end: z.int().min(1) });
/** The parts where a junior can say that something is missing. The same for every draft. */
const MISSING_IN = {
  email: ["email.body", "email.footer", "email.attachments"],
  workpaper: ["wp.lines", "wp.legend"],
} as const;

export const Place = z.union([
  z.object({ location: z.enum(["email.subject", "email.body"]), span: Words }),
  /** Where in the sheet these cells are is worked out here. */
  z.object({ span: z.object({ cells: z.array(z.string().max(6)).min(1).max(12) }) }),
  z.object({
    location: z.enum([...MISSING_IN.email, ...MISSING_IN.workpaper]),
    span: z.null(),
  }),
]);
export type Place = z.infer<typeof Place>;

/** Undefined if the draft has no such place. */
export function readPlace(
  place: Place,
  work: ExerciseWork,
): (MarkPlace & { quote: string | null }) | undefined {
  if (place.span === null) {
    const parts: readonly Location[] = MISSING_IN[work.type];
    return parts.includes(place.location) ? { ...place, quote: null } : undefined;
  }
  if ("cells" in place.span) {
    if (work.type !== "workpaper") return undefined;
    const sheet = cellsOf(work.content);
    const cells = [...new Set(place.span.cells)].sort();
    const found = cells.map((cell) => sheet.get(cell));
    const [first] = found;
    if (!first || found.includes(undefined)) return undefined;
    const quote = found.map((cell) => cell?.value).join("\n");
    return { location: first.location, span: { cells }, quote };
  }
  if (work.type !== "email" || !("location" in place)) return undefined;
  const { start, end } = place.span;
  const text = place.location === "email.subject" ? work.content.subject : work.content.body;
  const quote = text.slice(start, end);
  if (end > text.length || quote.trim() === "") return undefined;
  return { location: place.location, span: { start, end }, quote };
}

/** Every cell that the page shows, empty ones too, but not the headings of the table. */
export const cellsOf = (sheet: WorkpaperContent) => placesOf(sheet).at;
