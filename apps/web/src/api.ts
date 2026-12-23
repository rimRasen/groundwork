/**
 * The typed API client. Routes and response shapes come from the API's `AppType`,
 * so a changed endpoint is a type error here, not a runtime surprise.
 */
import type { AppType } from "@groundwork/api/app";
import { hc } from "hono/client";

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "/api";

export const api = hc<AppType>(API_BASE_URL);

/** An answer that isn't a success. `code` is the API's, or one of our own (see `errorText`). */
export class ApiError extends Error {
  override readonly name = "ApiError";
  constructor(
    readonly code: string,
    /** The wrong inputs, for `invalid_input`. */
    readonly fields: readonly string[] = [],
  ) {
    super(code);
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
    | { error?: { code?: string; fields?: string[] } }
    | undefined;
  throw new ApiError(body?.error?.code ?? "unreachable", body?.error?.fields);
}
