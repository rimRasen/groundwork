/**
 * Where Groundwork doesn't fit the second firm (M17.1). Each test states what happens now, not
 * what should happen: whoever repairs one turns its test around, and says so in its name. The list with
 * what it would take: docs/research/second-firm.md, by the same numbers.
 */
import { readFileSync } from "node:fs";
import {
  CHECK_FUNCTIONS,
  type EmailWork,
  LOCATIONS,
  PlaybookError,
  parsePlaybookYaml,
  parseRule,
  type Rule,
  ruleApplies,
  runRule,
  type WorkpaperContent,
  type WorkpaperWork,
} from "@groundwork/core";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { read } from "../scripts/firms.js";
import { secondFirmSettings } from "../scripts/second-firm-settings.js";
import { buildSecondFirm, sheetFile } from "../scripts/second-firm-workpapers.js";
import { locate, materialOf } from "../src/checker/material.js";
import type { AppError } from "../src/errors.js";
import { INSTRUCTIONS as GUARD } from "../src/mentor/guard.js";
import { nextLevel, whyAndNext } from "../src/mentor/hints.js";
import { namePlaces } from "../src/mentor/place.js";
import { INSTRUCTIONS as MENTOR } from "../src/mentor/prompt.js";
import { reasons } from "../src/mentor/reasons.js";
import { placeOfCells } from "../src/missed/place.js";
import { readSheets, readWorkpaper } from "../src/work/excel.js";
import { readUpload } from "../src/work/sheet-reading.js";

const playbook = parsePlaybookYaml(read("data/second-firm/playbook.yaml"));
const rule = (id: string) => {
  const found = playbook.rules.find((one) => one.id === id);
  if (!found) throw new Error(`no rule ${id}`);
  return found;
};
/** Whether the playbook takes these settings for a check. */
const accepts = (id: string, name: string, params: Record<string, unknown>) => {
  try {
    const check = { type: "deterministic", function: name, params };
    return Boolean(parseRule({ ...rule(id), check }, playbook));
  } catch (error) {
    if (error instanceof PlaybookError) return false;
    throw error;
  }
};
const files = buildSecondFirm();
const refusalOf = (bytes: Uint8Array) =>
  readWorkpaper(bytes).then(
    () => "accepted",
    (error: AppError) => ({ code: error.code, ...error.details }),
  );

/** TQ02 and others as read from the first firm's layout, which can be changed for a test. */
const contents = new Map<string, WorkpaperContent>();
beforeAll(async () => {
  for (const { id, first } of files) {
    if (first) contents.set(id, await readWorkpaper(readFileSync(sheetFile(first.file))));
  }
});
/** The same work in this firm's own layout. */
const own = new Map<string, WorkpaperContent>();
beforeAll(async () => {
  for (const { id, own: file } of files) {
    if (id !== "TQ10") own.set(id, await readOwn(readFileSync(sheetFile(file.file))));
  }
});
const { words, ...firmSettings } = secondFirmSettings();
const readOwn = async (bytes: Uint8Array) =>
  readUpload(await readSheets(bytes), { words, anyLayout: true });
const ownOf = (id: string) => structuredClone(own.get(id)) as WorkpaperContent;
const contentOf = (id: string): WorkpaperContent =>
  structuredClone(contents.get(id)) as WorkpaperContent;
const sheetWork = (content: WorkpaperContent): WorkpaperWork => ({
  ...{ type: "workpaper", content },
  context: {
    ...{ engagementIndex: ["1000.1", "2100.1", "2100.2"], staffInitials: ["ITB", "CJN"] },
    firm: firmSettings,
  },
});
const cellsFound = (id: string, content: WorkpaperContent) => {
  const outcome = runRule(rule(id), sheetWork(content));
  if (outcome.kind !== "applied") return outcome.kind;
  return outcome.problems.flatMap(({ span }) => (span && "cells" in span ? span.cells : []));
};

const BODY = `Hi Dana,

Thanks for getting us the ledger so fast! Two more things:
1. PBC-014: December statements for both checking accounts, by 01/15
2. PBC-015: the signed lease for the new store, by 01/15

Please use the client portal for all files. We never ask for records by email.

Imani Brooks
Audit Associate
(612) 555-0142`;
const email = (change: Partial<EmailWork["content"]> = {}): EmailWork => ({
  type: "email",
  content: {
    to: { type: "client", client: "BRO", name: "Dana Whitlow" },
    subject: "Brindlecove | 2026 Audit | Bank statements due 01/15",
    body: BODY,
    attachments: [],
    ...change,
  },
  context: {
    sender: "Imani Brooks",
    recipientClient: "Brindlecove Outfitters, Inc.",
    auditReportSigned: false,
  },
});

