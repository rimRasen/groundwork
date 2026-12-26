/** When a rule applies: the named conditions of `applies_when.when`. */
import type { Condition, Rule } from "../playbook/index.js";
import { CHECK_PARAMS } from "../playbook/params.js";
import { PROMISES_ATTACHMENT } from "./email.js";
import type { EmailWork, Work, WorkpaperWork } from "./types.js";
import { marksException, tickCells } from "./workpaper.js";

/** €8.2 million, EUR 1,200, 300 euros. A bare number is not an amount: it may be a date. */
const AMOUNT = /[€£$]\s?\d|\b(?:EUR|GBP|USD)\s?\d|\b\d[\d.,]*\s?(?:EUR|GBP|USD|euros?|pounds)\b/i;
/** What a reference looks like: the rule about them says it for its firm. */
function referenceIn(rule?: Rule): RegExp {
  const check = rule?.check;
  if (check?.type !== "deterministic" || check.function !== "cross_references_exist") {
    return WORKPAPER_REFERENCE;
  }
  return new RegExp(CHECK_PARAMS.cross_references_exist.parse(check.params).ref_pattern, "u");
}
/** C-2, but not the end of "INV-22" or "2026-A-2". */
const WORKPAPER_REFERENCE = /(?<![\w-])[A-Z]-\d{1,2}(?![\w-])/;

type Conditions<W extends Work> = Partial<
  Record<Condition, (work: W, rule?: Rule) => boolean | undefined>
>;

const emailConditions: Conditions<EmailWork> = {
  recipient_is_client: ({ content }) => content.to.type === "client",
  body_contains_amount: ({ content }) => AMOUNT.test(content.body),
  audit_report_unsigned: ({ context }) => !context.auditReportSigned,
  body_mentions_attachment: ({ content }) => content.body.search(PROMISES_ATTACHMENT) >= 0,
};

const workpaperConditions: Conditions<WorkpaperWork> = {
  // Without an index nobody can tell which references exist.
  has_workpaper_references: ({ content, context }, rule) =>
    context.engagementIndex.length === 0
      ? undefined
      : content.lines.some((line) => referenceIn(rule).test(line.source)),
  has_tick_marks: ({ content }) => tickCells(content).length > 0,
  has_legend_entries: ({ content }) => content.legend.length > 0,
  has_conclusion: ({ content }) => content.conclusion.text !== "",
  has_exceptions: ({ content: { lines, totals, unreconciled }, context }) =>
    Boolean(unreconciled.amount) ||
    [...lines, totals].some(
      (row) => Boolean(row.difference) || marksException(row.tick, context.firm),
    ),
};

/** Undefined when it can't be told whether the condition holds. */
export function holds(condition: Condition, work: Work, rule?: Rule): boolean | undefined {
  if (work.type === "email") {
    return condition in workpaperConditions ? false : emailConditions[condition]?.(work, rule);
  }
  return condition in emailConditions ? false : workpaperConditions[condition]?.(work, rule);
}
