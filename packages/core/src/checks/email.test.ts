/** Each check with its rule's good and bad example, plus the cases that are easy to get wrong. */
import { describe, expect, it } from "vitest";
import type { CheckFunction, Location } from "../playbook/index.js";
import type { EmailContent } from "../work/email.js";
import { emailChecks } from "./email.js";
import type { EmailContext, EmailWork } from "./types.js";

const NOTICE = "CONFIDENTIAL: This email and any attachments are for the named recipient.";
const SIGNATURE = "Lena Fischer\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";

function run(
  name: CheckFunction,
  params: Record<string, unknown>,
  change: Partial<EmailContent>,
  context: Partial<EmailContext> = {},
) {
  const work: EmailWork = {
    type: "email",
    content: {
      to: { type: "client", client: "TWB", name: "Ben Clarke" },
      subject: "",
      body: "",
      attachments: [],
      ...change,
    },
    context: {
      sender: "Lena Fischer",
      recipientClient: "Tidewater Bakeries Ltd",
      auditReportSigned: false,
      ...context,
    },
  };
  const location: Location = name === "subject_matches" ? "email.subject" : "email.body";
  const problems = emailChecks[name]?.(work, params, location) ?? [];
  // A span must always cut out exactly the quote.
  for (const { span, quote, location: at } of problems) {
    const text = at === "email.subject" ? work.content.subject : work.content.body;
    expect(span && "start" in span ? text.slice(span.start, span.end) : undefined).toBe(quote);
  }
  return problems.map((problem) => problem.quote ?? "(missing)");
}

describe("subject_matches", () => {
  const params = { pattern: "^\\[(TWB-FY26|NGL-FY26)\\] \\S" };
  it.each([
    ["[TWB-FY26] December bank statements", []],
    ["Bank statements", ["Bank statements"]],
    ["[TWB-FY26]", ["[TWB-FY26]"]],
    ["", ["(missing)"]],
  ])("%j", (subject, found) => {
    expect(run("subject_matches", params, { subject })).toEqual(found);
  });
});

describe("has_attachments", () => {
  const body = "Please find attached our list of outstanding items.";
  it("points at the words that promise an attachment", () => {
    expect(run("has_attachments", {}, { body })).toEqual(["attached"]);
    expect(run("has_attachments", {}, { body, attachments: ["Items.pdf"] })).toEqual([]);
  });
});

describe("signature_block_complete", () => {
  const params = {
    firm_name: "Quillmont & Ashe LLP",
    require: ["full_name", "role", "firm_name", "phone"],
  };
  const sign = (signature: string) =>
    run("signature_block_complete", params, { body: `Hello.\n\nThanks,\n\n${signature}` });

  it.each([
    ["complete", SIGNATURE],
    ["complete, with the notice after it", `${SIGNATURE}\n\n${NOTICE}`],
    ["on fewer lines", "Lena Fischer, Audit Intern\nQuillmont & Ashe LLP | Tel: +44 20 7946 0321"],
    ["with a blank line in it", SIGNATURE.replace("\nQuill", "\n\nQuill")],
  ])("accepts one that is %s", (_, signature) => {
    expect(sign(signature)).toEqual([]);
  });

  it("finds each missing part", () => {
    expect(sign("Lena")).toEqual(["(missing)"]);
    for (const part of ["Audit Intern\n", "Quillmont & Ashe LLP\n", "\n+44 20 7946 0321"]) {
      const partial = SIGNATURE.replace(part, "");
      expect(sign(`${partial}\n\n${NOTICE}`), part).toEqual([partial]);
    }
  });

  it("doesn't take the notice for a role, or a date for a phone number", () => {
    const signature = "Lena Fischer\nQuillmont & Ashe LLP\n2026-12-31";
    expect(sign(`${signature}\n\n${NOTICE}`)).toEqual([signature]);
  });
});

describe("ends_with_text", () => {
  const params = { text: NOTICE };
  it("wants the text at the very end, whatever the line breaks", () => {
    const wrapped = NOTICE.replace("any attachments", "any\nattachments");
    expect(run("ends_with_text", params, { body: `${SIGNATURE}\n\n${wrapped}\n` })).toEqual([]);
    expect(run("ends_with_text", params, { body: SIGNATURE })).toEqual(["(missing)"]);
    expect(run("ends_with_text", params, { body: `${NOTICE}\n\n${SIGNATURE}` })).toEqual([NOTICE]);
  });
});

describe("mentions_other_client", () => {
  const params = { client_names: ["Tidewater Bakeries", "Northgate Logistics"] };
  const mentions = (body: string) => run("mentions_other_client", params, { body });

  it("finds another client's name, but not the recipient's own", () => {
    expect(mentions("Northgate Logistics had exactly the same issue.")).toEqual([
      "Northgate Logistics",
    ]);
    expect(mentions("At Tidewater Bakeries we counted the stock.")).toEqual([]);
    expect(run("mentions_other_client", params, { subject: "northgate  logistics" })).toEqual([
      "northgate  logistics",
    ]);
  });

  it.each([
    ["Another bakery we audit had this problem.", ["Another bakery we audit"]],
    ["We saw this at one of our other clients.", ["other clients"]],
    ["Another client asked the same.", ["Another client"]],
    ["Please send the list to your other clients.", []],
    ["Is Kestrel another client of yours?", []],
    ["We have seen this treatment questioned in practice.", []],
    ["There is another invoice we need.", []],
  ])("a client that isn't named: %j", (body, found) => {
    expect(mentions(body)).toEqual(found);
  });
});

describe("contains_internal_material", () => {
  const params = {
    phrases: ["review note", "to be cleared", "see WP", "internal only"],
    ref_pattern: "\\b[A-F]-\\d\\b",
  };
  it.each([
    ["We have one remaining question on the bank reconciliation.", []],
    [
      "Per C-2 there is still a review note to be cleared on the bank rec.",
      ["C-2", "review note to be cleared"],
    ],
    ["Please see WP D-3.", ["see WP D-3"]],
    ["This is Internal\nonly.", ["Internal\nonly"]],
  ])("%j", (body, found) => {
    expect(run("contains_internal_material", params, { body })).toEqual(found);
  });
});

describe("contains_informal_language", () => {
  const params = { terms: ["thx", "u", "asap"], emoji: true, repeated_punctuation: true };
  it.each([
    ["Thank you for sending the ledger so quickly!", []],
    ["Thx for the ledger!! 🙂", ["Thx", "!! 🙂"]],
    ["Can u send it?", ["u"]],
    ["Our U.S. and U-shaped clients, © 2026 ™", []],
    ["Done 👍🏽 and 🇬🇧", ["👍🏽", "🇬🇧"]],
  ])("%j", (body, found) => {
    expect(run("contains_informal_language", params, { body })).toEqual(found);
  });

  it("leaves out what the rule leaves out", () => {
    expect(run("contains_informal_language", { terms: ["thx"] }, { body: "Hi!! 🙂" })).toEqual([]);
  });
});
