/**
 * Renders every labelled workpaper spec (data/labelled/workpapers/*.yaml) as an .xlsx
 * file in the firm's template layout (data/firm/workpaper-standard.md, section 1).
 * Run after changing a spec: `pnpm --filter @groundwork/api build:workpapers`.
 */
import { join } from "node:path";
import ExcelJS from "exceljs";
import {
  labelledDir,
  loadLabelledWorkpapers,
  type WorkpaperSheet,
} from "../src/labelled/format.js";

const AMOUNT = "#,##0;-#,##0;0";
const FIXED_DATE = new Date("2027-01-12T00:00:00Z"); // stable file metadata

export function buildWorkbook(sheet: WorkpaperSheet): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Quillmont & Ashe LLP (fictional)";
  workbook.created = FIXED_DATE;
  workbook.modified = FIXED_DATE;
  const ws = workbook.addWorksheet("WP");
  ws.columns = [
    { width: 30 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 8 },
  ];

  const { header, signoff } = sheet;
  ws.addRow(["Client", header.client]);
  ws.addRow(["Period end", header.period_end]);
  ws.addRow(["Workpaper ref", header.reference]);
  ws.addRow(["Title", header.title]);
  ws.addRow(["Objective", header.objective]);
  ws.addRow(["Prepared by", signoff.preparer.initials, signoff.preparer.date]);
  ws.addRow(["Reviewed by", signoff.reviewer.initials, signoff.reviewer.date]);
  ws.addRow([]);
  ws.addRow(["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"]).font = {
    bold: true,
  };

  for (const line of sheet.lines) {
    ws.addRow([
      line.description,
      line.source,
      line.per_client,
      line.per_audit,
      line.difference,
      line.tick,
    ]);
  }
  const t = sheet.totals;
  ws.addRow(["Total", "", t.per_client, t.per_audit, t.difference, t.tick]).font = { bold: true };
  const tb = sheet.trial_balance;
  ws.addRow(["Per trial balance", tb.reference, "", tb.amount, "", tb.tick]);
  ws.addRow(["Unreconciled difference", "", "", sheet.unreconciled, "", ""]);
  for (const column of ["C", "D", "E"]) ws.getColumn(column).numFmt = AMOUNT;

  ws.addRow([]);
  ws.addRow(["Tick mark legend"]).font = { bold: true };
  for (const entry of sheet.legend) ws.addRow([entry.symbol, entry.meaning]);
  ws.addRow([]);
  ws.addRow(["Conclusion"]).font = { bold: true };
  ws.addRow([sheet.conclusion]);
  return workbook;
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/build-workpapers.ts");
if (isMain) {
  const items = loadLabelledWorkpapers();
  for (const item of items) {
    await buildWorkbook(item.sheet).xlsx.writeFile(join(labelledDir, "workpapers", item.file));
  }
  console.log(`Wrote ${items.length} workpapers to data/labelled/workpapers/`);
}
