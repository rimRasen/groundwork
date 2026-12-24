/**
 * The labelled set's file format (M1.3): fictional work items with their known problems.
 * The checker evaluation (M4.7) and mentor evaluation (M5.7) read these. See
 * data/labelled/README.md.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";

export const labelledDir = fileURLToPath(new URL("../../../../data/labelled", import.meta.url));

const RuleId = z.string().regex(/^[A-Z]+(-[A-Z]+)*-\d{2}$/);

const Violation = z.strictObject({
  rule: RuleId,
  location: z.string(),
  /** Emails: an exact quote from the subject or body showing the problem. */
  quote: z.string().min(1).optional(),
  /** Workpapers: what is wrong and where, for people reading the label. */
  detail: z.string().min(5).optional(),
});

const Labels = z.strictObject({
  /** Every rule that applied to this item (the opportunities), followed or not. */
  opportunities: z.array(RuleId),
  /** The rules broken, each a subset of `opportunities`. */
  violations: z.array(Violation),
});

export const LabelledEmail = z.strictObject({
  id: z.string().regex(/^E\d{2,3}$/),
  note: z.string().min(5),
  engagement: z.string(),
  from: z.string().length(2),
  to: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("client"), client: z.string(), name: z.string() }),
    z.strictObject({ type: z.literal("internal"), name: z.string() }),
  ]),
  subject: z.string(),
  body: z.string().min(1),
  attachments: z.array(z.string()),
  labels: Labels,
});

const Line = z.strictObject({
  description: z.string(),
  source: z.string(),
  per_client: z.number(),
  per_audit: z.number(),
  difference: z.number(),
  tick: z.string(),
});

export const WorkpaperSheet = z.strictObject({
  header: z.strictObject({
    client: z.string(),
    period_end: z.string(),
    reference: z.string(),
    title: z.string(),
    objective: z.string(),
  }),
  signoff: z.strictObject({
    preparer: z.strictObject({ initials: z.string(), date: z.string() }),
    reviewer: z.strictObject({ initials: z.string(), date: z.string() }),
  }),
  lines: z.array(Line).min(1),
  totals: z.strictObject({
    per_client: z.number(),
    per_audit: z.number(),
    difference: z.number(),
    tick: z.string(),
  }),
  trial_balance: z.strictObject({ reference: z.string(), amount: z.number(), tick: z.string() }),
  unreconciled: z.number(),
  legend: z.array(z.strictObject({ symbol: z.string(), meaning: z.string() })),
  conclusion: z.string(),
});

export const LabelledWorkpaper = z.strictObject({
  id: z.string().regex(/^W\d{2,3}$/),
  note: z.string().min(5),
  engagement: z.string(),
  file: z.string().regex(/\.xlsx$/),
  sheet: WorkpaperSheet,
  labels: Labels,
});

export type LabelledEmail = z.infer<typeof LabelledEmail>;
export type LabelledWorkpaper = z.infer<typeof LabelledWorkpaper>;
export type WorkpaperSheet = z.infer<typeof WorkpaperSheet>;

function readAll<T>(folder: string, schema: z.ZodType<T>): T[] {
  const dir = join(labelledDir, folder);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".yaml"))
    .sort()
    .map((name) => {
      const parsed = schema.safeParse(parse(readFileSync(join(dir, name), "utf8")));
      if (!parsed.success) throw new Error(`${folder}/${name}: ${parsed.error.message}`);
      return parsed.data;
    });
}

export const loadLabelledEmails = () => readAll("emails", LabelledEmail);
export const loadLabelledWorkpapers = () => readAll("workpapers", LabelledWorkpaper);

const Split = z.strictObject({
  held_out: z.strictObject({ emails: z.array(z.string()), workpapers: z.array(z.string()) }),
});
/** The ids of the held-out part. Everything else may be used for tuning (M1.5). */
export function loadHeldOut(): Set<string> {
  const { held_out } = Split.parse(parse(readFileSync(join(labelledDir, "split.yaml"), "utf8")));
  return new Set([...held_out.emails, ...held_out.workpapers]);
}
