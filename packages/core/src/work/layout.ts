/**
 * Where the parts of a workpaper stand, for a sheet that isn't in our template (M17.5,
 * docs/design/sheets.md). It is stored with the content. A content without it is in our template,
 * whose cells are known, so what was stored before this needs no change.
 */
import { z } from "zod";
import { SheetChoiceSchema } from "./sheet/choices.js";
import { DATE_FORMS, DIFFERENCES, SHEET_PARTS } from "./sheet/words.js";

const cell = z.string().regex(/^[A-Z]{1,3}[1-9]\d{0,6}$/);
const word = z.string().max(5_000);
const value = z.union([word, z.number(), z.null()]);
const found = z.strictObject({ cell, value });
/** The cell of the label, and what it says. */
const labelled = { label: cell, word };
const name = z.string().max(100);

export const SheetLayoutSchema = z.strictObject({
  sheet: z.string().max(200),
  header_row: z.number().int().positive(),
  /** By our names and the firm's own ones. */
  columns: z.record(name, z.strictObject({ letter: z.string().regex(/^[A-Z]{1,3}$/), word })),
  /**
   * The parts that are on the sheet. `cells` are those of the value: of a sign-off the initials
   * and the date; of the trial balance the reference, the amount and the mark; of the legend each
   * mark and its meaning; of the totals none, because the columns say it. Null: the row has none.
   */
  parts: z.partialRecord(
    z.enum(SHEET_PARTS),
    z.strictObject({ ...labelled, cells: z.array(cell.nullable()).max(2_000) }),
  ),
  /** What only this firm has on its sheets. */
  own: z.strictObject({
    fields: z.record(name, z.strictObject({ ...labelled, cells: z.array(cell).min(1), value })),
    signoffs: z.record(name, z.strictObject({ ...labelled, initials: found, date: found })),
    lines: z.array(z.strictObject({ row: z.number().int().positive(), column: name, value })),
  }),
  /** Which day a date means, by the name of its part. Not there when nobody can tell. */
  days: z.record(name, z.iso.date()),
  difference_is: z.enum(DIFFERENCES).optional(),
  dates: z.enum(DATE_FORMS).optional(),
  /** Filled cells that are in no part, and how many more there are. */
  unused: z.strictObject({ cells: z.array(found), more: z.number().int().nonnegative() }),
  /** What a person answered, with what the cells said then. */
  answers: z.array(z.strictObject({ choice: SheetChoiceSchema, said: z.array(found) })),
});
export type SheetLayout = z.infer<typeof SheetLayoutSchema>;
export type StoredAnswer = SheetLayout["answers"][number];
