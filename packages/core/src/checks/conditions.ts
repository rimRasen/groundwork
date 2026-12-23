/** When a rule applies: the named conditions of `applies_when.when`. */
import type { Condition } from "../playbook/index.js";
import type { Work } from "./types.js";

/** €8.2 million, EUR 1,200, 300 euros. A bare number is not an amount: it may be a date. */
const AMOUNT = /[€£$]\s?\d|\b(?:EUR|GBP|USD)\s?\d|\b\d[\d.,]*\s?(?:EUR|GBP|USD|euros?|pounds)\b/i;
const ATTACHMENT = /\b(?:attached|enclosed|attachments?)\b/i;

const conditions: Partial<Record<Condition, (work: Work) => boolean>> = {
  recipient_is_client: ({ content }) => content.to.type === "client",
  body_contains_amount: ({ content }) => AMOUNT.test(content.body),
  body_mentions_attachment: ({ content }) => ATTACHMENT.test(content.body),
};

/** Undefined when the condition has no code yet. */
export function holds(condition: Condition, work: Work): boolean | undefined {
  return conditions[condition]?.(work);
}
