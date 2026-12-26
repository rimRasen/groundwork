/** Reads an uploaded .xlsx workpaper (M3.6). The file itself is not kept. */
import { type ChildProcess, fork } from "node:child_process";
import { promisify } from "node:util";
import { inflateRaw } from "node:zlib";
import {
  type Cell,
  COLUMNS,
  type ParsedWorkpaper,
  parseWorkpaper,
  type SheetCell,
  type WorkpaperContent,
} from "@groundwork/core";
import { AppError, type FileIssue } from "../errors.js";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** An .xlsx is a zip file, so a small one can unpack to something huge. */
const MAX_UNPACKED_BYTES = 30 * 1024 * 1024;
const MAX_ROWS = 1000;
const MAX_COLUMNS = 100;
const MAX_SHEETS = 50;
/** In all sheets together. A workpaper of 300 lines has about 2,000. */
const MAX_CELLS = 30_000;
const SHEET = "WP";
/** What reading one file may use (M10.2). An ordinary workpaper takes well under a second. */
const READING_LIMIT_MS = 10_000;
const READING_LIMIT_MB = 256;

export type FileSheet = {
  name: string;
  isHidden: boolean;
  /** Cells that hold something were left out, because the sheet is too large. */
  isCut: boolean;
  /** By row and column, up to the last ones that hold something. */
  cells: SheetCell[][];
};

/** A workpaper in our template. Any other sheet is refused. */
export async function readWorkpaper(bytes: Uint8Array): Promise<WorkpaperContent> {
  const result = asTemplate(await readSheets(bytes));
  if (!result.ok) throw notTheTemplate(result.issues);
  return result.workpaper;
}

export const notTheTemplate = (issues: FileIssue[]) =>
  new AppError("not_the_template", 422, undefined, { issues });

/** The file's sheet in our template: the one with our name, and only its first six columns. */
export function asTemplate(
  sheets: FileSheet[],
): Extract<ParsedWorkpaper, { ok: true }> | { ok: false; issues: FileIssue[] } {
  const sheet = sheets.find(({ name }) => name === SHEET);
  if (!sheet) return { ok: false, issues: [{ problem: "sheet_missing", expected: SHEET }] };
  return parseWorkpaper(sheet.cells.map((row) => row.slice(0, COLUMNS.length).map(asWritten)));
}

/** Our template has dates as text, with the day first. */
const asWritten = (cell: SheetCell): Cell =>
  cell && typeof cell === "object" ? cell.date.split("-").reverse().join(".") : cell;

export async function readSheets(bytes: Uint8Array): Promise<FileSheet[]> {
  if (bytes.length > MAX_FILE_BYTES) throw tooLarge();
  await checkUnpackedSize(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));

  const read = await readCells(bytes);
  if ("problem" in read) throw notAnXlsx();
  return read.sheets;
}

const tooLarge = () => new AppError("file_too_large", 413);
const notAnXlsx = () => new AppError("not_an_xlsx_file", 422);

type Read = { sheets: FileSheet[] } | { problem: "unreadable" };

/**
 * One process reads all files, one after the other, so their memory doesn't add up. It stays,
 * because loading the library takes most of the time. A file that takes too much memory or
 * time ends it (excel-worker.mjs), and the next file starts a new one. Not a thread: running
 * out of memory in one can end the whole API.
 */
let reader: ChildProcess | undefined;
let queue: Promise<unknown> = Promise.resolve();

function readCells(bytes: Uint8Array): Promise<Read> {
  const turn = queue.then(() => readNow(bytes));
  queue = turn.catch(() => {});
  return turn;
}

function startReader(): ChildProcess {
  const child = fork(new URL("./excel-worker.mjs", import.meta.url), {
    execArgv: [`--max-old-space-size=${READING_LIMIT_MB}`],
    // It reads files of strangers, so it gets none of our settings and secrets.
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    serialization: "advanced",
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  // Without a listener an error would end the API.
  child.on("error", () => {});
  child.once("exit", () => {
    if (reader === child) reader = undefined;
  });
  return child;
}

/** A process that waits for the next file keeps the API from ending only while it reads. */
function keepOpen(child: ChildProcess, isReading: boolean): void {
  if (isReading) {
    child.ref();
    child.channel?.ref();
  } else {
    child.unref();
    child.channel?.unref();
  }
}

async function readNow(bytes: Uint8Array): Promise<Read> {
  reader ??= startReader();
  const child = reader;
  keepOpen(child, true);
  let resolve: (read: Read) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<Read>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  // Node ends with 1 when the program itself fails, and differently when memory runs out.
  const stopped = (code: number | null) =>
    reject(code === 0 || code === 1 ? new Error("the workpaper reader stopped") : tooLarge());
  const timer = setTimeout(() => reject(tooLarge()), READING_LIMIT_MS);
  child.once("message", resolve).once("error", reject).once("exit", stopped);
  try {
    const limits = {
      ...{ maxSheets: MAX_SHEETS, maxRows: MAX_ROWS, maxColumns: MAX_COLUMNS },
      ...{ maxCells: MAX_CELLS, template: { name: SHEET, columns: COLUMNS.length } },
    };
    child.send({ bytes, ...limits });
    return await promise;
  } catch (error) {
    if (reader === child) reader = undefined;
    child.kill("SIGKILL");
    throw error;
  } finally {
    clearTimeout(timer);
    child.off("message", resolve).off("error", reject).off("exit", stopped);
    keepOpen(child, false);
  }
}

const inflate = promisify(inflateRaw);

/**
 * Unpacks every entry to measure it, because the sizes in the file can be wrong. Goes through
 * the index the way the library does: until there is no further entry, whatever count is given.
 */
async function checkUnpackedSize(file: Buffer): Promise<void> {
  const end = file.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0 || end + 22 > file.length) throw notAnXlsx();
  let at = file.readUInt32LE(end + 16);
  let left = MAX_UNPACKED_BYTES;
  let entries = 0;
  while (at + 46 <= file.length && file.readUInt32LE(at) === 0x02014b50) {
    left -= await unpackedSize(file, at, left);
    if (left < 0) throw tooLarge();
    at += 46 + file.readUInt16LE(at + 28) + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
    entries++;
  }
  if (entries === 0) throw notAnXlsx();
}

/** The real size of the entry at this place in the index. Refuses it above `most`. */
async function unpackedSize(file: Buffer, at: number, most: number): Promise<number> {
  const size = file.readUInt32LE(at + 20);
  const local = file.readUInt32LE(at + 42);
  if (local + 30 > file.length) throw notAnXlsx();
  const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
  if (start + size > file.length) throw notAnXlsx();
  const isPacked = file.readUInt16LE(at + 10) !== 0;
  if (!isPacked || size === 0) return size;
  try {
    const packed = file.subarray(start, start + size);
    return (await inflate(packed, { maxOutputLength: Math.max(most, 1) })).length;
  } catch (error) {
    throw (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? tooLarge() : notAnXlsx();
  }
}
