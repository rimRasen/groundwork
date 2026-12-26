/** Checks a place that a junior marks in a draft, and reads the words that are there. Pure. */
import type { Location, WorkpaperContent } from "@groundwork/core";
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

export type InSheet = { location: Location; value: string };
/** Every cell that the page shows, empty ones too, but not the headings of the table. */
export function cellsOf(sheet: WorkpaperContent): Map<string, InSheet> {
  const cells = new Map<string, InSheet>();
  const add = (row: number, location: Location, values: (string | number | null)[]) => {
    values.forEach((value, i) => {
      const cell = `${"ABCDEF".charAt(i)}${row}`;
      const at = location === "wp.lines" && i === 5 ? "wp.lines.tick" : location;
      cells.set(cell, { location: at, value: String(value ?? "") });
    });
  };
  const { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion } = sheet;
  add(1, "wp.header", ["Client", header.client]);
  add(2, "wp.header", ["Period end", header.period_end]);
  add(3, "wp.header", ["Workpaper ref", header.reference]);
  add(4, "wp.header", ["Title", header.title]);
  add(5, "wp.header.objective", ["Objective", header.objective]);
  const { preparer, reviewer } = signoff;
  add(6, "wp.signoff.preparer", ["Prepared by", preparer.initials, preparer.date, "", "", ""]);
  add(7, "wp.signoff.reviewer", ["Reviewed by", reviewer.initials, reviewer.date, "", "", ""]);
  for (const one of lines) {
    const amounts = [one.per_client, one.per_audit, one.difference];
    add(one.row, "wp.lines", [one.description, one.source, ...amounts, one.tick]);
  }
  const { per_client, per_audit, difference, tick } = totals;
  add(totals.row, "wp.totals", ["Total", "", per_client, per_audit, difference, tick]);
  const { reference, amount } = trial_balance;
  const agreed = ["Per trial balance", reference, "", amount, "", trial_balance.tick];
  add(trial_balance.row, "wp.totals", agreed);
  const left = ["Unreconciled difference", "", "", unreconciled.amount, "", ""];
  add(unreconciled.row, "wp.totals", left);
  for (const { row, symbol, meaning } of legend) add(row, "wp.legend", [symbol, meaning]);
  add(conclusion.row, "wp.conclusion", [conclusion.text]);
  return cells;
}
