/**
 * The Hono app: routes, the not-found handler and the single error handler.
 * Dependencies (database checks, later services) are passed in, so tests can build
 * the app with fakes. `AppType` is exported so clients get typed calls.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AiClient } from "./ai/client.js";
import type { Auth } from "./auth/auth.js";
import { type Background, createBackground } from "./background.js";
import type { Database } from "./db/client.js";
import { disputeRoutes } from "./disputes/routes.js";
import { draftReviewRoutes } from "./draft-reviews/routes.js";
import { AppError, type ErrorBody, logError } from "./errors.js";
import { progressRoutes, reportRoutes, teamRoutes } from "./evidence/routes.js";
import {
  answerHeaders,
  body,
  fromOurPages,
  maxSize,
  type SignedIn,
  signedIn,
  signedInAtAll,
} from "./http.js";
import { mentorRoutes } from "./mentor/routes.js";
import { missedRoutes } from "./missed/routes.js";
import {
  Assignment,
  addPerson,
  assignJunior,
  deletePerson,
  endAssignment,
  FirstPassword,
  listPeople,
  myPasswordResets,
  NewPassword,
  NewPerson,
  setFirstPassword,
} from "./people/people.js";
import { playbookRoutes } from "./playbook/routes.js";
import { sheetRoutes } from "./sheets/routes.js";
import { workRoutes } from "./work/routes.js";

export type AppDeps = {
  /** Resolves true when the database answers. */
  checkDatabase: () => Promise<boolean>;
  db: Database;
  auth: Auth;
  ai: AiClient;
  /** Where the web app is served. Pages of other sites can't change anything. */
  webOrigin: string;
  /** Passed in by whoever has to wait for this work, such as the server when it stops. */
  background?: Background;
};

/** For every request. Above the 2 MB of an uploaded file, which has its own limit. */
const MAX_REQUEST_BYTES = 3 * 1024 * 1024;

export function createApp(deps: AppDeps) {
  const { db, auth, ai, background = createBackground() } = deps;
  const admin = signedIn(auth, "admin");

  const app = new Hono<SignedIn>();
  app.use(answerHeaders);
  app.use(fromOurPages(deps.webOrigin));
  app.use(maxSize(MAX_REQUEST_BYTES));
  const routes = app
    .get("/health", async (c) => {
      if (await deps.checkDatabase()) {
        return c.json({ status: "ok" as const, database: "ok" as const }, 200);
      }
      return c.json({ status: "degraded" as const, database: "unreachable" as const }, 503);
    })
    // Nothing else of the sign-in library: people change only their password, see below.
    .post("/auth/sign-in/email", async (c) => {
      const res = await auth.handler(c.req.raw);
      if (!res.ok) return res;
      // Its body repeats the session token, which scripts must not get. The cookie is enough.
      for (const cookie of res.headers.getSetCookie()) {
        c.header("Set-Cookie", cookie, { append: true });
      }
      return c.json({});
    })
    .post("/auth/sign-out", (c) => auth.handler(c.req.raw))
    // With who gets the text of work (docs/responsible-use.md), so that every page can say it.
    .get("/me", signedInAtAll(auth), (c) =>
      c.json({ ...c.var.person, textGoesTo: [...(ai.textGoesTo ?? [])] }),
    )
    // Also before they chose their own password: that is when they need to know (D-032).
    .get("/me/password-resets", signedInAtAll(auth), async (c) =>
      c.json({ resets: await myPasswordResets(db, c.var.person) }),
    )
    .post("/me/password", signedInAtAll(auth), body(NewPassword), async (c) => {
      const passwords = c.req.valid("json");
      if (passwords.newPassword === passwords.currentPassword) {
        throw new AppError("same_password", 422);
      }
      for (const cookie of await auth.changePassword(c.req.raw.headers, passwords)) {
        c.header("Set-Cookie", cookie, { append: true });
      }
      return c.json({ changed: true as const });
    })
    .get("/admin/users", admin, async (c) => c.json({ users: await listPeople(db, c.var.person) }))
    .post("/admin/users", admin, body(NewPerson), async (c) =>
      c.json(await addPerson(db, c.var.person, c.req.valid("json")), 201),
    )
    .delete("/admin/users/:id", admin, async (c) => {
      await deletePerson(db, c.var.person, c.req.param("id"));
      return c.json({ deleted: true as const });
    })
    .put("/admin/users/:id/password", admin, body(FirstPassword), async (c) => {
      await setFirstPassword(db, c.var.person, c.req.param("id"), c.req.valid("json").password);
      return c.json({ reset: true as const });
    })
    .post("/admin/assignments", admin, body(Assignment), async (c) => {
      await assignJunior(db, c.var.person, c.req.valid("json"));
      return c.json({ assigned: true as const }, 201);
    })
    .delete("/admin/assignments/:managerId/:juniorId", admin, async (c) => {
      await endAssignment(db, c.var.person, c.req.param());
      return c.json({ assigned: false as const });
    })
    .route("/", playbookRoutes(db, auth))
    .route("/", sheetRoutes(db, auth))
    .route("/", workRoutes(db, auth, ai, background))
    .route("/", mentorRoutes(db, auth, ai))
    .route("/", progressRoutes(db, auth))
    .route("/", teamRoutes(db, auth))
    .route("/", reportRoutes(db, auth))
    .route("/", disputeRoutes(db, auth))
    .route("/", missedRoutes(db, auth, ai))
    .route("/", draftReviewRoutes(db, auth));

  app.notFound((c) => c.json<ErrorBody>({ error: { code: "not_found" } }, 404));

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json<ErrorBody>({ error: { code: err.code, ...err.details } }, err.status);
    }
    // Hono's validator couldn't read the body, so there is no field to name.
    if (err instanceof HTTPException && err.status === 400) {
      return c.json<ErrorBody>({ error: { code: "invalid_input", fields: [] } }, 422);
    }
    logError(err);
    return c.json<ErrorBody>({ error: { code: "internal_error" } }, 500);
  });

  return routes;
}

export type AppType = ReturnType<typeof createApp>;
