import type { EmailContent, WorkpaperContent } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { changedAt, samePlace } from "./match.js";
import type { MentorWork, Place } from "./place.js";

const email = (body: string, subject = "Ledger"): MentorWork => {
  const to = { type: "client", client: "TWB", name: "Ben Clarke" } as const;
  return { type: "email", content: { to, subject, body, attachments: [] } satisfies EmailContent };
};
/** The place of these words in the body. */
const at = (work: MentorWork, quote: string): Place => {
  const start = work.type === "email" ? work.content.body.indexOf(quote) : -1;
  if (start < 0) throw new Error(`no ${quote}`);
  return { location: "email.body", span: { start, end: start + quote.length }, quote };
};

describe("the same place in an email", () => {
  const was = email("Dear Ben,\n\nPer C-2 the total is fine.\n\nPlease send the ledger.");
  const same = (body: string, quote: string) => {
    const is = email(body);
    return samePlace(at(was, "C-2"), at(is, quote), was, is);
  };

  it.each([
    ["other words instead", "Dear Ben,\n\nPer B-1 the total is fine.\n\nPlease send the ledger."],
    ["more words instead", "Dear Ben,\n\nPer our B-1 the total is fine.\n\nPlease send it."],
    ["text added before it", "Hi, dear Ben,\n\nOne more thing. Per B-1 the total is fine."],
  ])("is found with %s", (_, body) => expect(same(body, "B-1")).toBe(true));

  it("follows words that moved", () => {
    expect(same("Dear Ben,\n\nPlease send the ledger.\n\nPer C-2 the total is fine.", "C-2")).toBe(
      true,
    );
  });

  it("isn't another paragraph, or the subject", () => {
    const fixed = "Dear Ben,\n\nPer our test the total is fine.\n\nPlease send the B-1 ledger.";
    expect(same(fixed, "B-1")).toBe(false);
    const gone = "Dear Ben,\n\nPer the total is fine.\n\nPlease send the B-1 ledger.";
    expect(same(gone, "B-1")).toBe(false);
    const subject: Place = { location: "email.subject", span: { start: 0, end: 3 }, quote: "B-1" };
    expect(samePlace(at(was, "C-2"), subject, was, email("", "B-1"))).toBe(false);
  });

  it("is the same part of the email when something is missing", () => {
    const missing = (location: "email.footer" | "email.signature"): Place => ({ location });
    expect(samePlace(missing("email.footer"), missing("email.footer"), was, was)).toBe(true);
    expect(samePlace(missing("email.footer"), missing("email.signature"), was, was)).toBe(false);
  });

  it("is quick for the longest email rewritten completely", () => {
    const [old, current] = [email("a ".repeat(10_000)), email("b ".repeat(10_000))];
    expect(samePlace(at(old, "a a"), at(current, "b b"), old, current)).toBe(true);
    expect(changedAt(at(old, "a a"), old, current)).toBe(true);
  });
});

describe("a change at a place in an email", () => {
  const body = "Dear Ben,\n\nHurry up with it.\n\nThe rest is fine.\n\nRegards";
  const was = email(body);
  const changed = (now: string) => changedAt(at(was, "Hurry up"), was, email(now));

  it("is none when only other paragraphs or line breaks changed", () => {
    expect(changed(body)).toBe(false);
    expect(changed(body.replace("The rest is fine", "The other papers are fine"))).toBe(false);
    expect(changed(`One more.\n\n${body}`)).toBe(false);
    expect(changed(body.replace("Hurry up with", "Hurry up\nwith"))).toBe(false);
  });

  it.each([
    ["the words", body.replace("Hurry up", "Please help")],
    ["the rest of the paragraph", body.replace("with it.", "with the ledger.")],
    ["a sentence after it", body.replace("with it.", "with it. Thank you for your help.")],
    ["a sentence before it", body.replace("Hurry", "Sorry to ask. Hurry")],
    ["a paragraph right after it", body.replace("with it.", "with it.\n\nThank you.")],
    ["everything", ""],
  ])("is %s", (_, now) => expect(changed(now)).toBe(true));
});

describe("workpapers", () => {
  const line = (row: number, description: string, source = "C-1") => ({
    ...{ row, description, source, tick: "✓" },
    ...{ per_client: 5, per_audit: 5, difference: 0 },
  });
  /** Lines from row 10 on, and what follows them. */
  const sheet = (lines: ReturnType<typeof line>[], conclusion = "All is fine."): MentorWork => {
    const end = 10 + lines.length;
    const signed = { initials: "LF", date: "08.01.2027" };
    const amounts = { per_client: 5, per_audit: 5, difference: 0, tick: "" };
    const content: WorkpaperContent = {
      header: { client: "", period_end: "", reference: "", title: "", objective: "" },
      signoff: { preparer: signed, reviewer: { initials: "", date: "" } },
      lines,
      totals: { row: end, ...amounts },
      trial_balance: { row: end + 1, reference: "", amount: 5, tick: "" },
      unreconciled: { row: end + 2, amount: 0 },
      legend: [{ row: end + 4, symbol: "✓", meaning: "agreed" }],
      conclusion: { row: end + 6, text: conclusion },
    };
    return { type: "workpaper", content };
  };
  const cells = (...cells: string[]): Place => ({ location: "wp.lines", span: { cells } });
  const was = sheet([line(10, "Cash"), line(11, "Bank")]);

  it("follow a line that moved down", () => {
    const is = sheet([line(10, "New"), line(11, "Cash"), line(12, "Bank")]);
    expect(samePlace(cells("B11"), cells("B12"), was, is)).toBe(true);
    expect(samePlace(cells("B11"), cells("B11"), was, is)).toBe(false);
    expect(samePlace(cells("C12"), cells("C13", "D14"), was, is)).toBe(true);
    expect(changedAt(cells("B11"), was, is)).toBe(false);
    expect(changedAt(cells("A18"), was, is)).toBe(false);
  });

  it("follow a line whose description was corrected, not one that was deleted", () => {
    const renamed = sheet([line(10, "Cash"), line(11, "Bank accounts")]);
    expect(samePlace(cells("A11"), cells("A11"), was, renamed)).toBe(true);
    expect(changedAt(cells("A11"), was, renamed)).toBe(true);
    const deleted = sheet([line(10, "Cash")]);
    expect(samePlace(cells("B11"), cells("B10"), was, deleted)).toBe(false);
    expect(changedAt(cells("B11"), was, deleted)).toBe(true);
  });

  it("don't mix up the columns, and see a changed conclusion", () => {
    expect(samePlace(cells("B6"), cells("C6"), was, was)).toBe(false);
    const is = sheet([line(10, "Cash"), line(11, "Bank")], "Cash is fairly stated.");
    expect(changedAt(cells("A18"), was, is)).toBe(true);
    expect(changedAt(cells("B14"), was, is)).toBe(false);
  });
});
