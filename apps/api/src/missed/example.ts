/**
 * A fictional example of a problem the checker missed (M8.4), and whether the current checker
 * still misses it. An example is whole: the work and what the checker would know about it, so
 * nothing in it comes from the firm's register or from the report.
 */
import {
  type EmailWork,
  type Problem,
  type Rule,
  ruleApplies,
  runRule,
  type Work,
  type WorkpaperContent,
  type WorkpaperContext,
  type WorkpaperWork,
} from "@groundwork/core";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import { judge } from "../checker/judge.js";
import { AppError, reasonOf } from "../errors.js";
import { cellsFrom, placeOfCells } from "./place.js";

/** One rule and at most two questions, while an admin waits. */
const JUDGING_LIMIT_MS = 60_000;
/** Not a code of the register: the client is made up. */
const FICTIONAL_CLIENT = "EXAMPLE";

const Name = z.string().trim().min(1).max(120);
export const EmailExample = z.object({
  /** The made-up client it goes to; null for a colleague. */
  client: Name.nullable(),
  recipient: Name,
  /** Who signs it. */
  sender: Name,
  subject: z.string().max(300),
  body: z.string().trim().min(1).max(20_000),
  attachments: z.array(z.string().trim().min(1).max(200)).max(20),
  auditReportSigned: z.boolean(),
  /** The words that break the rule. Null when something is missing. */
  quote: z.string().trim().min(1).max(20_000).nullable(),
});
export type EmailExample = z.infer<typeof EmailExample>;

/** What comes with the file. Lists are written with commas. */
export const WorkpaperExample = z.object({
  /** The cells that break the rule, "B10, C10". Empty when something is missing. */
  cells: z.string().max(500),
  /** The workpapers there are in this made-up engagement, and the staff's initials. */
  references: z.string().max(1_000),
  initials: z.string().max(500),
});
export type WorkpaperExample = z.infer<typeof WorkpaperExample>;

export type Example = { work: Work; expected: Problem };

export function emailExample(input: EmailExample, rule: Rule): Example {
  const { client, recipient: name, sender, subject, body, attachments, quote } = input;
  const work: EmailWork = {
    type: "email",
    content: {
      to:
        client === null
          ? { type: "internal", name }
          : { type: "client", client: FICTIONAL_CLIENT, name },
      ...{ subject, body, attachments },
    },
    context: { sender, recipientClient: client, auditReportSigned: input.auditReportSigned },
  };
  if (quote === null) return { work, expected: { location: rule.location } };
  // The part the rule is about wins, if the words are in both.
  const inSubject = subject.includes(quote);
  const isSubject = inSubject && (rule.location === "email.subject" || !body.includes(quote));
  const start = (isSubject ? subject : body).indexOf(quote);
  if (start < 0) throw invalid("example.quote");
  const location = isSubject
    ? "email.subject"
    : rule.location === "email.subject"
      ? "email.body"
      : rule.location;
  return { work, expected: { location, span: { start, end: start + quote.length }, quote } };
}

export function workpaperExample(
  content: WorkpaperContent,
  { cells, references, initials }: WorkpaperExample,
  rule: Rule,
  firm?: WorkpaperContext["firm"],
): Example {
  const list = (text: string) =>
    text
      .split(/[,;\n]/)
      .map((one) => one.trim())
      .filter(Boolean);
  const work: WorkpaperWork = {
    type: "workpaper",
    content,
    context: {
      engagementIndex: list(references),
      staffInitials: list(initials),
      ...(firm ? { firm } : {}),
    },
  };
  const named = cellsFrom(cells);
  if (named.length === 0) return { work, expected: { location: rule.location } };
  const place = placeOfCells(content, named);
  if (!place) throw invalid("cells");
  return { work, expected: place };
}

const invalid = (field: string) =>
  new AppError("invalid_input", 422, undefined, { fields: [field] });

/** What the current checker makes of an example. */
export type Tried = { finds: boolean; ruleApplied: boolean };

/**
 * Runs this one rule as a check would. The exact code has to find the expected place. The
 * model gives one place per check and may quote more or less of it, so for an AI-judged rule
 * calling it broken is enough.
 */
export async function tryChecker(
  ai: AiClient,
  rule: Rule,
  { work, expected }: Example,
): Promise<Tried> {
  if (rule.check.type === "deterministic") {
    const outcome = runRule(rule, work);
    if (outcome.kind === "unsupported") throw new AppError("example_not_checkable", 409);
    if (outcome.kind === "not_applicable") return { finds: false, ruleApplied: false };
    const finds = outcome.problems.some((problem) => isSamePlace(problem, expected));
    return { finds, ruleApplied: true };
  }
  const applies = ruleApplies(rule, work);
  if (applies === undefined) throw new AppError("example_not_checkable", 409);
  if (!applies) return { finds: false, ruleApplied: false };
  const judgment = await judge(ai, rule, work, AbortSignal.timeout(JUDGING_LIMIT_MS)).catch(
    (error: unknown) => {
      console.error(`an example of ${rule.id} was not judged: ${reasonOf(error)}`);
      return undefined;
    },
  );
  // Without a verdict nobody knows whether the checker fails it.
  if (!judgment || judgment.kind === "rejected") throw new AppError("checker_unavailable", 503);
  return { finds: judgment.kind === "broken", ruleApplied: judgment.kind !== "not_applicable" };
}

/** Where one of the two has no exact place, something is missing, and any finding says so. */
function isSamePlace(found: Problem, expected: Problem): boolean {
  if (!found.span || !expected.span) return true;
  if ("cells" in found.span) {
    const { cells } = found.span;
    return "cells" in expected.span && expected.span.cells.some((cell) => cells.includes(cell));
  }
  if ("cells" in expected.span) return false;
  const isSubject = (problem: Problem) => problem.location === "email.subject";
  return (
    isSubject(found) === isSubject(expected) &&
    found.span.start < expected.span.end &&
    expected.span.start < found.span.end
  );
}
