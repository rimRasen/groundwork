/**
 * The second firm's workpapers (M17.1): the parts written beside each file are really in it, and
 * the same work in the first firm's layout gives the expected findings today. That is what M17.2
 * compares its reader with.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parsePlaybookYaml, runRule, type WorkpaperWork } from "@groundwork/core";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { read } from "../scripts/firms.js";
import {
  buildSecondFirm,
  type Found,
  type Parts,
  partsFile,
  secondFirmDir,
  sheetFile,
  words,
} from "../scripts/second-firm-workpapers.js";
import { parseRegister } from "../src/firm/register.js";
import { readWorkpaper } from "../src/work/excel.js";

const built = buildSecondFirm();
const files = built.flatMap(({ own, first }) => (first ? [own, first] : [own]));
const withFirst = built.flatMap(({ id, findings, first }) =>
  first ? [{ id, findings, first }] : [],
);
const playbook = parsePlaybookYaml(read("data/second-firm/playbook.yaml"));
const register = parseRegister(read("data/second-firm/register.yaml"));

type Expected = Parts & { findings: { rule: string | null; today: string; cells: string[] }[] };
const partsOf = (file: string) => parse(readFileSync(partsFile(file), "utf8")) as Expected;

/** Every part with a cell, wherever it is in the parts, by its path. */
function allFound(value: unknown, path = ""): [string, Found][] {
  if (!value || typeof value !== "object") return [];
  if ("cell" in value) return [[path, value as Found]];
  return Object.entries(value).flatMap(([key, one]) =>
    allFound(one, path ? `${path}.${key}` : key),
  );
}

async function openSheet(file: string, name: string) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(sheetFile(file));
  const sheet = book.getWorksheet(name);
  if (!sheet) throw new Error(`${file} has no sheet ${name}`);
  return (address: string) => {
    const { value } = sheet.getCell(address);
    return value instanceof Date ? value.toISOString().slice(0, 10) : (value ?? "");
  };
}

describe("the files", () => {
  it("are at least six pieces of work, three with problems, each in both layouts", () => {
    expect(withFirst.length).toBeGreaterThanOrEqual(6);
    expect(withFirst.filter(({ findings }) => findings.length > 0)).toHaveLength(3);
  });

  it("are all there, and no others", () => {
    const xlsx = readdirSync(`${secondFirmDir}/workpapers`).filter((name) =>
      name.endsWith(".xlsx"),
    );
    expect(xlsx.sort()).toEqual(files.map(({ file }) => file).sort());
    for (const { file } of files) expect(existsSync(partsFile(file)), file).toBe(true);
  });

  it.each(files.map((one) => [one.file, one] as const))(
    "%s was built from the spec as it is now",
    async (file, { expected, workbook }) => {
      expect(partsOf(file)).toEqual(parse(JSON.stringify(expected)));
      const cell = await openSheet(file, expected.sheet);
      const fresh = workbook.getWorksheet(expected.sheet);
      fresh?.eachRow((row) =>
        row.eachCell(({ address, value }) => {
          const now = value instanceof Date ? value.toISOString().slice(0, 10) : (value ?? "");
          expect(cell(address), address).toEqual(now);
        }),
      );
    },
  );

  it.each(files.map(({ file }) => file))("%s has each part where its data says", async (file) => {
    const { sheet, parts } = partsOf(file);
    const cell = await openSheet(file, sheet);
    const found = allFound(parts);
    expect(found.length).toBeGreaterThan(20);
    for (const [path, { cell: address, value, means }] of found) {
      const there = cell(address);
      // A real date in Excel has no written form of its own.
      expect(there === means ? value && means : there, `${path} ${address}`).toEqual(
        there === means ? means : (value ?? ""),
      );
    }
  });

  it.each(files.filter(({ expected }) => expected.sheet !== "WP").map(({ file }) => file))(
    "%s has the firm's own word at each label",
    async (file) => {
      const { sheet, parts } = partsOf(file);
      const cell = await openSheet(file, sheet);
      const { total, ...labels } = words.parts;
      for (const [part, word] of Object.entries({ ...labels, totals: total })) {
        const { label } = (parts[part] ?? {}) as Found;
        if (label) expect(cell(label), part).toBe(word);
      }
      const { header_row, columns } = parts.table;
      for (const [part, column] of Object.entries(columns)) {
        const word = { ...words.columns, follow_up: words.no_part_today.follow_up }[part];
        expect(cell(`${column}${header_row}`), part).toBe(word);
      }
    },
  );
});

describe("the variations inside the firm", () => {
  /** Path → value, without the cells. */
  const valuesOf = (file: string) =>
    Object.fromEntries(allFound(partsOf(file).parts).map(([path, { value }]) => [path, value]));

  it("keep every value when rows are inserted or columns swapped", () => {
    expect(valuesOf("TQ07.xlsx")).toEqual(valuesOf("TQ01.xlsx"));
    expect(valuesOf("TQ08.xlsx")).toEqual(valuesOf("TQ02.xlsx"));
    expect(partsOf("TQ07.xlsx").parts.lines[0]?.row).toBe(15);
    expect(partsOf("TQ08.xlsx").parts.table.columns).toMatchObject({
      per_client: "D",
      per_audit: "E",
    });
  });

  it("name the part that is missing", () => {
    const { objective, ...others } = valuesOf("TQ03.xlsx");
    expect(objective).toBeTruthy();
    expect(valuesOf("TQ09.xlsx")).toEqual(others);
    expect(partsOf("TQ09.xlsx").not_found).toContain("objective");
  });

  it("claim no amounts of the client or the audit where the headers are the same", () => {
    const { ask, parts } = partsOf("TQ10.xlsx") as Expected & { ask: unknown };
    expect(ask).toMatchObject([
      {
        about: ["per_audit", "per_client"],
        columns: ["D", "E"],
        right_answer: { per_client: "E" },
      },
    ]);
    expect(allFound(parts).filter(([path]) => /per_|trial_balance.amount/.test(path))).toEqual([]);
  });
});

describe("the same work in the first firm's layout, with the second firm's rules", () => {
  it.each(withFirst.map((one) => [one.id, one] as const))(
    "%s gives the expected findings today",
    async (id, { first }) => {
      const { findings } = partsOf(first.file);
      const engagement = register.engagements.find(({ code }) => code === "BRO-2026-AUD");
      const work: WorkpaperWork = {
        type: "workpaper",
        content: await readWorkpaper(readFileSync(sheetFile(first.file))),
        context: {
          engagementIndex: Object.keys(engagement?.workpapers ?? {}),
          staffInitials: Object.keys(register.staff),
        },
      };
      const found = playbook.rules
        .filter((rule) => rule.applies_to === "workpaper")
        .flatMap((rule) => {
          const outcome = runRule(rule, work);
          if (outcome.kind !== "applied" || outcome.problems.length === 0) return [];
          const cells = outcome.problems.flatMap(({ span }) =>
            span && "cells" in span ? span.cells : [],
          );
          return [{ rule: rule.id, cells }];
        });
      const wanted = findings
        .filter(({ today }) => today === "found")
        .map(({ rule, cells }) => ({ rule, cells }));
      const byRule = (a: { rule: string | null }, b: { rule: string | null }) =>
        String(a.rule).localeCompare(String(b.rule));
      expect(found.sort(byRule), id).toEqual(wanted.sort(byRule));
    },
  );
});
