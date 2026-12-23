/**
 * Domain errors. Services throw these; the API's error handler (app.ts) is the only
 * place that turns them into HTTP responses. Responses carry codes, never sentences:
 * the web app translates codes into text.
 */
import type { TemplateIssue } from "@groundwork/core";
import { DrizzleQueryError } from "drizzle-orm";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export type ErrorDetails = {
  /** Which inputs were wrong, for invalid_input. */
  fields?: string[];
  /** What doesn't follow the workpaper template, for not_the_template. */
  issues?: FileIssue[];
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

export type ErrorBody = { error: { code: string } & ErrorDetails };
