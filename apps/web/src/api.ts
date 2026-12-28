/**
 * The typed API client. Routes and response shapes come from the API's `AppType`,
 * so a changed endpoint is a type error here, not a runtime surprise.
 */
import type { AppType } from "@groundwork/api/app";
import type { ErrorDetails } from "@groundwork/api/errors";
import { hc } from "hono/client";

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "/api";

export const api = hc<AppType>(API_BASE_URL);

/** Where an uploaded file doesn't follow the workpaper template. */
export type FileIssue = { cell?: string; problem: string; expected?: string };

export type References = { now: string; uploaded: string };

type Unclear = Required<Pick<ErrorDetails, "questions" | "around">>;

/** An answer that isn't a success. `code` is the API's, or one of our own (see `errorText`). */
export class ApiError extends Error {
  override readonly name = "ApiError";
  constructor(
    readonly code: string,
    /** The wrong inputs, for `invalid_input`. */
    readonly fields: readonly string[] = [],
    /** For `not_the_template`. */
    readonly issues: readonly FileIssue[] = [],
    /** For `copied_from_work`: the words that repeat someone's work. */
    readonly repeated: readonly string[] = [],
    /** For `other_reference`: the workpaper reference stored now, and the one in the file. */
    readonly references?: References,
    /** For `sheet_unclear`: what a person has to say before the sheet can be read. */
    readonly unclear?: Unclear,
    /** For `sheet_unreadable`. */
    readonly why?: string,
  ) {
    super(code);
  }
  /** The same error, shown at these fields of a form. */
  at(...fields: string[]): ApiError {
    const { code, issues, repeated, references, unclear, why } = this;
    return new ApiError(code, fields, issues, repeated, references, unclear, why);
  }
}

type Answer<T> = { ok: boolean; json: () => Promise<T> };

/** Waits for a request. Returns what it answered, or throws an `ApiError`. */
export async function answer<T>(request: Promise<Answer<T>>): Promise<T> {
  const res = await request.catch(() => {
    throw new ApiError("unreachable");
  });
  if (res.ok) return res.json();
  // A proxy in front of the API can answer with something other than JSON.
  const body = (await res.json().catch(() => undefined)) as
    | { error?: { code?: string } & ErrorDetails }
    | undefined;
  const { code = "unreachable", fields, issues, repeated, ...more } = body?.error ?? {};
  const { questions, around = [], references, why } = more;
  const unclear = questions && { questions, around };
  throw new ApiError(code, fields, issues, repeated, references, unclear, why);
}
