/**
 * A junior's numbers. `/me/progress` is live and theirs alone (M6.2). A manager gets finished
 * months under `/team`, and `/me/manager-view` shows the junior the same answer (M7.1).
 */
import { Hono } from "hono";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { query, type SignedIn, signedIn } from "../http.js";
import {
  ChosenMonth,
  juniorForManager,
  listMyJuniors,
  myManagerView,
  teamOverview,
} from "./manager-view.js";
import { myProgress } from "./progress.js";

export function progressRoutes(db: Database, auth: Auth) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .get("/me/progress", junior, async (c) => c.json(await myProgress(db, c.var.person)))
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
    });
}
