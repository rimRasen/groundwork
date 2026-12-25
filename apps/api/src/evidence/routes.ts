/**
 * A junior's numbers. `/me/progress` (M6.2) and `/me/lasting` (M6.8) are live and theirs alone. A manager gets finished
 * months under `/team`, and `/me/manager-view` shows the junior the same answer (M7.1).
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { myLessHelp } from "../fading/less-help.js";
import { body, query, type SignedIn, signedIn } from "../http.js";
import { Answer, answerQuestion, askAboutNumber, NewQuestion } from "./asking.js";
import { myLasting } from "./lasting.js";
import {
  ChosenMonth,
  juniorForManager,
  listMyJuniors,
  monthsForReport,
  myManagerView,
  teamOverview,
} from "./manager-view.js";
import { myProgress } from "./progress.js";
import {
  commentOnReport,
  createReport,
  deleteDraft,
  finalizeReport,
  IsDone,
  listReports,
  ReportComments,
  ReportPeriod,
  readReport,
  setDone,
  shareReport,
} from "./reports.js";
import { myViews, WhichViews } from "./view-log.js";
import { whatWaits } from "./waiting.js";

export function progressRoutes(db: Database, auth: Auth) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .get("/me/progress", junior, async (c) => c.json(await myProgress(db, c.var.person)))
    .get("/me/lasting", junior, async (c) => c.json(await myLasting(db, c.var.person)))
    .get("/me/less-help", junior, async (c) => c.json(await myLessHelp(db, c.var.person)))
    .get("/me/manager-view", junior, query(ChosenMonth), async (c) =>
      c.json(await myManagerView(db, c.var.person, c.req.valid("query").month)),
    )
    .get("/me/views", junior, query(WhichViews), async (c) =>
      c.json(await myViews(db, c.var.person, c.req.valid("query"))),
    )
    .get("/me/waiting", signedIn(auth, "junior", "manager"), async (c) =>
      c.json(await whatWaits(db, c.var.person)),
    )
    .post("/me/number-questions", junior, body(NewQuestion), async (c) =>
      c.json(await askAboutNumber(db, c.var.person, c.req.valid("json")), 201),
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
    .get("/team/juniors/:id/months", manager, async (c) =>
      c.json(await monthsForReport(db, c.var.person, c.req.param("id"))),
    )
    .post("/team/juniors/:id/reports", manager, body(ReportPeriod), async (c) =>
      c.json(await createReport(db, c.var.person, c.req.param("id"), c.req.valid("json")), 201),
    )
    .put("/number-questions/:id/answer", manager, body(Answer), async (c) =>
      c.json(await answerQuestion(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    );
}

/** Readiness reports: the junior and their managers read the same answer (M7.4). */
export function reportRoutes(db: Database, auth: Auth) {
  const manager = signedIn(auth, "manager");
  const junior = signedIn(auth, "junior");
  const either = signedIn(auth, "manager", "junior");
  return new Hono<SignedIn>()
    .get("/reports", either, query(z.object({ junior: z.string().optional() })), async (c) =>
      c.json(await listReports(db, c.var.person, c.req.valid("query").junior)),
    )
    .get("/reports/:id", either, async (c) =>
      c.json(await readReport(db, c.var.person, c.req.param("id"))),
    )
    .delete("/reports/:id", manager, async (c) =>
      c.json(await deleteDraft(db, c.var.person, c.req.param("id"))),
    )
    .post("/reports/:id/share", manager, async (c) =>
      c.json(await shareReport(db, c.var.person, c.req.param("id"))),
    )
    .put("/reports/:id/comments", junior, body(ReportComments), async (c) =>
      c.json(await commentOnReport(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .put("/reports/:id/done", junior, body(IsDone), async (c) =>
      c.json(await setDone(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .post("/reports/:id/finalize", manager, async (c) =>
      c.json(await finalizeReport(db, c.var.person, c.req.param("id"))),
    );
}
