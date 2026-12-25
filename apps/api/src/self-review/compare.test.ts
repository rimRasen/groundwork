/** What counts as spotted before the first check (M5.8). The places themselves are tested with
 * the AI drafts (../draft-reviews/match.test.ts). */
import type { Location } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import type { MarkPlace } from "../draft-reviews/match.js";
import type { MentorWork } from "../mentor/place.js";
import { type Found, rulesAtMarks } from "./compare.js";

const BODY = "Dear Ben,\n\nThx for the ledger. Per C-2 it is fine.\n\nThx again. Per D-4 too.";
const email = (subject = "Ledger"): MentorWork => ({
  type: "email",
  content: { to: { type: "internal", name: "Ben" }, subject, body: BODY, attachments: [] },
});
const at = (text: string) => {
  const start = BODY.indexOf(text);
  if (start < 0) throw new Error(`no "${text}"`);
  return { start, end: start + text.length };
};
const found = (ruleId: string, words: string | null, location: Location = "email.body"): Found => ({
  ...{ ruleId, location, span: words === null ? null : at(words) },
});
const marked = (text: string): MarkPlace => ({ location: "email.body", span: at(text) });
const missing = (location: Location): MarkPlace => ({ location, span: null });

describe("what a mark has spotted", () => {
  const all = [
    found("short", "Thx for"),
    found("short", "Thx again"),
    found("reference", "C-2"),
    found("disclaimer", null),
  ];
  it("is one problem per rule, at any of its places", () => {
    const marks = [
      marked("Thx for the ledger."),
      marked("Thx again."),
      marked("Per C-2 it is fine."),
    ];
    expect(rulesAtMarks(marks, all, email())).toEqual([["short"], ["short"], ["reference"]]);
  });

  it("can be nothing, or several at the same place", () => {
    const both = [...all, found("tone", "Thx for the ledger")];
    const marks = [marked("Dear Ben,"), marked("Thx for the ledger."), missing("email.body")];
    expect(rulesAtMarks(marks, both, email())).toEqual([[], ["short", "tone"], ["disclaimer"]]);
  });

  it("includes a subject that is missing, but not one that is wrong", () => {
    const mark = [missing("email.subject")];
    expect(rulesAtMarks(mark, [found("code", null, "email.subject")], email(""))).toEqual([
      ["code"],
    ]);
    const wrong: Found = { ruleId: "code", location: "email.subject", span: { start: 0, end: 6 } };
    expect(rulesAtMarks(mark, [wrong], email())).toEqual([[]]);
  });
});
