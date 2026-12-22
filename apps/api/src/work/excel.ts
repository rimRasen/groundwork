/** Reads an uploaded .xlsx workpaper (M3.6). The file itself is not kept. */
import { type Cell, COLUMNS, parseWorkpaper, type WorkpaperContent } from "@groundwork/core";
import ExcelJS from "exceljs";
import { AppError } from "../errors.js";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** An .xlsx is a zip file, so a small one can unpack to something huge. */
const MAX_UNPACKED_BYTES = 30 * 1024 * 1024;
const MAX_ROWS = 1000;
const SHEET = "WP";

export async function readWorkpaper(bytes: Uint8Array): Promise<WorkpaperContent> {
  if (bytes.length > MAX_FILE_BYTES) throw new AppError("file_too_large", 413);
  const unpacked = unpackedSize(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (unpacked === undefined) throw new AppError("not_an_xlsx_file", 422);
  if (unpacked > MAX_UNPACKED_BYTES) throw new AppError("file_too_large", 413);

  const workbook = new ExcelJS.Workbook();
  try {
    // A copy with its own ArrayBuffer: a Buffer may be a view on a shared one.
    await workbook.xlsx.load(new Uint8Array(bytes).buffer);
  } catch {
    throw new AppError("not_an_xlsx_file", 422);
  }
  const sheet = workbook.getWorksheet(SHEET);
  if (!sheet) {
    throw new AppError("not_the_template", 422, undefined, {
      issues: [{ problem: "sheet_missing", expected: SHEET }],
    });
  }
  const rows = Math.min(sheet.rowCount, MAX_ROWS);
  const cells = Array.from({ length: rows }, (_, r) =>
    COLUMNS.map((_, c) => cellValue(sheet.getCell(r + 1, c + 1))),
  );
  const result = parseWorkpaper(cells);
  if (!result.ok) throw new AppError("not_the_template", 422, undefined, { issues: result.issues });
  return result.workpaper;
}

function cellValue(cell: ExcelJS.Cell): Cell {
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
function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getUTCDate())}.${two(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
}

/** The unpacked size a zip file states in its index, or undefined if it isn't a zip. */
function unpackedSize(file: Buffer): number | undefined {
  const end = file.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0 || end + 22 > file.length) return undefined;
  const entries = file.readUInt16LE(end + 10);
  let at = file.readUInt32LE(end + 16);
  let total = 0;
  for (let i = 0; i < entries; i++) {
    if (at + 46 > file.length || file.readUInt32LE(at) !== 0x02014b50) return undefined;
    total += file.readUInt32LE(at + 24);
    at += 46 + file.readUInt16LE(at + 28) + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return total;
}
