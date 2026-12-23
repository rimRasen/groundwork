/**
 * The playbook file format, `groundwork-playbook/1` (D-011, docs/design/playbook.md).
 * `PlaybookFileSchema` checks the shape; `parsePlaybook` (parse.ts) also checks
 * cross-references and resolves `$constant` values.
 */
import { z } from "zod";
import {
  CHECK_FUNCTIONS,
  type CheckFunction,
  CONDITIONS,
  type Condition,
  LOCATIONS,
  type Location,
  SCOPES,
  SEVERITIES,
  WORK_TYPES,
} from "./vocabulary.js";

const id = (pattern: RegExp, what: string) => z.string().regex(pattern, `must look like ${what}`);

export const RULE_ID = /^[A-Z]+(-[A-Z]+)*-\d{2}$/;
export const SKILL_ID = /^[a-z]+(\.[a-z_]+)+$/;

const keys = <T extends Record<string, unknown>>(record: T) =>
  Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];

/** A param value may be any JSON value; a string "$name" refers to a constant. */
const ParamValue: z.ZodType<unknown> = z.unknown();

const DeterministicCheck = z.strictObject({
  type: z.literal("deterministic"),
  function: z.enum(keys(CHECK_FUNCTIONS)),
  params: z.record(z.string(), ParamValue).default({}),
});

const AiJudgedCheck = z.strictObject({
  type: z.literal("ai_judged"),
  /** What the model judges. Plain language; may be quoted to the model verbatim. */
  criterion: z.string().min(20),
  /** Extra values given to the prompt, e.g. a list of vague words. */
  hints: z.record(z.string(), ParamValue).default({}),
});

/** One sentence, shown word for word at hint level 1 (docs/design/mentor-policy.md). */
const Question = z
  .string()
  .max(160)
  .regex(
    /^(?!.*[.!?]\s)\S[^\n?]*\w[^\n?]*\?$/,
    "must be one sentence that ends with a question mark",
  );

export const RuleSchema = z.strictObject({
  id: id(RULE_ID, "COMM-DIS-01"),
  title: z.string().min(3).max(80),
  statement: z.string().min(10),
  skill: id(SKILL_ID, "comm.disclaimers"),
  severity: z.enum(SEVERITIES),
  source: z.strictObject({ document: z.string(), section: z.string() }),
  applies_to: z.enum(WORK_TYPES),
  applies_when: z.strictObject({
    scope: z.enum(SCOPES).default("item"),
    when: z.array(z.enum(keys(CONDITIONS))).default([]),
    /** For AI-judged rules only: the model also decides whether the rule applies. */
    judged: z.string().min(10).optional(),
  }),
  check: z.discriminatedUnion("type", [DeterministicCheck, AiJudgedCheck]),
  location: z.enum(keys(LOCATIONS)),
  examples: z.strictObject({ good: z.string().min(1), bad: z.string().min(1) }),
  /** Written and reviewed by a person (D-023). Without them the mentor skips level 1. */
  questions: z.array(Question).min(1).max(2).optional(),
  enabled: z.boolean().default(true),
});

export const SkillSchema = z.strictObject({
  id: id(SKILL_ID, "comm.disclaimers"),
  area: z.string().min(3),
  name: z.string().min(3),
  description: z.string().min(10),
});

export const PlaybookFileSchema = z.strictObject({
  format: z.literal("groundwork-playbook/1"),
  organization: z.string().min(1),
  documents: z.record(z.string(), z.string()),
  constants: z.record(z.string(), z.unknown()).default({}),
  skills: z.array(SkillSchema).min(1),
  rules: z.array(RuleSchema).min(1),
});

export type PlaybookFile = z.infer<typeof PlaybookFileSchema>;
export type Rule = z.infer<typeof RuleSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type RuleCheck = Rule["check"];
export type { CheckFunction, Condition, Location };
