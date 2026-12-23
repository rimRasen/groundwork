/** When a rule applies: the named conditions of `applies_when.when`. */
import type { Condition } from "../playbook/index.js";
import { PROMISES_ATTACHMENT } from "./email.js";
import type { Work } from "./types.js";

/** €8.2 million, EUR 1,200, 300 euros. A bare number is not an amount: it may be a date. */
const AMOUNT = /[€£$]\s?\d|\b(?:EUR|GBP|USD)\s?\d|\b\d[\d.,]*\s?(?:EUR|GBP|USD|euros?|pounds)\b/i;

const conditions: Partial<Record<Condition, (work: Work) => boolean>> = {
  recipient_is_client: ({ content }) => content.to.type === "client",
  body_contains_amount: ({ content }) => AMOUNT.test(content.body),
  audit_report_unsigned: ({ context }) => !context.auditReportSigned,
  body_mentions_attachment: ({ content }) => content.body.search(PROMISES_ATTACHMENT) >= 0,
};

/** Undefined when the condition has no code yet. */
export function holds(condition: Condition, work: Work): boolean | undefined {
  return conditions[condition]?.(work);
}
