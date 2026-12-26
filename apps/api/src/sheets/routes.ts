/** The firm's words for its workpapers, for its admins (M17.5). */
import { Hono } from "hono";
import type { Auth } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { body, type SignedIn, signedIn } from "../http.js";
import { NewSheetWords, readSheetWords, saveSheetWords } from "./sheet-words.js";

export function sheetRoutes(db: Database, auth: Auth) {
  const admin = signedIn(auth, "admin");
  return new Hono<SignedIn>()
    .get("/admin/sheet-words", admin, async (c) => c.json(await readSheetWords(db, c.var.person)))
    .put("/admin/sheet-words", admin, body(NewSheetWords), async (c) =>
      c.json(await saveSheetWords(db, c.var.person, c.req.valid("json"))),
    );
}
