/** What a junior can do in a conversation with the mentor (M5.2). Nobody else can call these. */
import { Hono } from "hono";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { body, type SignedIn, signedIn } from "../http.js";
import { closeAsFine, openDispute, sendMessage, showFix, showLevel } from "./conversations.js";

const NextLevel = z.object({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]) });
const Typed = z.object({ text: z.string().trim().min(1).max(2000) });
const Dispute = z.object({ reason: z.string().trim().max(1000).optional() });

export function mentorRoutes(db: Database, auth: Auth, ai: AiClient) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .put("/threads/:id/level", junior, body(NextLevel), async (c) =>
      c.json(await showLevel(db, c.var.person, c.req.param("id"), c.req.valid("json").level)),
    )
    .post("/threads/:id/messages", junior, body(Typed), async (c) =>
      c.json(await sendMessage(db, ai, c.var.person, c.req.param("id"), c.req.valid("json").text)),
    )
    .post("/threads/:id/fine-as-it-is", junior, async (c) =>
      c.json(await closeAsFine(db, c.var.person, c.req.param("id"))),
    )
    .post("/threads/:id/short-on-time", junior, async (c) =>
      c.json(await showFix(db, c.var.person, c.req.param("id"))),
    )
    .post("/threads/:id/dispute", junior, body(Dispute), async (c) =>
      c.json(await openDispute(db, c.var.person, c.req.param("id"), c.req.valid("json").reason)),
    );
}
