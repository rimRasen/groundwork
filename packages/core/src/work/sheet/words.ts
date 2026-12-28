/**
 * What a firm tells the reader about its workpapers (M17.2): its words for the parts, how its
 * difference is worked out and how it writes dates. Never where something stands.
 */
import { z } from "zod";
import { normalizeWhitespace } from "../../text.js";

/** The six columns Groundwork knows. */
export const SHEET_COLUMNS = [
  "description",
  "source",
  "per_client",
  "per_audit",
  "difference",
  "tick",
] as const;
export type SheetColumn = (typeof SHEET_COLUMNS)[number];

export const SHEET_FIELDS = [
  "client",
  "title",
  "reference",
  "period_end",
  "objective",
  "conclusion",
] as const;
export const SHEET_SIGNOFFS = ["preparer", "reviewer"] as const;
/** Parts that are a row of the table, so their values are read by column. */
const SHEET_ROWS = ["totals", "trial_balance", "unreconciled"] as const;
export const SHEET_PARTS = [...SHEET_FIELDS, ...SHEET_SIGNOFFS, ...SHEET_ROWS, "legend"] as const;
export type SheetPart = (typeof SHEET_PARTS)[number];

/** Labels are compared as whole texts, without case, extra spaces and a colon at the end. */
export const asLabel = (text: string) =>
  normalizeWhitespace(text).replace(/ ?:$/, "").toLowerCase();

const word = z
  .string()
  .max(200)
  .refine((text) => asLabel(text) !== "", { error: "a word can't be empty", abort: true });
const wordsFor = z
  .union([word, z.array(word).min(1)])
  .transform((value) => (typeof value === "string" ? [value] : value));
const ownName = z.string().regex(/^[a-z][a-z0-9_]*$/);
const others = z.record(ownName, wordsFor).default({});

export const DIFFERENCES = ["per_client - per_audit", "per_audit - per_client"] as const;
export const DATE_FORMS = ["day.month.year", "day/month/year", "month/day/year"] as const;

type Named = Record<string, string[] | undefined>;
/** Which part or column a word stands for. */
export const byWord = (...groups: Named[]) =>
  new Map(
    groups.flatMap((group) =>
      Object.entries(group).flatMap(([name, words = []]) =>
        words.map((one) => [asLabel(one), name] as const),
      ),
    ),
  );

export const SheetWordsSchema = z
  .strictObject({
    parts: z.partialRecord(z.enum(SHEET_PARTS), wordsFor),
    columns: z.partialRecord(z.enum(SHEET_COLUMNS), wordsFor),
    /** What else the firm has on its sheets, by names of its own. Read, but not understood. */
    others: z
      .strictObject({ parts: others, signoffs: others, columns: others })
      .default({ parts: {}, signoffs: {}, columns: {} }),
    /** Not on any sheet. Without them, the reader asks. */
    difference_is: z.enum(DIFFERENCES).optional(),
    dates: z.enum(DATE_FORMS).optional(),
  })
  .superRefine((words, context) => {
    const { parts, columns, others } = words;
    for (const groups of [
      [parts, others.parts, others.signoffs],
      [columns, others.columns],
    ] as Named[][]) {
      const names = groups.flatMap((group) => Object.keys(group));
      const all = groups.flatMap((group) => Object.values(group).flatMap((one = []) => one));
      if (new Set(names).size < names.length || byWord(...groups).size < all.length) {
        context.addIssue({ code: "custom", message: "a word or name stands for two parts" });
      }
    }
  });
export type SheetWords = z.infer<typeof SheetWordsSchema>;
