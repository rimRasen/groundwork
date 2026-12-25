/**
 * Reads the cells of one sheet in a thread of its own, for excel.ts. ExcelJS visits
 * every cell of a range one by one, so a tiny file can make it use all memory and time. Here
 * that ends this thread and not the API. Plain JavaScript, so that Node can start it as it is.
 */
import { parentPort, workerData } from "node:worker_threads";
import ExcelJS from "exceljs";

const { sheetName, maxRows, columns } = workerData;

async function read(bytes) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes.buffer);
  } catch {
    return { problem: "unreadable" };
  }
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) return { problem: "sheet_missing" };
  const cells = Array.from({ length: Math.min(sheet.rowCount, maxRows) }, (_, r) =>
    Array.from({ length: columns }, (_, c) => cellValue(sheet.getCell(r + 1, c + 1))),
  );
  return { cells };
}

/** Text, a number or null. Never a formula or the address of a link. */
function cellValue(cell) {
  // The other cells of a merged range repeat the first one's value.
  if (cell.isMerged && cell.master.address !== cell.address) return null;
  // A formula counts as its result, which Excel saves in the file.
  const value = cell.formula ? cell.result : cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean") return String(value);
  if (value instanceof Date) return dayOf(value);
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return String(value.text);
  if ("error" in value) return String(value.error);
  return null;
}

/** ExcelJS gives a date cell as midnight UTC. */
function dayOf(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${two(date.getUTCDate())}.${two(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
}

parentPort.on("message", async (bytes) => parentPort.postMessage(await read(bytes)));
