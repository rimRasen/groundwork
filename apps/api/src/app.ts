/**
 * The Hono app: routes, the not-found handler and the single error handler.
 * `AppType` is exported so clients (web app, later the extension and add-in) get typed calls.
 */
import { Hono } from "hono";
import { AppError, type ErrorBody } from "./errors.js";

export function createApp() {
  const app = new Hono().get("/health", (c) => c.json({ status: "ok" as const }));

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