it("0: the firm's email rules by code do fit: a good email of this firm has no finding", () => {
  const outcomes = playbook.rules
    .filter(({ applies_to, check }) => applies_to === "email" && check.type === "deterministic")
    .map((one) => runRule(one, email()));
  expect(outcomes.length).toBeGreaterThan(5);
  expect(outcomes.flatMap((one) => (one.kind === "applied" ? one.problems : []))).toEqual([]);
});

describe("uploading", () => {
  const sheets = files.map(({ id, own }) => [id, own] as const);

  it.each(sheets)("1, repaired: %s is read, whatever its sheet is called", async (_, { file }) => {
    const read = readOwn(readFileSync(sheetFile(file)));
    if (file.startsWith("TQ10"))
      await expect(read).rejects.toMatchObject({ code: "sheet_unclear" });
    else expect((await read).layout?.sheet).toBe("Testwork");
    // A page that can't ask gets the same refusal as before.
    expect(await refusalOf(readFileSync(sheetFile(file)))).toEqual({
      code: "not_the_template",
      issues: [{ problem: "sheet_missing", expected: "WP" }],
    });
  });

  it("2, repaired: only a page that knows just our template asks for our labels", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(sheetFile("TQ01.xlsx"));
    const sheet = book.getWorksheet("Testwork");
    if (sheet) sheet.name = "WP";
    const refusal = await refusalOf(new Uint8Array(await book.xlsx.writeBuffer()));
    const { issues } = refusal as { issues: { problem: string; expected?: string }[] };
    const count = (problem: string) => issues.filter((issue) => issue.problem === problem).length;
    expect([count("label_expected"), count("section_missing")]).toEqual([13, 5]);
  });

  it("3, repaired: the seventh column and the firm's own words are read", () => {
    const { layout, header } = ownOf("TQ01");
    expect(layout?.columns.follow_up).toEqual({ letter: "G", word: "Follow-up" });
    expect(layout?.parts.objective).toMatchObject({ word: "Purpose", cells: ["B6"] });
    expect(header.objective).not.toBe("");
  });

  it("4, repaired: a real date is its day, written the way the firm writes it", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(sheetFile("TQ03-first-layout.xlsx"));
    const cell = book.getWorksheet("WP")?.getCell("C6");
    if (cell) cell.value = new Date("2027-01-28T00:00:00Z");
    // Not `numFmt`: cells read from a file share their style.
    if (cell) cell.style = { numFmt: "mm/dd/yyyy" };
    const { signoff } = await readWorkpaper(new Uint8Array(await book.xlsx.writeBuffer()));
    // In our template, which this file is, the day still comes first.
    expect(signoff.preparer.date).toBe("28.01.2027");

    await book.xlsx.readFile(sheetFile("TQ03.xlsx"));
    const date = book.getWorksheet("Testwork")?.getCell("C19");
    if (date) date.value = new Date("2027-01-08T00:00:00Z");
    const read = await readOwn(new Uint8Array(await book.xlsx.writeBuffer()));
    expect(read.signoff.preparer.date).toBe("01/08/2027");
    expect(read.layout?.days.preparer).toBe("2027-01-08");
  });

  it("5, partly repaired: the firm's own parts are kept and shown, but no rule can be about one", () => {
    const { own } = ownOf("TQ01").layout ?? {};
    expect(own?.fields.performance_materiality).toMatchObject({ label: "A9", cells: ["B9"] });
    expect(own?.signoffs).toHaveProperty("partner_review");
    expect(Object.keys(LOCATIONS).filter((name) => /material|sample|partner/.test(name))).toEqual(
      [],
    );
  });
});

