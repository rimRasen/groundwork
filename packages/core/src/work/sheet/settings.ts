/**
 * What a firm stores about its sheets (M17.5, docs/design/sheets.md): its words, the parts that
 * always have to be there, and its tick marks. A firm that stored nothing uses our template.
 */
import { z } from "zod";
import {
  SHEET_COLUMNS,
  SHEET_PARTS,
  type SheetColumn,
  type SheetPart,
  type SheetWords,
  SheetWordsSchema,
} from "./words.js";

/** The parts and columns that rules can be about. */
export const SHEET_NAMES = [...SHEET_PARTS, ...SHEET_COLUMNS] as const;
export type SheetName = SheetPart | SheetColumn;

/** One mark, as it stands in a cell of the table: a sign or an abbreviation, never two words. */
const mark = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[^\s,;/]+$/);

const Marks = z
  .strictObject({
    /** The marks that need no legend. */
    known: z.array(z.strictObject({ symbol: mark, meaning: z.string().trim().max(500) })).max(100),
    /** Which of them mark an exception. */
    exceptions: z.array(mark).max(20),
  })
  .refine(
    ({ known, exceptions }) =>
      exceptions.every((one) => known.some(({ symbol }) => symbol === one)) &&
      new Set(known.map(({ symbol }) => symbol)).size === known.length,
    { error: "a mark is there twice, or an exception isn't a known mark" },
  );

/** What questions are about besides parts and columns. */
const RESERVED = ["sheet", "table", "lines", "dates", "difference_is"];

const hasWord = ({ parts, columns }: SheetWords, name: SheetName) =>
  Boolean({ ...parts, ...columns }[name]);

export const SheetSettingsSchema = z
  .strictObject({
    words: SheetWordsSchema,
    required: z.array(z.enum(SHEET_NAMES)).max(SHEET_NAMES.length),
    /** Null: a mark is explained by the legend on the sheet, and X marks an exception. */
    marks: Marks.nullable(),
  })
  .superRefine(({ words, required }, context) => {
    // Without these no sheet of the firm can be read.
    const amount = hasWord(words, "per_client") ? "per_client" : "per_audit";
    const needed: SheetName[] = ["totals", "description", amount];
    for (const name of needed.filter((one) => !hasWord(words, one))) {
      context.addIssue({ code: "custom", path: ["words"], message: `no word for ${name}` });
    }
    // A person's answer names a part or a column, so the firm's own names can't be both.
    const { parts, signoffs, columns } = words.others;
    const own = [parts, signoffs, columns].flatMap((group) => Object.keys(group));
    const taken = new Set<string>([...SHEET_NAMES, ...RESERVED]);
    if (new Set(own).size < own.length || own.some((name) => taken.has(name))) {
      context.addIssue({
        code: "custom",
        path: ["words"],
        message: "a name stands for two things",
      });
    }
    // Every sheet would have a finding about it.
    for (const name of required.filter((one) => !hasWord(words, one))) {
      context.addIssue({ code: "custom", path: ["required"], message: `no word for ${name}` });
    }
  });
export type SheetSettings = z.infer<typeof SheetSettingsSchema>;

/** Our template. A sheet in it has every part, blank or not. */
export const OUR_SETTINGS: SheetSettings = SheetSettingsSchema.parse({
  words: {
    parts: {
      ...{ client: "Client", period_end: "Period end", reference: "Workpaper ref" },
      ...{ title: "Title", objective: "Objective" },
      ...{ preparer: "Prepared by", reviewer: "Reviewed by" },
      ...{ totals: "Total", trial_balance: "Per trial balance" },
      ...{ unreconciled: "Unreconciled difference", legend: "Tick mark legend" },
      conclusion: "Conclusion",
    },
    columns: {
      ...{ description: "Description", source: "Source ref", per_client: "Per client" },
      ...{ per_audit: "Per audit", difference: "Difference", tick: "Tick" },
    },
    difference_is: "per_client - per_audit",
    dates: "day.month.year",
  },
  required: [...SHEET_NAMES],
  marks: null,
});
