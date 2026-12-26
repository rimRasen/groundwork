/**
 * Validates the labelled set (data/labelled, M1.3): file format, rule ids, quotes,
 * coverage per rule, and that each .xlsx still matches its spec.
 * Run alone: `pnpm --filter @groundwork/api test:labels`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePlaybookYaml } from "@groundwork/core";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildWorkbook } from "../../scripts/build-workpapers.js";
import { labelledDir, loadHeldOut, loadLabelledEmails, loadLabelledWorkpapers } from "./format.js";
import { unlabelledRules } from "./work.js";

const playbook = parsePlaybookYaml(
  readFileSync(new URL("../../../../data/firm/playbook.yaml", import.meta.url), "utf8"),
);
const rules = new Map(playbook.rules.map((rule) => [rule.id, rule]));

/**
 * Rules without any label yet (D-030): nobody knows how often the checker is right about them.
 * They must stay unscored. Once they have labels, take them out here, and the coverage below
 * is asked of them like of every other rule.
 */
const WITHOUT_LABELS = ["WP-CONC-04", "WP-EVID-01", "WP-EVID-02"];
const labelledRules = playbook.rules.filter(({ id }) => !WITHOUT_LABELS.includes(id));
const emails = loadLabelledEmails();
const workpapers = loadLabelledWorkpapers();
const items = [
  ...emails.map((e) => ({ id: e.id, type: "email" as const, labels: e.labels })),
  ...workpapers.map((w) => ({ id: w.id, type: "workpaper" as const, labels: w.labels })),
];

describe("labelled set: size", () => {
  it("has at least 40 emails and 20 workpapers with unique ids", () => {
    expect(emails.length).toBeGreaterThanOrEqual(40);
    expect(workpapers.length).toBeGreaterThanOrEqual(20);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
});

describe("labelled set: labels", () => {
  it("only uses rules that exist and fit the work type", () => {
    for (const item of items) {
      for (const id of item.labels.opportunities) {
        expect(rules.get(id)?.applies_to, `${item.id}: ${id}`).toBe(item.type);
      }
    }
  });

  it("lists each violation once, as one of the item's opportunities, at the rule's location", () => {
    for (const item of items) {
      const seen = new Set<string>();
      for (const v of item.labels.violations) {
        expect(item.labels.opportunities, `${item.id}: ${v.rule}`).toContain(v.rule);
        expect(seen.has(v.rule), `${item.id}: ${v.rule} twice`).toBe(false);
        expect(v.location, `${item.id}: ${v.rule}`).toBe(rules.get(v.rule)?.location);
        seen.add(v.rule);
      }
    }
  });

  it("quotes email evidence exactly as it appears in the email", () => {
    for (const email of emails) {
      for (const v of email.labels.violations) {
        if (v.quote === undefined) continue;
        const text = v.location === "email.subject" ? email.subject : email.body;
        expect(text, `${email.id}: ${v.rule}`).toContain(v.quote);
      }
    }
  });

  it("explains every workpaper violation", () => {
    for (const w of workpapers) {
      for (const v of w.labels.violations) expect(v.detail, `${w.id}: ${v.rule}`).toBeTruthy();
    }
  });

  it("gives internal emails no client-email opportunities", () => {
    for (const email of emails.filter((e) => e.to.type === "internal")) {
      expect(email.labels.opportunities, email.id).toEqual([]);
    }
  });
});

describe("labelled set: coverage", () => {
  it("lacks exactly the rules named above, and only a model judges those", () => {
    const missing = unlabelledRules(playbook.rules);
    expect(missing.map(({ id }) => id).sort()).toEqual(WITHOUT_LABELS);
    for (const { check, id } of missing) expect(check.type, id).toBe("ai_judged");
  });

  it("has at least 3 violating and 3 correct examples of every other rule", () => {
    const gaps: string[] = [];
    for (const rule of labelledRules) {
      const applied = items.filter((i) => i.labels.opportunities.includes(rule.id));
      const violating = applied.filter((i) =>
        i.labels.violations.some((v) => v.rule === rule.id),
      ).length;
      const correct = applied.length - violating;
      if (violating < 3 || correct < 3)
        gaps.push(`${rule.id}: ${violating} violating, ${correct} correct`);
    }
    expect(gaps).toEqual([]);
  });
});

describe("labelled set: tuning and held-out part (M1.5)", () => {
  const heldOut = loadHeldOut();

  it("holds out only items that exist and that no prompt was made with", () => {
    const ids = new Set(items.map((i) => i.id));
    for (const id of heldOut) {
      expect(ids.has(id), id).toBe(true);
      expect(Number(id.slice(1)), id).toBeGreaterThan(id.startsWith("E") ? 48 : 26);
    }
  });

  it("has enough examples of every other AI-judged rule, in total and held out", () => {
    const judged = labelledRules.filter((rule) => rule.check.type === "ai_judged");
    expect(judged).toHaveLength(8);
    for (const { id } of judged) {
      const applied = items.filter((i) => i.labels.opportunities.includes(id));
      const breaks = applied.filter((i) => i.labels.violations.some((v) => v.rule === id));
      const follows = applied.filter((i) => !breaks.includes(i));
      expect(breaks.length, `${id} broken`).toBeGreaterThanOrEqual(20);
      expect(follows.length, `${id} followed`).toBeGreaterThanOrEqual(40);
      const held = (some: typeof items) => some.filter((i) => heldOut.has(i.id)).length;
      expect(held(breaks), `${id} broken, held out`).toBeGreaterThanOrEqual(10);
      expect(held(follows), `${id} followed, held out`).toBeGreaterThanOrEqual(20);
    }
  });
});

describe("labelled set: workpaper files", () => {
  it("each .xlsx matches its spec (run build:workpapers after changing a spec)", async () => {
    for (const w of workpapers) {
      const onDisk = new ExcelJS.Workbook();
      await onDisk.xlsx.readFile(join(labelledDir, "workpapers", w.file));
      const expected = buildWorkbook(w.sheet).getWorksheet("WP");
      const actual = onDisk.getWorksheet("WP");
      expect(actual?.rowCount, w.id).toBe(expected?.rowCount);
      expected?.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        row.eachCell({ includeEmpty: true }, (cell, column) => {
          const found = actual?.getRow(rowNumber).getCell(column).value ?? null;
          expect(found ?? "", `${w.id} ${cell.address}`).toEqual(cell.value ?? "");
        });
      });
    }
  });
});
