/**
 * Reads the cells of every sheet in a process of its own, for excel.ts. ExcelJS visits
 * every cell of a range one by one, so a tiny file can make it use all memory and time. Here
 * that ends this process and not the API. Plain JavaScript, so that Node can start it as it is.
 */
import ExcelJS from "exceljs";

async function read({ bytes, maxSheets, maxRows, maxColumns }) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(new Uint8Array(bytes).buffer);
  } catch {
    return { problem: "unreadable" };
  }
  const limits = { maxRows, maxColumns };
  return { sheets: workbook.worksheets.slice(0, maxSheets).map((one) => readSheet(one, limits)) };
}

/** Only cells that hold something are visited. `isCut`: some of them are beyond the limits. */
function readSheet(sheet, { maxRows, maxColumns }) {
  const cells = [];
  let isCut = false;
  sheet.eachRow((row, r) => {
    row.eachCell((cell, c) => {
      const value = cellValue(cell);
      if (value === null) return;
      if (r > maxRows || c > maxColumns) {
        isCut = true;
        return;
      }
      while (cells.length < r) cells.push([]);
      const values = cells[r - 1];
      while (values.length < c) values.push(null);
      values[c - 1] = value;
    });
  });
  return { name: sheet.name, isHidden: sheet.state !== "visible", isCut, cells };
}

/** Text, a number, a day as { date: "2027-01-28" }, or null. Never a formula or the address of a link. */
function cellValue(cell) {
  // The other cells of a merged range repeat the first one's value.
  if (cell.isMerged && cell.master.address !== cell.address) return null;
  // A formula counts as its result, which Excel saves in the file.
  const value = cell.formula ? cell.result : cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean") return String(value);
  // ExcelJS gives a date cell as midnight UTC.
  if (value instanceof Date) return dayOf(value);
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return String(value.text);
  if ("error" in value) return String(value.error);
  return null;
}

function dayOf(date) {
  // Excel knows years up to 9999, but a broken file can hold anything.
  if (Number.isNaN(date.getTime())) return null;
  const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  if (year < 0 || year > 9999) return null;
  const digits = (n, length) => String(n).padStart(length, "0");
  return { date: `${digits(year, 4)}-${digits(month, 2)}-${digits(day, 2)}` };
}

process.on("message", async (request) => process.send(await read(request)));
