/** Reviewing disputes and rules (M8.3). Admins only: a manager never learns of a dispute. */
import { Hono } from "hono";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { body, query, type SignedIn, signedIn } from "../http.js";
import { Decision, decideDispute, listDisputes, Queue } from "./disputes.js";
import { ruleHealth } from "./health.js";

export function disputeRoutes(db: Database, auth: Auth) {
  const admin = signedIn(auth, "admin");
  return new Hono<SignedIn>()
    .get("/admin/disputes", admin, query(Queue), async (c) =>
      c.json(await listDisputes(db, c.var.person, c.req.valid("query"))),
    )
    .put("/admin/disputes/:id", admin, body(Decision), async (c) => {
      const { decision } = c.req.valid("json");
      return c.json(await decideDispute(db, c.var.person, c.req.param("id"), decision));
    })
    .get("/admin/rules/health", admin, async (c) => c.json(await ruleHealth(db, c.var.person)));
}
