/** A junior's own work items (M3.5). Nobody else can call these. */
import { EmailContentSchema } from "@groundwork/core";
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth/auth.js";
import { runCheck } from "../checker/checker.js";
import type { Database } from "../db/client.js";
import { body, type SignedIn, signedIn } from "../http.js";
import {
  createEmail,
  listEngagements,
  listWorkItems,
  readWorkItem,
  saveEmail,
  startCheck,
} from "./work-items.js";

const NewEmail = z.object({
  type: z.literal("email"),
  engagement: z.string(),
  content: EmailContentSchema,
  aiAssisted: z.boolean().optional(),
});
const EmailChange = z.object({
  content: EmailContentSchema,
  aiAssisted: z.boolean().optional(),
});

export function workRoutes(db: Database, auth: Auth) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .get("/engagements", signedIn(auth), async (c) =>
      c.json({ engagements: await listEngagements(db, c.var.person) }),
    )
    .get("/work-items", junior, async (c) =>
      c.json({ items: await listWorkItems(db, c.var.person) }),
    )
    .post("/work-items", junior, body(NewEmail), async (c) =>
      c.json(await createEmail(db, c.var.person, c.req.valid("json")), 201),
    )
    .get("/work-items/:id", junior, async (c) =>
      c.json(await readWorkItem(db, c.var.person, c.req.param("id"))),
    )
    .put("/work-items/:id", junior, body(EmailChange), async (c) =>
      c.json(await saveEmail(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .post("/work-items/:id/submit", junior, async (c) => {
      const started = await startCheck(db, c.var.person, c.req.param("id"), "submit");
      await runCheck(db, c.var.person, started.checkId);
      return c.json(started);
    });
}
