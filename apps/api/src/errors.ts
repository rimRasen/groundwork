/**
 * Domain errors. Services throw these; the API's error handler (app.ts) is the only
 * place that turns them into HTTP responses. Responses carry codes, never sentences:
 * the web app translates codes into text.
 */
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: ContentfulStatusCode,
    message?: string,
    /** Which inputs were wrong, for invalid_input. */
    readonly fields?: string[],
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

export type ErrorBody = { error: { code: string; fields?: string[] } };
