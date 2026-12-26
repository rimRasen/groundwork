/** Prepares a rule's good example for a junior (hint level 3). Pure. */
import type { Rule } from "@groundwork/core";
import type { MentorWork } from "./place.js";

/** "(to Tidewater Bakeries) We have …": a note for the people who write rules. A number in
 * brackets is part of the example. */
const EDITORS_NOTE = /^\((?=\p{L})[^()]*\)\s+(?=\S)/u;

export const shownExample = ({ examples }: Pick<Rule, "examples">): string =>
  examples.good.trim().replace(EDITORS_NOTE, "");

/** The areas of the accounts an example can be about, as the mentor names them. */
const AREAS: Record<string, RegExp> = {
  cash: /\b(?:cash|bank|current accounts?)\b/gi,
  receivables: /\b(?:receivables?|debtors?|sales ledger|customers?)\b/gi,
  payables: /\b(?:payables?|creditors?|purchase ledger|suppliers?)\b/gi,
  inventory: /\b(?:inventory|inventories|stock|count sheets?)\b/gi,
  "fixed assets": /\b(?:fixed assets?|equipment|depreciation)\b/gi,
  payroll: /\b(?:payroll|wages|salaries)\b/gi,
  revenue: /\b(?:revenue|turnover)\b/gi,
};

/** The area with the most words in the text. */
function areaOf(text: string): string | undefined {
  const counted = Object.entries(AREAS)
    .map(([area, words]) => ({ area, count: text.match(words)?.length ?? 0 }))
    .sort((a, b) => b.count - a.count);
  return counted[0]?.count ? counted[0].area : undefined;
}

/**
 * The example's area, if the workpaper is clearly about another one. Its title and objective
 * say what it is about: a sheet on receivables mentions the bank too. Emails aren't compared:
 * their examples show how to write, whatever the subject.
 */
export function otherArea(example: string, work: MentorWork): string | undefined {
  if (work.type !== "workpaper") return undefined;
  const { title, objective } = work.content.header;
  const [shown, own] = [areaOf(example), areaOf(`${title ?? ""} ${objective ?? ""}`)];
  return shown && own && shown !== own ? shown : undefined;
}
