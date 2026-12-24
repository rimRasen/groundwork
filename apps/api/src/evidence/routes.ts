/** A junior's own numbers (M6.2). Live, so nobody else can call this, their manager included. */
import { Hono } from "hono";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { type SignedIn, signedIn } from "../http.js";
import { myProgress } from "./progress.js";

export const progressRoutes = (db: Database, auth: Auth) =>
  new Hono<SignedIn>().get("/me/progress", signedIn(auth, "junior"), async (c) =>
    c.json(await myProgress(db, c.var.person)),
  );
