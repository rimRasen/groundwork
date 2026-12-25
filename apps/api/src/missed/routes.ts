/** Problems the checker missed (M8.4): reported by those who may read the work, decided by an
 * admin. */
import { Hono } from "hono";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { Queue } from "../disputes/disputes.js";
import { body, form, maxSize, query, type SignedIn, signedIn } from "../http.js";
import { MAX_FILE_BYTES, readWorkpaper } from "../work/excel.js";
import { WorkpaperExample } from "./example.js";
import {
  Decision,
  decideMissed,
  decideMissedWorkpaper,
  listMissed,
  listReportsAbout,
  NewOwnReport,
  NewReport,
  reportOwn,
  reportShared,
} from "./missed.js";

const WithSheet = WorkpaperExample.extend({ rule: z.string(), file: z.file() });

export function missedRoutes(db: Database, auth: Auth, ai: AiClient) {
  const admin = signedIn(auth, "admin");
  const junior = signedIn(auth, "junior");
  const uploadLimit = maxSize(MAX_FILE_BYTES + 10_000);
  return new Hono<SignedIn>()
    .get("/work-items/:id/missed-problems", junior, async (c) =>
      c.json(await listReportsAbout(db, c.var.person, c.req.param("id"))),
    )
    .post("/work-items/:id/missed-problems", junior, body(NewOwnReport), async (c) =>
      c.json(await reportOwn(db, c.var.person, c.req.param("id"), c.req.valid("json")), 201),
    )
    .post(
      "/team/shared-examples/:id/missed-problems",
      signedIn(auth, "manager"),
      body(NewReport),
      async (c) =>
        c.json(await reportShared(db, c.var.person, c.req.param("id"), c.req.valid("json")), 201),
    )
    .get("/admin/missed-problems", admin, query(Queue), async (c) =>
      c.json(await listMissed(db, c.var.person, c.req.valid("query"))),
    )
    .put("/admin/missed-problems/:id", admin, body(Decision), async (c) =>
      c.json(await decideMissed(db, ai, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .put("/admin/missed-problems/:id/workpaper", admin, uploadLimit, form(WithSheet), async (c) => {
      const { file, ...input } = c.req.valid("form");
      const content = await readWorkpaper(new Uint8Array(await file.arrayBuffer()));
      const id = c.req.param("id");
      return c.json(await decideMissedWorkpaper(db, ai, c.var.person, id, { ...input, content }));
    });
}
