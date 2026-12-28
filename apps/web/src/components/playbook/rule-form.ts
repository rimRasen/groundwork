/**
 * Which parts of a rule an admin can edit, and how a form becomes a rule again. A field is
 * named by its path in the rule, the same path the API uses to refuse it. What nobody typed
 * over keeps its exact value, so saving without a change makes no new version.
 */
import type en from "@/locales/en.json";
import type { Rule, RuleText } from "./rules";

type ExactCheck = Extract<Rule["check"], { type: "deterministic" }>;
export type ParamName = keyof (typeof en)["playbook"]["params"];
export type Choice = keyof (typeof en)["playbook"]["choices"];

type Setting = {
  kind: "line" | "text" | "pattern" | "lines" | "number" | "flag" | "choice" | "choices";
  choices?: Choice[];
  optional?: true;
  /** What the check uses when the rule doesn't say. */
  otherwise?: number | boolean | string;
};
export type Field = Setting & { path: string };

const tolerance: Setting = { kind: "number", otherwise: 0 };

/**
 * The settings of each exact check. The API has the last word (`CHECK_PARAMS` in
 * packages/core); a test compares the two. Settings with one possible value are not here.
 */
export const PARAMS: Record<ExactCheck["function"], Partial<Record<ParamName, Setting>>> = {
  subject_matches: { pattern: { kind: "pattern" } },
  has_attachments: {},
  signature_block_complete: {
    firm_name: { kind: "line" },
    require: { kind: "choices", choices: ["full_name", "role", "firm_name", "phone"] },
  },
  body_contains_text: { text: { kind: "text" } },
  ends_with_text: { text: { kind: "text" } },
  mentions_other_client: { client_names: { kind: "lines" } },
  contains_internal_material: {
    phrases: { kind: "lines" },
    ref_pattern: { kind: "pattern", optional: true },
  },
  contains_informal_language: {
    terms: { kind: "lines" },
    emoji: { kind: "flag", otherwise: false },
    repeated_punctuation: { kind: "flag", otherwise: false },
  },
  header_complete: {
    fields: {
      kind: "choices",
      choices: ["client", "period_end", "reference", "title", "objective"],
    },
  },
  lines_have_source: {},
  cross_references_exist: { ref_pattern: { kind: "pattern" } },
  preparer_signed: {},
  reviewer_signoff_valid: { preparer_may_not_fill: { kind: "flag", otherwise: true } },
  tick_marks_in_legend: {},
  totals_foot: {
    amounts: { kind: "choices", choices: ["per_client", "per_audit", "difference"] },
    tolerance,
  },
  lines_cross_foot: { tolerance },
  agrees_to_trial_balance: {
    total: { kind: "choice", choices: ["per_client", "per_audit"], otherwise: "per_audit" },
    tolerance,
  },
  conclusion_present: { min_words: { kind: "number", otherwise: 1 } },
};

/** The settings of a rule's check, in the order the form shows them. */
export function checkFields({ check }: Rule): (Field & { name: string })[] {
  if (check.type === "deterministic") {
    return Object.entries(PARAMS[check.function]).map(([name, setting]) => ({
      ...setting,
      name,
      path: `check.params.${name}`,
    }));
  }
  // A hint is a text or a list of texts. Anything else is kept, but can't be edited here.
  return Object.entries(check.hints).flatMap(([name, value]) => {
    const isList = Array.isArray(value) && value.every((one) => typeof one === "string");
    if (!isList && typeof value !== "string") return [];
    return { kind: isList ? "lines" : "text", name, path: `check.hints.${name}` } as const;
  });
}

const QUESTIONS = ["questions.0", "questions.1"];

export function fieldsOf(rule: Rule): Field[] {
  const text = (path: string): Field => ({ path, kind: "text" });
  return [
    text("title"),
    text("statement"),
    text("skill"),
    text("severity"),
    text("source.document"),
    text("source.section"),
    ...(rule.check.type === "ai_judged"
      ? [{ ...text("applies_when.judged"), optional: true as const }, text("check.criterion")]
      : []),
    ...checkFields(rule),
    text("examples.good"),
    text("examples.bad"),
    ...QUESTIONS.map((path) => ({ ...text(path), optional: true as const })),
  ];
}

type Branch = Record<string, unknown>;

/** `check.params.text` is two steps down and then `text`. A name may have dots itself. */
function steps(path: string): string[] {
  const [first = "", second = "", ...rest] = path.split(".");
  if (first === "check" && rest.length > 0) return [first, second, rest.join(".")];
  return path.split(".");
}

