/** A junior's own marks while the text changes (M5.8). */
import { describe, expect, it } from "vitest";
import type { AnyWork, Place } from "../marking/places";
import { fromKept, moved, type OwnMark, toggled, toKeep } from "./look-first";

const BODY = "Dear Ben,\n\nThx for the ledger. Hurry up please.";
const email = (body = BODY, subject = "Ledger"): AnyWork => ({
  type: "email",
  content: { to: { type: "internal", name: "Ben" }, subject, body, attachments: [] },
});
const words = (text: string, body = BODY): Place => {
  const start = body.indexOf(text);
  return { location: "email.body", span: { start, end: start + text.length } };
};
const missing = (location: string): Place => ({ location, span: null });
const marked = (...places: Place[]) => places.reduce<OwnMark[]>(toggled, []);
const spans = (marks: OwnMark[]) => marks.map(({ span }) => span);

describe("own marks", () => {
  it("come and go with one click each, and keep their order", () => {
    const marks = marked(words("Dear Ben,"), missing("email.body"), missing("email.footer"));
    expect(marks).toHaveLength(3);
    expect(toggled(marks, missing("email.body")).map(({ location }) => location)).toEqual([
      "email.body",
      "email.footer",
    ]);
    expect(toggled(marks, words("Dear Ben,"))).toHaveLength(2);
  });

  it("move along with their words, and go once they change", () => {
    const marks = marked(words("Thx for the ledger."), words("Hurry up please."));
    const longer = `Hello.\n\n${BODY}`;
    expect(spans(moved(marks, email(), email(longer)))).toEqual([
      words("Thx for the ledger.", longer).span,
      words("Hurry up please.", longer).span,
    ]);
    const fixed = BODY.replace("Thx", "Thank you");
    expect(spans(moved(marks, email(), email(fixed)))).toEqual([
      words("Hurry up please.", fixed).span,
    ]);
  });

  it("stay where something is missing, unless it was the subject", () => {
    const marks = marked(missing("email.footer"), missing("email.subject"));
    const left = moved(marks, email(BODY, ""), email(`${BODY} More.`, "Ledger"));
    expect(left.map(({ location }) => location)).toEqual(["email.footer"]);
  });

  it("come back after a reload only in the same text, which isn't kept with them", () => {
    const marks = marked(words("Hurry up please."));
    const kept = toKeep(marks, email());
    expect(kept).not.toContain("Hurry");
    expect(fromKept(kept, email())).toEqual(marks);
    expect(fromKept(kept, email("Another text"))).toEqual([]);
    expect(fromKept(null, email())).toEqual([]);
  });
});
