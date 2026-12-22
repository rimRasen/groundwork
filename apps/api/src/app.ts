/**
 * The Hono app: routes, the not-found handler and the single error handler.
 * Dependencies (database checks, later services) are passed in, so tests can build
 * the app with fakes. `AppType` is exported so clients get typed calls.
 */
import { Hono, type MiddlewareHandler } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import type { Auth, Person } from "./auth/auth.js";
import type { Database } from "./db/client.js";
import type { Role } from "./db/schema.js";
import { AppError, type ErrorBody } from "./errors.js";
import {
  Assignment,
  addPerson,
  assignJunior,
  listMyJuniors,
  listPeople,
  NewPerson,
} from "./people/people.js";

export type AppDeps = {
  /** Resolves true when the database answers. */
  checkDatabase: () => Promise<boolean>;
  db: Database;
  auth: Auth;
};

type SignedIn = { Variables: { person: Person } };

/** Lets only signed-in people through, and only these roles when any are named. */
function signedIn(auth: Auth, ...roles: Role[]): MiddlewareHandler<SignedIn> {
  return async (c, next) => {
    const person = await auth.whoIs(c.req.raw.headers);
    if (!person) throw new AppError("not_signed_in", 401);
    if (roles.length > 0 && !roles.includes(person.role)) throw new AppError("forbidden", 403);
    c.set("person", person);
    await next();
  };
}

/** Checks a JSON body. The names of the wrong fields go back with the error code. */
const body = <T>(schema: z.ZodType<T>) =>
  validator("json", (value) => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new AppError("invalid_input", 422, undefined, fields);
  });

export function createApp(deps: AppDeps) {
  const { db, auth } = deps;
  const admin = signedIn(auth, "admin");

  const app = new Hono<SignedIn>()
    .get("/health", async (c) => {
      if (await deps.checkDatabase()) {
        return c.json({ status: "ok" as const, database: "ok" as const }, 200);
      }
      return c.json({ status: "degraded" as const, database: "unreachable" as const }, 503);
    })
    .on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw))
    .get("/me", signedIn(auth), (c) => c.json(c.var.person))
    .get("/admin/users", admin, async (c) => c.json({ users: await listPeople(db, c.var.person) }))
    .post("/admin/users", admin, body(NewPerson), async (c) =>
      c.json(await addPerson(db, c.var.person, c.req.valid("json")), 201),
    )
    .post("/admin/assignments", admin, body(Assignment), async (c) => {
      await assignJunior(db, c.var.person, c.req.valid("json"));
      return c.json({ assigned: true as const }, 201);
    })
    .get("/team/juniors", signedIn(auth, "manager"), async (c) =>
      c.json({ juniors: await listMyJuniors(db, c.var.person) }),
    );

  app.notFound((c) => c.json<ErrorBody>({ error: { code: "not_found" } }, 404));

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json<ErrorBody>(
        { error: { code: err.code, ...(err.fields ? { fields: err.fields } : {}) } },
        err.status,
      );
    }
    console.error(err);
    return c.json<ErrorBody>({ error: { code: "internal_error" } }, 500);
  });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
