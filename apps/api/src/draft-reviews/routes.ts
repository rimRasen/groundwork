/** Reviewing AI drafts (M15.2, M15.3). For juniors, about their own reviews. Nobody else can call these. */
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { body, type SignedIn, signedIn } from "../http.js";
import { myJudgment } from "./judgment.js";
import {
  addMark,
  changeMark,
  Decision,
  finishReview,
  listDrafts,
  MarkChange,
  NewMark,
  openDraft,
  removeMark,
  showHint,
  startReview,
} from "./reviews.js";

const NextLevel = z.object({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]) });

export function draftReviewRoutes(db: Database, auth: Auth) {
  const junior = signedIn(auth, "junior");
  return new Hono<SignedIn>()
    .get("/me/judgment", junior, async (c) => c.json(await myJudgment(db, c.var.person)))
    .get("/exercises", junior, async (c) => c.json({ drafts: await listDrafts(db, c.var.person) }))
    .get("/exercises/:id", junior, async (c) =>
      c.json(await openDraft(db, c.var.person, c.req.param("id"))),
    )
    .post("/exercises/:id/reviews", junior, async (c) =>
      c.json(await startReview(db, c.var.person, c.req.param("id")), 201),
    )
    .post("/draft-reviews/:id/marks", junior, body(NewMark), async (c) =>
      c.json(await addMark(db, c.var.person, c.req.param("id"), c.req.valid("json")), 201),
    )
    .put("/draft-reviews/:id/marks/:markId", junior, body(MarkChange), async (c) => {
      const { id, markId } = c.req.param();
      return c.json(await changeMark(db, c.var.person, id, markId, c.req.valid("json")));
    })
    .delete("/draft-reviews/:id/marks/:markId", junior, async (c) => {
      const { id, markId } = c.req.param();
      return c.json(await removeMark(db, c.var.person, id, markId));
    })
    .post("/draft-reviews/:id/finish", junior, body(Decision), async (c) =>
      c.json(await finishReview(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .put("/draft-reviews/:id/problems/:problemId/level", junior, body(NextLevel), async (c) => {
      const { id, problemId } = c.req.param();
      const { level } = c.req.valid("json");
      return c.json(await showHint(db, c.var.person, id, problemId, level));
    });
}
