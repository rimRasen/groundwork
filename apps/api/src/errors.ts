/**
 * Domain errors. Services throw these; the API's error handler (app.ts) is the only
 * place that turns them into HTTP responses. Responses carry codes, never sentences:
 * the web app translates codes into text.
 */
import type { SheetParts, TemplateIssue } from "@groundwork/core";
import { DrizzleQueryError } from "drizzle-orm";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AskedQuestion, CellSaying } from "./work/sheet-reading.js";

export type ErrorDetails = {
  /** Which inputs were wrong, for invalid_input. */
  fields?: string[];
  /** What doesn't follow the workpaper template, for not_the_template. */
  issues?: FileIssue[];
  /** Which of the sender's words repeat someone's work, for copied_from_work. */
  repeated?: string[];
  /** The workpaper reference stored now and the one in the file, for other_reference. */
  references?: { now: string; uploaded: string };
  /** What a person has to say before the sheet can be read, for sheet_unclear. */
  questions?: AskedQuestion[];
  /** The filled cells around the first of them. */
  around?: CellSaying[];
  /** The sheet the questions are about. Null while that is the question. */
  sheet?: string | null;
  /** Only for showing beside the questions: any of it can still turn out to be wrong. */
  soFar?: SheetParts | null;
  unused?: CellSaying[];
  /** Why no question can help, for sheet_unreadable. */
  why?: string;
};
export type FileIssue =
  | TemplateIssue
  | { cell?: string; problem: "sheet_missing"; expected?: string };

export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: ContentfulStatusCode,
    message?: string,
    readonly details: ErrorDetails = {},
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(code = "not_found") {
    super(code, 404);
  }
}

/**
 * An error as one line for the log, without anyone's work: the message of a failed query
 * lists the values that were sent.
 */
export function reasonOf(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    return `failed query (${code ?? "no code"})`;
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
}

/** Logs an unexpected error with where it happened, but without anyone's work. */
export function logError(error: unknown): void {
  console.error([reasonOf(error), ...framesOf(error)].join("\n"));
}

/** The stack repeats the message, which can span lines, so only what follows it is kept. */
function framesOf(error: unknown): string[] {
  if (!(error instanceof Error) || !error.stack) return [];
  const start = error.stack.indexOf(error.message);
  if (start < 0) return [];
  return error.stack
    .slice(start + error.message.length)
    .split("\n")
    .filter((line) => /^\s+at /.test(line));
}

export type ErrorBody = { error: { code: string } & ErrorDetails };
