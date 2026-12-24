/** Everyone reads their firm's playbook; admins change it (M3.3). */
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { ChosenMonth, hardForEveryoneIn } from "../evidence/manager-view.js";
import { body, query, type SignedIn, signedIn } from "../http.js";
import {
  addRule,
  editRule,
  readPlaybook,
  readRule,
  readStoredSection,
  switchRule,
} from "./playbook.js";

/** The rule itself is checked against the playbook, which this can't see. */
const RawRule = z.record(z.string(), z.unknown());
const Edit = z.object({ version: z.int().min(1), rule: RawRule });
const Switch = z.object({ enabled: z.boolean(), version: z.int().min(1).optional() });

export function playbookRoutes(db: Database, auth: Auth) {
  const admin = signedIn(auth, "admin");
  return new Hono<SignedIn>()
    .get("/playbook", signedIn(auth), async (c) => c.json(await readPlaybook(db, c.var.person)))
    .get("/playbook/rules/:id", signedIn(auth), async (c) =>
      c.json(await readRule(db, c.var.person, c.req.param("id"))),
    )
    .get("/playbook/sections/:document/:section", signedIn(auth), async (c) => {
      const { document, section } = c.req.param();
      return c.json(await readStoredSection(db, c.var.person, document, section));
    })
    .get("/playbook/hard-for-everyone", signedIn(auth), query(ChosenMonth), async (c) =>
      c.json(await hardForEveryoneIn(db, c.var.person, c.req.valid("query").month)),
    )
    .post("/admin/playbook/rules", admin, body(RawRule), async (c) =>
      c.json(await addRule(db, c.var.person, c.req.valid("json")), 201),
    )
    .put("/admin/playbook/rules/:id", admin, body(Edit), async (c) => {
      const { version, rule } = c.req.valid("json");
      return c.json(await editRule(db, c.var.person, c.req.param("id"), version, rule));
    })
    .put("/admin/playbook/rules/:id/enabled", admin, body(Switch), async (c) => {
      const { enabled, version } = c.req.valid("json");
      return c.json(await switchRule(db, c.var.person, c.req.param("id"), enabled, version));
    });
}
