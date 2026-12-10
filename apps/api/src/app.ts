/**
 * The Hono app: routes, the not-found handler and the single error handler.
 * Dependencies (database checks, later services) are passed in, so tests can build
 * the app with fakes. `AppType` is exported so clients get typed calls.
 */
import { Hono } from "hono";
import { AppError, type ErrorBody } from "./errors.js";

export type AppDeps = {
  /** Resolves true when the database answers. */
  checkDatabase: () => Promise<boolean>;
};

export function createApp(deps: AppDeps) {
  const app = new Hono().get("/health", async (c) => {
    if (await deps.checkDatabase()) {
      return c.json({ status: "ok" as const, database: "ok" as const }, 200);
    }
    return c.json({ status: "degraded" as const, database: "unreachable" as const }, 503);
  });

  app.notFound((c) => c.json<ErrorBody>({ error: { code: "not_found" } }, 404));

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json<ErrorBody>({ error: { code: err.code } }, err.status);
    }
    console.error(err);
    return c.json<ErrorBody>({ error: { code: "internal_error" } }, 500);
  });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