describe("checks", () => {
  it("6, repaired: a review in the right order is no finding, with the month first", () => {
    const content = ownOf("TQ03");
    Object.assign(content.layout?.days ?? {}, { preparer: "2027-01-28", reviewer: "2027-02-02" });
    content.signoff.preparer.date = "01/28/2027";
    content.signoff.reviewer = { initials: "CJN", date: "02/02/2027" };
    expect(cellsFound("TW-REV-01", content)).toEqual([]);
    // And one before the work was finished is noticed.
    Object.assign(content.layout?.days ?? {}, { reviewer: "2027-01-12" });
    expect(cellsFound("TW-REV-01", content)).toEqual(["C20"]);
  });

  it("7, repaired: the difference has the firm's sign", () => {
    expect(ownOf("TQ02").layout?.difference_is).toBe("per_audit - per_client");
    expect(ownOf("TQ02").lines.some(({ difference }) => difference)).toBe(true);
    expect(cellsFound("TW-ADJ-01", ownOf("TQ02"))).toEqual([]);
    const wrong = ownOf("TQ02");
    for (const line of wrong.lines) line.difference = -(line.difference ?? 0);
    expect(cellsFound("TW-ADJ-01", wrong)).toHaveLength(1);
  });

  it("8, repaired: a reference looks as the rule about it says", () => {
    expect(contentOf("TQ05").lines[1]?.source).toBe("3100.7");
    expect(cellsFound("TW-XREF-01", contentOf("TQ05"))).toEqual(["B11"]);
    expect(cellsFound("TW-XREF-01", ownOf("TQ05"))).toEqual(["C13"]);
  });

  it("9, repaired: without a legend, the marks are those of the firm's own list", () => {
    const byLegend: Rule = {
      ...rule("TW-MARK-01"),
      check: { type: "deterministic", function: "tick_marks_in_legend", params: {} },
    };
    const found = (id: string) => {
      const outcome = runRule(byLegend, sheetWork(ownOf(id)));
      return outcome.kind === "applied" ? outcome.problems : outcome.kind;
    };
    expect(found("TQ01")).toEqual([]);
    expect(found("TQ06")).toMatchObject([{ span: { cells: ["A13"] }, quote: "✓" }]);
    // The list belongs to the firm and not to the rule.
    expect(accepts("TW-MARK-01", "tick_marks_in_legend", { marks: ["BS", "CF"] })).toBe(false);
  });

  it("10, repaired: the firm says which of its marks is an exception", () => {
    const content = ownOf("TQ01");
    const [line] = content.lines;
    if (line) line.tick = "BS N";
    expect(ruleApplies(rule("TW-EXC-01"), sheetWork(content))).toBe(true);
    if (line) line.tick = "BS X";
    expect(ruleApplies(rule("TW-EXC-01"), sheetWork(content))).toBe(false);
  });

  it("11, repaired: settings name parts, wherever this firm's sheet has them", () => {
    const total = (settings: Record<string, unknown>) =>
      accepts("TW-GL-01", "agrees_to_trial_balance", settings);
    expect([total({ total: "per_client" }), total({ total: "per_audit" })]).toEqual([true, true]);
    // Per books is column E in this firm's sheet: a letter of its own still means nothing.
    expect(total({ total_column: "E" })).toBe(false);
    expect(accepts("TW-SUP-01", "lines_have_source", {})).toBe(true);
  });

  it("12, repaired: findings and reports name the cells of the firm's own sheet", () => {
    const content = ownOf("TQ06");
    expect(cellsFound("TW-ID-01", content)).toEqual(["G2"]);
    expect(cellsFound("TW-RES-01", content)).toEqual(["B5"]);
    // The seventh column of a line can be reported too.
    expect(placeOfCells(content, ["G13"])).toMatchObject({ location: "wp.lines" });
    expect(placeOfCells(content, ["J13"])).toBeUndefined();
  });

  it("13: what the firm asks for and no check can say", () => {
    const names = Object.keys(CHECK_FUNCTIONS);
    // No files in emails; one entry per mark on a list; two reviews; amounts against a threshold.
    expect(names.filter((name) => /no_attach|standard|second_review|threshold/.test(name))).toEqual(
      [],
    );
    expect(names).toContain("has_attachments");
  });
});

describe("emails", () => {
  it("14: a model can't point at a forbidden attachment: its name isn't the junior's words", () => {
    const material = materialOf(email({ attachments: ["trial-balance.xlsx"] }));
    expect(material.text).toContain("trial-balance.xlsx");
    expect(locate(material, "trial-balance.xlsx", "email.attachments")).toBeUndefined();
  });

  it("15: “12,400 dollars” isn't an amount, so the preliminary line isn't asked for", () => {
    const about = (amount: string) =>
      runRule(rule("EM-PREL-01"), email({ body: `We'd propose moving ${amount} to prepaid.` }));
    expect(about("$12,400")).toMatchObject({ kind: "applied", problems: [{}] });
    expect(about("12,400 dollars").kind).toBe("not_applicable");
    expect(about("12,400 euros").kind).toBe("applied");
  });

  it("16: the signature check wants the firm's name, although this firm doesn't", () => {
    const params = { require: ["full_name", "role", "phone"] };
    expect(accepts("EM-SIGN-01", "signature_block_complete", params)).toBe(false);
    const named = { ...params, firm_name: "Tessmer Quayle PLLC" };
    expect(accepts("EM-SIGN-01", "signature_block_complete", named)).toBe(true);
  });
});