const valueAt = (rule: unknown, path: string) =>
  steps(path).reduce<unknown>((at, step) => (at as Branch | undefined)?.[step], rule);

/** A field's value as the form has it: a flag is "on" or nothing. */
export function shownAs(rule: Rule, field: Field): string | string[] {
  const value = valueAt(rule, field.path) ?? field.otherwise;
  if (field.kind === "flag") return value ? "on" : "";
  if (field.kind === "choices") return Array.isArray(value) ? value.map(String) : [];
  if (field.kind === "lines") return Array.isArray(value) ? value.join("\n") : "";
  return value === undefined || value === null ? "" : String(value);
}

/** Browsers may send line breaks as CRLF, which nobody typed. */
const sentText = (form: FormData, path: string) =>
  String(form.get(path) ?? "").replaceAll("\r\n", "\n");

/** `null` stands for a needed value that is missing; the API refuses it at its field. */
function typedValue(form: FormData, { path, kind, optional }: Field): unknown {
  if (kind === "flag") return form.has(path);
  if (kind === "choices") return form.getAll(path).map(String);
  const typed = sentText(form, path);
  const text = typed.trim();
  if (kind === "lines") {
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }
  if (!text) return optional ? undefined : kind === "pattern" || kind === "number" ? null : "";
  if (kind === "number") return Number(text);
  // In a pattern a space can mean something.
  return kind === "pattern" ? typed : text;
}

const isUntouched = (form: FormData, field: Field, before: string | string[]) =>
  Array.isArray(before)
    ? before.join("\n") === form.getAll(field.path).join("\n")
    : before === sentText(form, field.path);

/** The rule as the form has it now. */
export function readForm(form: FormData, rule: Rule): Rule {
  const next = structuredClone(rule) as Rule & Branch;
  for (const field of fieldsOf(rule)) {
    if (QUESTIONS.includes(field.path)) continue;
    if (isUntouched(form, field, shownAs(rule, field))) continue;
    const path = steps(field.path);
    const last = path.pop() ?? "";
    const branch = path.reduce<Branch>((at, step) => at[step] as Branch, next);
    const value = typedValue(form, field);
    if (value === undefined) delete branch[last];
    else branch[last] = value;
  }
  const questions = filledQuestions(form).map((path) => {
    const typed = sentText(form, path);
    return typed === valueAt(rule, path) ? typed : typed.trim();
  });
  if (questions.length > 0) next.questions = questions;
  else delete next.questions;
  return next;
}

const filledQuestions = (form: FormData) => QUESTIONS.filter((path) => sentText(form, path).trim());

/** Turns the paths of a refusal into the fields that show them. Others stay as they are. */
export function whereRefused(refused: readonly string[], form: FormData, rule: Rule): string[] {
  const fields = fieldsOf(rule);
  const found = refused.flatMap((path) => {
    // The API counts only the questions it got.
    const question = /^questions\.(\d+)/.exec(path);
    if (question) return filledQuestions(form)[Number(question[1])] ?? "questions.0";
    // A value like "$name" would be a constant, and there the API names the check as a whole.
    if (path === "check") {
      const dollars = checkFields(rule).filter(
        ({ kind, path }) =>
          (kind === "text" || kind === "line" || kind === "pattern") &&
          sentText(form, path).trimStart().startsWith("$"),
      );
      if (dollars.length > 0) return dollars.map((field) => field.path);
    }
    return (
      fields.find((field) => path === field.path || path.startsWith(`${field.path}.`))?.path ?? path
    );
  });
  return [...new Set(found)];
}

export type Part = keyof (typeof en)["playbook"]["parts"];
const PARTS = [
  "title",
  "statement",
  "skill",
  "severity",
  "source",
  "applies_to",
  "applies_when",
  "check",
  "location",
  "examples",
  "questions",
] as const satisfies readonly Part[];

/** The part of a rule that a path of the API is about. */
export const partOf = (path: string) => PARTS.find((part) => part === path.split(".")[0]);

/** The database keeps the keys of an object in one order, so equal parts have equal text. */
export const changedParts = (before: RuleText, after: RuleText): Part[] => {
  const textOf = (rule: Partial<Rule>, part: Part) => JSON.stringify(rule[part]);
  return PARTS.filter((part) => textOf(before, part) !== textOf(after, part));
};
