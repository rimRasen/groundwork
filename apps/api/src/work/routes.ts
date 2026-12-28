/** A junior's own work items (M3.5). Nobody else can call these. */
import { EmailContentSchema } from "@groundwork/core";
import { Hono } from "hono";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import type { Auth, Person } from "../auth/auth.js";
import type { Background } from "../background.js";
import { readCheck, readNewestCheck } from "../checker/check-view.js";
import { beginCheck, JUDGING_LIMIT_MS } from "../checker/checker.js";
import type { Database } from "../db/client.js";
import { body, form, maxSize, type SignedIn, signedIn } from "../http.js";
import { showEverything } from "../mentor/conversations.js";
import { SelfReview } from "../self-review/self-review.js";
import { MAX_FILE_BYTES, readSheets } from "./excel.js";
import {
  listSharedExamples,
  NewSharedExample,
  shareExample,
  unshareExample,
} from "./shared-examples.js";
import { HowToRead } from "./sheet-reading.js";
import {
  createEmail,
  createWorkpaper,
  deleteDraft,
  listEngagements,
  listWorkItems,
  readForUpload,
  readWorkItem,
  replaceWorkpaper,
  type StartOptions,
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
  /** The version this change is based on, as an earlier answer gave it. */
  updatedAt: z.iso.datetime(),
  aiAssisted: z.boolean().optional(),
});

/** What the junior marked before the first check. Left out when they skipped it. */
const ToCheck = z.object({ selfReview: SelfReview.optional() });
/** `evenIfHeldBack`: the junior was told that there are problems they haven't seen (M6.7). */
const ToSubmit = ToCheck.extend({ evenIfHeldBack: z.boolean().optional() });

const file = z.file();
const NewWorkpaper = z.object({
  engagement: z.string(),
  file,
  aiAssisted: z.stringbool().optional(),
  ...HowToRead,
});
/** `evenIfOtherReference`: the junior was told that the file has another reference. */
const WorkpaperChange = z.object({
  file,
  evenIfOtherReference: z.stringbool().optional(),
  /** The version this one follows on. A file somebody just chose replaces any version. */
  updatedAt: z.iso.datetime().optional(),
  /** What was answered about the version before was wrong, so ask again. */
  askAgain: z.stringbool().optional(),
  ...HowToRead,
});
const sheetsIn = async (upload: File) => readSheets(new Uint8Array(await upload.arrayBuffer()));

export function workRoutes(db: Database, auth: Auth, ai: AiClient, background: Background) {
  const junior = signedIn(auth, "junior");
  // Some room for the other fields; the file itself is measured when it is read.
  const uploadLimit = maxSize(MAX_FILE_BYTES + 60_000);
  /** Answers once the exact checks are stored. The model goes on in the background. */
  const check = async (
    person: Person,
    id: string,
    trigger: "check" | "submit",
    options: StartOptions,
  ) => {
    const { checkId, started } = await startCheck(db, person, id, trigger, options);
    const judgeRest = started ? await beginCheck(db, ai, person, checkId) : undefined;
    if (judgeRest) {
      background.run(`check ${checkId}`, (stopping) =>
        judgeRest(AbortSignal.any([stopping, AbortSignal.timeout(JUDGING_LIMIT_MS)])),
      );
    }
    return readCheck(db, person, checkId);
  };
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
    .post("/work-items/workpaper", junior, uploadLimit, form(NewWorkpaper), async (c) => {
      const { file, anyLayout, answers, ...item } = c.req.valid("form");
      const sheets = await sheetsIn(file);
      const content = await readForUpload(db, c.var.person, sheets, { anyLayout, answers });
      return c.json(await createWorkpaper(db, c.var.person, { ...item, content }), 201);
    })
    .put("/work-items/:id/workpaper", junior, uploadLimit, form(WorkpaperChange), async (c) => {
      const { file, anyLayout, answers, askAgain, ...options } = c.req.valid("form");
      const sheets = await sheetsIn(file);
      const id = c.req.param("id");
      const how = { anyLayout, answers, askAgain };
      const content = await readForUpload(db, c.var.person, sheets, how, id);
      return c.json(await replaceWorkpaper(db, c.var.person, id, content, options));
    })
    .get("/work-items/:id", junior, async (c) =>
      c.json(await readWorkItem(db, c.var.person, c.req.param("id"))),
    )
    .put("/work-items/:id", junior, body(EmailChange), async (c) =>
      c.json(await saveEmail(db, c.var.person, c.req.param("id"), c.req.valid("json"))),
    )
    .delete("/work-items/:id", junior, async (c) => {
      await deleteDraft(db, c.var.person, c.req.param("id"));
      return c.json({ deleted: true as const });
    })
    .post("/work-items/:id/check", junior, body(ToCheck), async (c) =>
      c.json(await check(c.var.person, c.req.param("id"), "check", c.req.valid("json"))),
    )
    .post("/work-items/:id/show-everything", junior, async (c) =>
      c.json(await showEverything(db, c.var.person, c.req.param("id"))),
    )
    .get("/work-items/:id/check", junior, async (c) =>
      c.json(await readNewestCheck(db, c.var.person, c.req.param("id"))),
    )
    .post("/work-items/:id/submit", junior, body(ToSubmit), async (c) =>
      c.json(await check(c.var.person, c.req.param("id"), "submit", c.req.valid("json"))),
    )
    .get("/me/shared-examples", junior, async (c) =>
      c.json({ examples: await listSharedExamples(db, c.var.person) }),
    )
    .post("/me/shared-examples", junior, body(NewSharedExample), async (c) =>
      c.json(await shareExample(db, c.var.person, c.req.valid("json")), 201),
    )
    .delete("/me/shared-examples/:id", junior, async (c) => {
      await unshareExample(db, c.var.person, c.req.param("id"));
      return c.json({ deleted: true as const });
    });
}