describe("the mentor", () => {
  it("17, repaired: looks for a missing result where this firm has it", () => {
    const placeIn = (content: WorkpaperContent, cell: string) => {
      const places = [{ location: "wp.conclusion" as const, span: { cells: [cell] } }];
      return namePlaces(places, { type: "workpaper", content });
    };
    expect(placeIn(ownOf("TQ06"), "B5")).toBe("cell B5 in the header");
    expect(placeIn(contentOf("TQ06"), "A23")).toBe("the end of this workpaper");
  });

  it("18: has only general sentences for a firm's own rule, and no question", () => {
    expect(playbook.rules.filter(({ id }) => id in reasons)).toEqual([]);
    const said = playbook.rules.map((one) => whyAndNext(one).join(" "));
    // One text for all email rules, and one for all workpaper rules.
    expect(new Set(said).size).toBe(2);
    expect(new Set(playbook.rules.map((one) => nextLevel(0, one)))).toEqual(new Set([2]));
  });

  it("19: gives our firm's reason to a rule that only has the same id", () => {
    const sameId = { ...rule("EM-SUBJ-01"), id: "COMM-STR-01" };
    expect(whyAndNext(sameId).join(" ")).toContain("the engagement code at the start");
  });
});

describe("the AI prompts", () => {
  it("20: name no firm and no layout in their instructions", () => {
    const judge = read("apps/api/src/checker/judge.ts");
    for (const text of [MENTOR, GUARD, judge]) {
      expect(text).not.toMatch(/Quillmont|Tidewater|TWB|template|column [A-F]\b/);
    }
  });

  it("21, repaired: show a sheet with its own labels and order, and only what it has", () => {
    const { text } = materialOf(sheetWork(ownOf("TQ01")));
    const at = [
      ...["Client: ", "Result: ", "Purpose: ", "Performance materiality"],
      "Mark | Item | Support | Per support | Per books | Adjustment needed | Follow-up",
      ...["Total: ", "Prepared: "],
    ].map((label) => text.indexOf(label));
    expect(
      at.every((place) => place >= 0),
      text,
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).not.toMatch(/Objective:|Per audit|legend|Conclusion:/i);
    // A quote is found in the firm's own cell.
    const quote = ownOf("TQ01").conclusion.text;
    expect(locate(materialOf(sheetWork(ownOf("TQ01"))), quote, "wp.conclusion")).toMatchObject({
      span: { cells: ["B5"] },
    });
  });
});

describe("the web app", () => {
  it("22, repaired: explains the upload for any sheet, and draws each one's own cells", () => {
    const { work } = JSON.parse(read("apps/web/src/locales/en.json"));
    const said = JSON.stringify([work.newWorkpaper, work.newVersion, work.file.unreadable]);
    expect(said).not.toMatch(/named WP|Column A|our template has to/);
    // How it is drawn: apps/web/src/components/work/any-rows.test.ts, and in the browser
    // apps/web/e2e/any-sheet.spec.ts.
    expect(read("apps/web/src/components/work/marked-cells.ts")).not.toContain('"B7"');
  });

  it("23: offers everybody the same empty template, which is ours", async () => {
    expect(read("apps/web/src/components/work/file-field.tsx")).toContain(
      'href="/workpaper-template.xlsx"',
    );
    const template = readFileSync(
      new URL("../../web/public/workpaper-template.xlsx", import.meta.url),
    );
    expect(await refusalOf(template)).toBe("accepted");
  });

  it("24: writes dates and amounts the British way", () => {
    expect(read("apps/web/src/dates.ts")).toContain('const LOCALE = "en-GB"');
  });
});

it("25: the evaluation knows the first firm's rules and examples only", () => {
  const source = read("apps/api/src/labelled/work.ts");
  expect(source).toContain("data/firm/");
  expect(source).not.toContain("second-firm");
});
