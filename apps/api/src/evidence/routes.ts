/**
 * A junior's numbers. `/me/progress` (M6.2) and `/me/lasting` (M6.8) are live and theirs alone. A manager gets finished
 * months under `/team`, and `/me/manager-view` shows the junior the same answer (M7.1).
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { body, query, type SignedIn, signedIn } from "../http.js";
import { myLasting } from "./lasting.js";
import {
  ChosenMonth,
  juniorForManager,
  listMyJuniors,
  myManagerView,
  teamOverview,
} from "./manager-view.js";
import { myProgress } from "./progress.js";
import {
  commentOnReport,
  createReport,
  finalizeReport,
  listReports,
  ReportComments,
  ReportPeriod,
  readReport,
  shareReport,
} from "./reports.js";

export function progressRoutes(db: Database, auth: Auth) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .get("/me/progress", junior, async (c) => c.json(await myProgress(db, c.var.person)))
    .get("/me/lasting", junior, async (c) => c.json(await myLasting(db, c.var.person)))
    .get("/me/manager-view", junior, query(ChosenMonth), async (c) =>
      c.json(await myManagerView(db, c.var.person, c.req.valid("query").month)),
    );
}

/** Nothing here may say that something just happened, or tell about a single mistake. */
export function teamRoutes(db: Database, auth: Auth) {
  const manager = signedIn(auth, "manager");
  return new Hono<SignedIn>()
    .get("/team/juniors", manager, async (c) =>
      c.json({ juniors: await listMyJuniors(db, c.var.person) }),
    )
    .get("/team/overview", manager, query(ChosenMonth), async (c) =>
      c.json(await teamOverview(db, c.var.person, c.req.valid("query").month)),
    )
    .get("/team/juniors/:id", manager, query(ChosenMonth), async (c) => {
      const { month } = c.req.valid("query");
      return c.json(await juniorForManager(db, c.var.person, c.req.param("id"), month));
    })
    .post("/team/juniors/:id/reports", manager, body(ReportPeriod), async (c) =>
      c.json(await createReport(db, c.var.person, c.req.param("id"), c.req.valid("json")), 201),
    );
}

/** Readiness reports: the junior and their managers read the same answer (M7.4). */
export function reportRoutes(db: Database, auth: Auth) {
  const manager = signedIn(auth, "manager");
  const junior = signedIn(auth, "junior");
  const either = signedIn(auth, "manager", "junior");
  return new Hono<SignedIn>()
    .get("/reports", either, query(z.object({ junior: z.string().optional() })), async (c) =>
      c.json({ reports: await listReports(db, c.var.person, c.req.valid("query").junior) }),
    )
    .get("/reports/:id", either, async (c) =>
      c.json(await readReport(db, c.var.person, c.req.param("id"))),
    )
    .post("/reports/:id/share", manager, async (c) =>
      c.json(await shareReport(db, c.var.person, c.req.param("id"))),
    )
    .put("/reports/:id/comments", junior, body(ReportComments), async (c) =>
      c.json(await commentOnReport(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .post("/reports/:id/finalize", manager, async (c) =>
      c.json(await finalizeReport(db, c.var.person, c.req.param("id"))),
    );
}
