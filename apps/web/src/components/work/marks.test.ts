/** Where marks go while the text changes. The words are the junior's, the places the API's. */
import { describe, expect, it } from "vitest";
import { follow, marksOf, startTraces, type Traces } from "./marks";
import type { Finding } from "./use-check";
import type { EmailContent } from "./work-items";

const BODY = "Dear Ben,\n\nThx for the ledger. Hurry up please.\n\nKind regards,\nLena";
const email = (body = BODY, part: Partial<EmailContent> = {}): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben" },
  subject: "Ledger",
  body,
  attachments: [],
  ...part,
});
const at = (quote: string, text = BODY, part: Partial<Finding> = {}): Finding => {
  const start = text.indexOf(quote);
  return {
    id: quote,
    threadId: "thread",
    kind: "problem",
    location: "email.body",
    span: { start, end: start + quote.length },
    quote,
    ...part,
  };
};
const place = (location: string): Finding => ({
  ...at("Thx"),
  id: location,
  location,
  span: null,
  quote: null,
});

/** The words that are still marked after these edits, one after the other. */
function markedAfter(findings: Finding[], ...edits: (string | EmailContent)[]) {
  let traces: Traces = startTraces(email());
  let now = email();
  for (const edit of edits) {
    now = typeof edit === "string" ? email(edit) : edit;
    traces = follow(traces, now);
  }
  return marksOf(findings, traces).map((mark) =>
    mark.span ? now[mark.field === "subject" ? "subject" : "body"].slice(...mark.span) : mark.place,
  );
}
const change = (from: string, to: string, text = BODY) => {
  expect(text).toContain(from);
  return text.replace(from, () => to);
};

describe("marks on words", () => {
  const both = [at("Thx"), at("Hurry up")];

  it("are where the check found them", () => {
    expect(markedAfter(both)).toEqual(["Thx", "Hurry up"]);
  });

  it("move along with text that is added or removed before, between and after them", () => {
    const longer = change("Dear Ben,", "Dear Ben, I hope you are well.");
    expect(markedAfter(both, longer)).toEqual(["Thx", "Hurry up"]);
    expect(markedAfter(both, longer, change("the ledger", "all the help", longer))).toEqual([
      "Thx",
      "Hurry up",
    ]);
    expect(markedAfter(both, change("Dear Ben,\n\n", ""))).toEqual(["Thx", "Hurry up"]);
    expect(markedAfter(both, `${BODY}\nAuditor`)).toEqual(["Thx", "Hurry up"]);
  });

  it("go away as soon as their own words change", () => {
    expect(markedAfter(both, change("Thx", "Thanks"))).toEqual(["Hurry up"]);
    expect(markedAfter(both, change("Thx", "Th"))).toEqual(["Hurry up"]);
    expect(markedAfter(both, change("Thx", "Thxs"))).toEqual(["Hurry up"]);
    expect(markedAfter(both, change("Hurry up", "Hurry it up"))).toEqual(["Thx"]);
    expect(markedAfter(both, change("Hurry up please.", ""))).toEqual(["Thx"]);
    expect(markedAfter(both, "Something else")).toEqual([]);
    expect(markedAfter(both, "")).toEqual([]);
  });

  it("stay away when the same words come back", () => {
    const without = change("Thx", "");
    expect(markedAfter(both, without, BODY)).toEqual(["Hurry up"]);
    expect(markedAfter(both, change("Thx", "Thxs"), BODY)).toEqual(["Hurry up"]);
    expect(markedAfter(both, "", BODY)).toEqual([]);
  });

  it("never jump to the same words somewhere else", () => {
    const twice = `${BODY}\nThx`;
    expect(markedAfter(both, twice, change("Thx for", "Thanks for", twice))).toEqual(["Hurry up"]);
  });

  it("follow typing letter by letter", () => {
    const typed = [..." and the lists"].map((_, i, all) =>
      change("the ledger", `the ledger${all.slice(0, i + 1).join("")}`),
    );
    expect(markedAfter(both, ...typed)).toEqual(["Thx", "Hurry up"]);
  });

  it("treat a signature as changed when a line is added to it or right below it", () => {
    const signature = at("Lena", BODY, { location: "email.signature" });
    expect(markedAfter([signature], `${BODY}\nAudit Intern`)).toEqual([]);
    expect(markedAfter([signature], change("Dear Ben", "Dear Hannah"))).toEqual(["Lena"]);
  });

  it("treat a whole subject line as changed by anything that is added to it", () => {
    const subject = at("Ledger", "Ledger", { location: "email.subject" });
    expect(markedAfter([subject], email(`${BODY} `))).toEqual(["Ledger"]);
    expect(markedAfter([subject], email(BODY, { subject: "[TWB-FY26] Ledger" }))).toEqual([]);
  });
});

describe("marks without words", () => {
  const all = ["subject", "body", "signature", "footer", "attachments"].map((name) =>
    place(`email.${name}`),
  );

  it("name their place, and never say more than the end for a missing signature or notice", () => {
    expect(markedAfter(all)).toEqual(["subject", "whole", "end", "end", "attachments"]);
  });

  it("go away with a change at that place, except for the whole text", () => {
    const [subject, body, signature, , attachments] = all as [Finding, ...Finding[]];
    expect(markedAfter([subject], email(BODY, { subject: "" }))).toEqual([]);
    expect(markedAfter([attachments as Finding], email(BODY, { attachments: ["a"] }))).toEqual([]);
    expect(markedAfter([signature as Finding], `${BODY}\n+44 20 7946 0321`)).toEqual([]);
    expect(markedAfter([signature as Finding], change("Lena", "Lena Fischer"))).toEqual([]);
    expect(markedAfter([signature as Finding], change("Thx", "Thanks"))).toEqual(["end"]);
    expect(markedAfter([body as Finding], change("Thx", "Thanks"))).toEqual(["whole"]);
  });

  it("treat a promised attachment as changed once the attachments change", () => {
    const promised = at("the ledger", BODY, { location: "email.attachments" });
    expect(markedAfter([promised])).toEqual(["the ledger"]);
    expect(markedAfter([promised], email(BODY, { attachments: ["ledger.xlsx"] }))).toEqual([]);
  });
});

describe("a check of a text that isn't known any more", () => {
  const quotesIn = (body: string, ...findings: Finding[]) =>
    marksOf(findings, startTraces(email(body), false)).map((mark) =>
      mark.span ? body.slice(...mark.span) : mark.place,
    );

  it("marks words that are there exactly once, and none that could be others", () => {
    const moved = `Hello!\n${BODY}`;
    expect(quotesIn(moved, at("Thx"), at("Hurry up"))).toEqual(["Thx", "Hurry up"]);
    expect(quotesIn(change("Thx", "Thanks"), at("Thx"))).toEqual([]);
    expect(quotesIn(`Thx! ${BODY}`, at("Thx"))).toEqual([]);
  });

  it("marks a place without words only if that is the whole text", () => {
    expect(quotesIn(BODY, place("email.subject"), place("email.footer"))).toEqual([]);
    expect(quotesIn(BODY, place("email.body"))).toEqual(["whole"]);
  });
});
