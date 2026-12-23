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
} satisfies Partial<Record<CheckFunction, z.ZodType>>;

export function paramsSchema(name: CheckFunction): z.ZodType | undefined {
  return (CHECK_PARAMS as Partial<Record<CheckFunction, z.ZodType>>)[name];
}
