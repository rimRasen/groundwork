/** Reading .xlsx workpapers: every labelled one, and files as people really save them. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import type ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildWorkbook } from "../../scripts/build-workpapers.js";
import type { AppError } from "../errors.js";
import { labelledDir, loadLabelledWorkpapers } from "../labelled/format.js";
import { MAX_FILE_BYTES, readWorkpaper } from "./excel.js";

const labelled = loadLabelledWorkpapers();
const clean = labelled[0];
if (!clean) throw new Error("no labelled workpapers");

/** The first labelled workpaper, changed and saved. */
async function saved(change: (sheet: ExcelJS.Worksheet, book: ExcelJS.Workbook) => void) {
  const book = buildWorkbook(clean?.sheet as NonNullable<typeof clean>["sheet"]);
  change(book.getWorksheet("WP") as ExcelJS.Worksheet, book);
  return new Uint8Array(await book.xlsx.writeBuffer());
}
const refusal = (bytes: Uint8Array) =>
  readWorkpaper(bytes).then(
    () => "accepted",
    (error: AppError) => ({ code: error.code, ...error.details }),
  );

describe("readWorkpaper", () => {
  it.each(labelled.map((item) => [item.id, item] as const))("reads %s", async (_, item) => {
    const file = readFileSync(join(labelledDir, "workpapers", item.file));
    const { lines, totals, trial_balance, unreconciled, legend, conclusion, ...rest } =
      await readWorkpaper(file);
    const withoutRow = <T extends { row: number }>({ row: _row, ...values }: T) => values;
    expect({
      ...rest,
      lines: lines.map(withoutRow),
      totals: withoutRow(totals),
      trial_balance: withoutRow(trial_balance),
      unreconciled: unreconciled.amount,
      legend: legend.map(withoutRow),
      conclusion: conclusion.text,
    }).toEqual(item.sheet);
  });

  it("uses a formula's result, also when it is zero", async () => {
    const bytes = await saved((sheet) => {
      sheet.getCell("C13").value = { formula: "SUM(C10:C12)", result: 185500 };
      sheet.getCell("E10").value = { formula: "C10-D10", result: 0 };
    });
    const { totals, lines } = await readWorkpaper(bytes);
    expect([totals.per_client, lines[0]?.difference]).toEqual([185500, 0]);
  });

  it("reads real dates, formatted text and merged cells", async () => {
    const bytes = await saved((sheet) => {
      sheet.getCell("C6").value = new Date("2027-01-08T00:00:00Z");
      sheet.getCell("C6").numFmt = "dd/mm/yyyy";
      sheet.getCell("B4").value = { richText: [{ text: "Cash " }, { text: "lead" }] };
      sheet.mergeCells("B5:F5");
      const last = sheet.rowCount;
      sheet.mergeCells(`A${last}:F${last + 3}`);
    });
    const { header, signoff, conclusion } = await readWorkpaper(bytes);
    expect(signoff.preparer.date).toBe("08.01.2027");
    expect(header.title).toBe("Cash lead");
    expect(header.objective).toBe(clean.sheet.header.objective);
    expect(conclusion.text).toBe(clean.sheet.conclusion);
  });

  it("says which cells don't follow the template", async () => {
    const bytes = await saved((sheet) => {
      sheet.getCell("A3").value = "Ref";
      sheet.getCell("D10").value = { error: "#REF!" } as ExcelJS.CellErrorValue;
    });
    expect(await refusal(bytes)).toEqual({
      code: "not_the_template",
      issues: [
        { cell: "A3", problem: "label_expected", expected: "Workpaper ref" },
        { cell: "D10", problem: "number_expected" },
      ],
    });
    const otherSheet = await saved((sheet) => {
      sheet.name = "Sheet1";
    });
    expect(await refusal(otherSheet)).toEqual({
      code: "not_the_template",
      issues: [{ problem: "sheet_missing", expected: "WP" }],
    });
  });

  it("refuses files that aren't .xlsx", async () => {
    const good = await saved(() => {});
    const files = {
      empty: new Uint8Array(),
      text: new TextEncoder().encode("Client,Tidewater"),
      damaged: good.slice(0, good.length / 2),
      "another zip": zip("hello.txt", Buffer.from("hello")),
    };
    for (const [name, bytes] of Object.entries(files)) {
      expect(await refusal(bytes), name).toMatchObject({
        code: name === "another zip" ? expect.stringMatching(/^not_/) : "not_an_xlsx_file",
      });
    }
  });

  it("refuses a file that is too large, or would be once unpacked", async () => {
    expect(await refusal(new Uint8Array(MAX_FILE_BYTES + 1))).toEqual({ code: "file_too_large" });
    const bomb = zip("xl/workbook.xml", Buffer.alloc(40 * 1024 * 1024));
    expect(bomb.length).toBeLessThan(MAX_FILE_BYTES);
    expect(await refusal(bomb)).toEqual({ code: "file_too_large" });
  });
});

/** A zip file with one entry. The checksum is left out, since nothing here gets that far. */
function zip(name: string, data: Buffer): Uint8Array {
  const packed = deflateRawSync(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const start = local.length + name.length + packed.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(start, 16);
  return new Uint8Array(
    Buffer.concat([local, Buffer.from(name), packed, central, Buffer.from(name), end]),
  );
}
