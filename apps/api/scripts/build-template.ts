/**
 * Writes the empty workpaper template that people download where an upload asks for it
 * (M9.3; layout: data/firm/workpaper-standard.md, section 1). It has labels only, no
 * example, so nothing in it could count as somebody's work.
 * Run after changing the layout: `pnpm --filter @groundwork/api build:template`.
 */
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";

const AMOUNT = "#,##0;-#,##0;0";
const FIXED_DATE = new Date("2027-01-12T00:00:00Z"); // stable file metadata
const EMPTY_LINES = 5;
const LEGEND_LINES = 4;

const workbook = new ExcelJS.Workbook();
workbook.creator = "Groundwork";
workbook.created = FIXED_DATE;
workbook.modified = FIXED_DATE;
const ws = workbook.addWorksheet("WP");
ws.columns = [30, 26, 14, 14, 14, 8].map((width) => ({ width }));
const bold = (values: string[]) => {
  ws.addRow(values).font = { bold: true };
};
const empty = (count: number) => {
  for (let i = 0; i < count; i++) ws.addRow([]);
};

const HEADER = ["Client", "Period end", "Workpaper ref", "Title", "Objective"];
for (const label of [...HEADER, "Prepared by", "Reviewed by"]) ws.addRow([label]);
empty(1);
bold(["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"]);
// The upload needs one line in the table. A formula makes this one a line without any work
// in it; the other empty rows have none, or each would count as a line.
ws.addRow([null, null, null, null, { formula: "C10-D10", result: 0 }]);
empty(EMPTY_LINES);
bold(["Total"]);
ws.addRow(["Per trial balance"]);
ws.addRow(["Unreconciled difference"]);
empty(1);
bold(["Tick mark legend"]);
empty(LEGEND_LINES);
bold(["Conclusion"]);
for (const column of ["C", "D", "E"]) ws.getColumn(column).numFmt = AMOUNT;

const file = fileURLToPath(new URL("../../web/public/workpaper-template.xlsx", import.meta.url));
await workbook.xlsx.writeFile(file);
console.log(`Wrote ${file}`);
