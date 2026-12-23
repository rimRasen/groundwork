/** The params each deterministic check function takes. Read when a playbook is loaded, so
 * a rule that couldn't run is refused there and not in the middle of a junior's check. */
import { z } from "zod";
import type { CheckFunction } from "./vocabulary.js";

const text = z.string().trim().min(1);
const pattern = z.string().refine((source) => {
  try {
    return Boolean(new RegExp(source, "u"));
  } catch {
    return false;
  }
}, "must be a valid regular expression");

/** Line breaks never matter when comparing texts, so only `true` is possible. */
const exactText = z.strictObject({ text, normalize_whitespace: z.literal(true).default(true) });

/** Amounts that differ by no more than this count as equal. */
const tolerance = z.number().nonnegative().default(0);

export const CHECK_PARAMS = {
  subject_matches: z.strictObject({ pattern }),
  has_attachments: z.strictObject({}),
  signature_block_complete: z.strictObject({
    firm_name: text,
    require: z.array(z.enum(["full_name", "role", "firm_name", "phone"])).min(1),
  }),
  body_contains_text: exactText,
  ends_with_text: exactText,
  mentions_other_client: z.strictObject({
    client_names: z.array(text),
    exclude: z.literal("recipient_client").default("recipient_client"),
  }),
  contains_internal_material: z.strictObject({
    phrases: z.array(text),
    ref_pattern: pattern.optional(),
  }),
  contains_informal_language: z.strictObject({
    terms: z.array(text),
    emoji: z.boolean().default(false),
    repeated_punctuation: z.boolean().default(false),
  }),
  // The workpaper template fixes the columns, so naming another one is a mistake.
  header_complete: z.strictObject({
    fields: z.array(z.enum(["client", "period_end", "reference", "title", "objective"])).min(1),
  }),
  lines_have_source: z.strictObject({ column: z.literal("B").default("B") }),
  cross_references_exist: z.strictObject({
    ref_pattern: pattern,
    index: z.literal("engagement_index").default("engagement_index"),
  }),
  preparer_signed: z.strictObject({
    initials_from: z.literal("firm_staff").default("firm_staff"),
  }),
  reviewer_signoff_valid: z.strictObject({ preparer_may_not_fill: z.boolean().default(true) }),
  tick_marks_in_legend: z.strictObject({ column: z.literal("F").default("F") }),
  totals_foot: z.strictObject({ columns: z.array(z.enum(["C", "D", "E"])).min(1), tolerance }),
  lines_cross_foot: z.strictObject({
    client: z.literal("C").default("C"),
    audit: z.literal("D").default("D"),
    difference: z.literal("E").default("E"),
    tolerance,
  }),
  agrees_to_trial_balance: z.strictObject({
    total_column: z.enum(["C", "D"]).default("D"),
    tolerance,
  }),
  conclusion_present: z.strictObject({ min_words: z.number().int().positive().default(1) }),
} satisfies Record<CheckFunction, z.ZodType>;
