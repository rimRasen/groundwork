/**
 * Where Groundwork doesn't fit the second firm TODAY (M17.1). Each test states what happens now,
 * not what should happen: whoever repairs one (mostly M17.2) turns its test around. The list with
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
  parseWorkpaper,
  type Rule,
  ruleApplies,
  runRule,
  type WorkpaperContent,
  WorkpaperContentSchema,
  type WorkpaperWork,
} from "@groundwork/core";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { read } from "../scripts/firms.js";
import { buildSecondFirm, sheetFile } from "../scripts/second-firm-workpapers.js";
import { locate, materialOf } from "../src/checker/material.js";
import type { AppError } from "../src/errors.js";
import { INSTRUCTIONS as GUARD } from "../src/mentor/guard.js";
import { nextLevel, whyAndNext } from "../src/mentor/hints.js";
import { namePlaces } from "../src/mentor/place.js";
import { INSTRUCTIONS as MENTOR } from "../src/mentor/prompt.js";
import { reasons } from "../src/mentor/reasons.js";
import { placeOfCells } from "../src/missed/place.js";
import { readWorkpaper } from "../src/work/excel.js";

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
const contentOf = (id: string): WorkpaperContent =>
  structuredClone(contents.get(id)) as WorkpaperContent;
const sheetWork = (content: WorkpaperContent): WorkpaperWork => ({
  ...{ type: "workpaper", content },
  context: { engagementIndex: ["1000.1", "2100.1", "2100.2"], staffInitials: ["ITB", "CJN"] },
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
  const own = files.map(({ id, own }) => [id, own] as const);

  it.each(own)("1: %s is refused because its sheet isn't called WP", async (_, { file }) => {
    expect(await refusalOf(readFileSync(sheetFile(file)))).toEqual({
      code: "not_the_template",
      issues: [{ problem: "sheet_missing", expected: "WP" }],
    });
  });

  it("2: with the sheet renamed, every label and section of ours is asked for", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(sheetFile("TQ01.xlsx"));
    const sheet = book.getWorksheet("Testwork");
    if (sheet) sheet.name = "WP";
    const refusal = await refusalOf(new Uint8Array(await book.xlsx.writeBuffer()));
    const { issues } = refusal as { issues: { problem: string; expected?: string }[] };
    const count = (problem: string) => issues.filter((issue) => issue.problem === problem).length;
    expect([count("label_expected"), count("section_missing")]).toEqual([13, 5]);
  });

  it("3: a seventh column is never looked at, nor a word of the firm's own", () => {
    const cells = [["Client"], ["Period end"], ["Workpaper ref"], ["Title"], ["Purpose"]];
    const result = parseWorkpaper(cells);
    expect(result.ok ? [] : result.issues).toContainEqual({
      ...{ cell: "A5", problem: "label_expected", expected: "Objective" },
    });
    expect(read("packages/core/src/work/workpaper.ts")).toContain("The table's columns, A to F.");
  });

  it("4: a real date becomes day.month.year, whatever the firm's sheet shows", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(sheetFile("TQ03-first-layout.xlsx"));
    const cell = book.getWorksheet("WP")?.getCell("C6");
    if (cell) cell.value = new Date("2027-01-28T00:00:00Z");
    // Not `numFmt`: cells read from a file share their style.
    if (cell) cell.style = { numFmt: "mm/dd/yyyy" };
    const { signoff } = await readWorkpaper(new Uint8Array(await book.xlsx.writeBuffer()));
    expect(signoff.preparer.date).toBe("28.01.2027");
  });

  it("5: the parts this firm has and ours doesn't have no place in a workpaper", () => {
    const content = { ...contentOf("TQ01"), performance_materiality: 90000 };
    expect(WorkpaperContentSchema.safeParse(content).success).toBe(false);
    expect(Object.keys(LOCATIONS).filter((name) => /material|sample|partner/.test(name))).toEqual(
      [],
    );
  });
});

describe("checks", () => {
  it("6: a review in the right order is a critical finding, with the month first", () => {
    const content = contentOf("TQ03");
    content.signoff.preparer.date = "01/28/2027";
    content.signoff.reviewer.date = "02/02/2027";
    expect(cellsFound("TW-REV-01", content)).toEqual(["C7"]);
  });

  it("6: a review before the work was finished isn't noticed, with the month first", () => {
    const content = contentOf("TQ03");
    content.signoff.preparer.date = "02/03/2027";
    content.signoff.reviewer.date = "01/12/2027";
    expect(cellsFound("TW-REV-01", content)).toEqual([]);
  });

  it("7: this firm's right adjustments are findings, because the sign is ours", () => {
    const content = contentOf("TQ02");
    for (const line of content.lines) line.difference = -(line.difference ?? 0);
    expect(cellsFound("TW-ADJ-01", content)).toEqual(["E11"]);
  });

  it("8: a reference such as 3100.7 isn't seen as one, so the rule never applies", () => {
    const content = contentOf("TQ05");
    expect(content.lines[1]?.source).toBe("3100.7");
    expect(cellsFound("TW-XREF-01", content)).toBe("not_applicable");
    // The check itself would find it.
    const always: Rule = { ...rule("TW-XREF-01"), applies_when: { scope: "item", when: [] } };
    const outcome = runRule(always, sheetWork(content));
    expect(outcome).toMatchObject({ kind: "applied", problems: [{ quote: "3100.7" }] });
  });

  it("9: without a legend on the sheet, every mark counts as unknown", () => {
    const content = { ...contentOf("TQ01"), legend: [] };
    const byLegend: Rule = {
      ...rule("TW-MARK-01"),
      check: { type: "deterministic", function: "tick_marks_in_legend", params: {} },
    };
    const outcome = runRule(byLegend, sheetWork(content));
    expect(outcome.kind === "applied" && outcome.problems).toHaveLength(5);
    // And there is no setting for the firm's own list.
    expect(accepts("TW-MARK-01", "tick_marks_in_legend", {})).toBe(true);
    expect(accepts("TW-MARK-01", "tick_marks_in_legend", { marks: ["BS", "CF"] })).toBe(false);
  });

  it("10: only the mark X counts as an exception, not this firm's N", () => {
    const content = contentOf("TQ01");
    const [line] = content.lines;
    if (line) line.tick = "BS N";
    expect(ruleApplies(rule("TW-EXC-01"), sheetWork(content))).toBe(false);
    if (line) line.tick = "BS X";
    expect(ruleApplies(rule("TW-EXC-01"), sheetWork(content))).toBe(true);
  });

  it("11, repaired: settings name parts, wherever this firm's sheet has them", () => {
    const total = (settings: Record<string, unknown>) =>
      accepts("TW-GL-01", "agrees_to_trial_balance", settings);
    expect([total({ total: "per_client" }), total({ total: "per_audit" })]).toEqual([true, true]);
    // Per books is column E in this firm's sheet: a letter of its own still means nothing.
    expect(total({ total_column: "E" })).toBe(false);
    expect(accepts("TW-SUP-01", "lines_have_source", {})).toBe(true);
  });

  it("12: findings name the cells of our sheet, also for the parts at the top", () => {
    const content = contentOf("TQ06");
    expect(cellsFound("TW-ID-01", content)).toEqual(["B3"]);
    expect(cellsFound("TW-REV-01", content)).toEqual(["B7"]);
    // Somebody who reports a missed problem in the seventh column of a line is told it isn't there.
    expect(placeOfCells(content, ["F10"])).toBeDefined();
    expect(placeOfCells(content, ["G10"])).toBeUndefined();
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
  it("17: looks for a missing result at the end of the sheet, where this firm has the sign-off", () => {
    const places = [{ location: "wp.conclusion" as const, span: { cells: ["B5"] } }];
    expect(namePlaces(places, { type: "workpaper", content: contentOf("TQ06") })).toBe(
      "the end of this sheet",
    );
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

  it("21: show every sheet with our labels and order, also parts that it doesn't have", () => {
    const { text } = materialOf(sheetWork({ ...contentOf("TQ01"), legend: [] }));
    const at = ["Objective:", "Per client | Per audit", "Tick mark legend:", "Conclusion:"].map(
      (label) => text.indexOf(label),
    );
    expect(at.every((place) => place >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).not.toMatch(/Purpose:|Per books|Result:/);
  });
});

describe("the web app", () => {
  it("22: explains the upload with our sheet, and draws every sheet as ours", () => {
    const en = JSON.parse(read("apps/web/src/locales/en.json"));
    expect(en.work.newWorkpaper.about).toContain("the sheet named WP");
    expect(en.work.file.issues.section_missing).toContain("Column A");
    expect(read("apps/web/src/components/work/sheet.tsx")).toContain(
      'const COLUMNS = ["A", "B", "C", "D", "E", "F"]',
    );
    expect(read("apps/web/src/components/work/marked-cells.ts")).toContain('return ["B7", "C7"]');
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
