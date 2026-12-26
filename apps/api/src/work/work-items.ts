/**
 * A junior's work items (M3.5). Saving changes the current revision until a check runs on
 * it. After that the revision is frozen, and the next save starts a new one, so findings
 * always point at the text they were made on. The first checked revision is the first
 * draft: the skill signal (docs/design/skill-model.md).
 */
import { isDeepStrictEqual } from "node:util";
import type { EmailContent, WorkpaperContent } from "@groundwork/core";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import { newestCheck, statusNow } from "../checker/check-view.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { checks, clients, engagements, workItemRevisions, workItems } from "../db/schema.js";
import { AppError } from "../errors.js";
import { decideHelp, giveAllHelp } from "../fading/less-help.js";
import { loadThreads } from "../mentor/threads.js";
import { type SelfReview, storeSelfReview } from "../self-review/self-review.js";
import { storedSettings } from "../sheets/sheet-words.js";
import type { FileSheet } from "./excel.js";
import { readUpload, type ToRead } from "./sheet-reading.js";
import { rulesNotApplying, shownSheet } from "./shown-sheet.js";

type WorkItem = typeof workItems.$inferSelect;

/** Written out in full: in a one-table query Drizzle would shorten the last column to "id",
 * which PostgreSQL then reads as the check's own id. */
const isChecked = sql<boolean>`exists (
  select 1 from checks c where c.revision_id = work_item_revisions.id)`;

async function currentRevision(tx: Transaction, workItemId: string) {
  const [revision] = await tx
    .select({
      id: workItemRevisions.id,
      number: workItemRevisions.number,
      content: workItemRevisions.content,
      checked: isChecked,
    })
    .from(workItemRevisions)
    .where(eq(workItemRevisions.workItemId, workItemId))
    .orderBy(desc(workItemRevisions.number))
    .limit(1);
  if (!revision) throw new Error(`work item ${workItemId} has no revision`);
  return revision;
}

/** Finds the item and locks it, so two requests can't change it at the same time. */
async function lockItem(tx: Transaction, id: string): Promise<WorkItem> {
  if (!z.uuid().safeParse(id).success) throw new AppError("work_item_not_found", 404);
  const [item] = await tx.select().from(workItems).where(eq(workItems.id, id)).for("update");
  if (!item) throw new AppError("work_item_not_found", 404);
  if (item.status === "closed") throw new AppError("work_item_closed", 409);
  return item;
}

async function lockDraft(tx: Transaction, id: string): Promise<WorkItem> {
  const item = await lockItem(tx, id);
  if (item.status !== "draft") throw new AppError("already_submitted", 409);
  return item;
}

const invalid = (field: string) =>
  new AppError("invalid_input", 422, undefined, { fields: [field] });

async function checkClient(tx: Transaction, { to }: EmailContent) {
  if (to.type !== "client") return;
  const [client] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(eq(clients.code, to.client));
  if (!client) throw invalid("content.to.client");
}

export type NewEmail = {
  engagement: string;
  content: EmailContent;
  aiAssisted?: boolean | undefined;
};

export function createEmail(db: Database, junior: Person, input: NewEmail) {
  return asPerson(db, junior, async (tx) => {
    const engagementId = await findEngagement(tx, input.engagement);
    await checkClient(tx, input.content);
    return createItem(tx, junior, { ...input, type: "email", engagementId });
  });
}

export type NewWorkpaper = {
  engagement: string;
  content: WorkpaperContent;
  aiAssisted?: boolean | undefined;
};

export function createWorkpaper(db: Database, junior: Person, input: NewWorkpaper) {
  return asPerson(db, junior, async (tx) => {
    const engagementId = await findEngagement(tx, input.engagement);
    return createItem(tx, junior, { ...input, type: "workpaper", engagementId });
  });
}

/**
 * Reads an uploaded file with the firm's words. For another version of a workpaper also with what
 * the junior answered about the version before (D-039). An item they can't see has no answers
 * here, and is refused where it would be changed.
 */
export function readForUpload(
  db: Database,
  person: Person,
  sheets: FileSheet[],
  how: Pick<ToRead, "anyLayout" | "answers">,
  id?: string,
): Promise<WorkpaperContent> {
  return asPerson(db, person, async (tx) => {
    const settings = await storedSettings(tx, person.organization.id);
    const [before] = z.uuid().safeParse(id).success
      ? await tx
          .select({ content: workItemRevisions.content })
          .from(workItemRevisions)
          .where(eq(workItemRevisions.workItemId, id as string))
          .orderBy(desc(workItemRevisions.number))
          .limit(1)
      : [];
    const earlier = (before?.content as WorkpaperContent | null | undefined)?.layout?.answers;
    return readUpload(sheets, { ...how, words: settings?.words, earlier });
  });
}

async function findEngagement(tx: Transaction, code: string): Promise<string> {
  const [engagement] = await tx
    .select({ id: engagements.id })
    .from(engagements)
    .where(eq(engagements.code, code));
  if (!engagement) throw invalid("engagement");
  return engagement.id;
}

async function createItem(
  tx: Transaction,
  junior: Person,
  item: Pick<WorkItem, "type" | "engagementId"> & {
    content: unknown;
    aiAssisted?: boolean | undefined;
  },
): Promise<{ id: string }> {
  const owner = { organizationId: junior.organization.id, juniorId: junior.user.id };
  const [created] = await tx
    .insert(workItems)
    .values({
      ...owner,
      engagementId: item.engagementId,
      type: item.type,
      aiAssisted: item.aiAssisted,
    })
    .returning({ id: workItems.id });
  if (!created) throw new Error("the work item was not created");
  await tx
    .insert(workItemRevisions)
    .values({ ...owner, workItemId: created.id, number: 1, content: item.content });
  return created;
}

/**
 * The time of a change is also the item's version. Clients get it in milliseconds, so it is
 * stored in milliseconds, and always later than the one before: two saves in the same
 * millisecond, or a clock that was set back, must not give the same version twice.
 */
const nextVersion = sql`date_trunc('milliseconds',
  greatest(clock_timestamp(), ${workItems.updatedAt} + interval '1 millisecond'))`;

/** Marks the locked item as changed now. Answers its new version. */
async function touch(tx: Transaction, id: string, aiAssisted?: boolean): Promise<Date> {
  const [item] = await tx
    .update(workItems)
    .set({ aiAssisted, updatedAt: nextVersion })
    .where(eq(workItems.id, id))
    .returning({ updatedAt: workItems.updatedAt });
  if (!item) throw new Error("the work item was not updated");
  return item.updatedAt;
}

/**
 * A draft started by mistake. Only while no version of it was ever checked: evidence,
 * conversations, disputes and reports all begin with a check. The item stays locked, so a
 * check can't start in between.
 */
export function deleteDraft(db: Database, junior: Person, id: string) {
  return asPerson(db, junior, async (tx) => {
    await lockDraft(tx, id);
    const [checked] = await tx
      .select({ id: checks.id })
      .from(checks)
      .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
      .where(eq(workItemRevisions.workItemId, id))
      .limit(1);
    if (checked) throw new AppError("checked_work_stays", 409);
    await tx.delete(workItems).where(eq(workItems.id, id));
  });
}

export type EmailChange = {
  content: EmailContent;
  /** The version the change was made on. */
  updatedAt: string;
  aiAssisted?: boolean | undefined;
};

export function saveEmail(db: Database, junior: Person, id: string, change: EmailChange) {
  return asPerson(db, junior, async (tx) => {
    const item = await lockDraft(tx, id);
    if (item.type !== "email") throw new AppError("not_an_email", 409);
    // The item is locked, so nobody can save between this and the write.
    if (item.updatedAt.getTime() !== Date.parse(change.updatedAt)) {
      throw new AppError("changed_elsewhere", 409);
    }
    await checkClient(tx, change.content);
    const updatedAt = await touch(tx, id, change.aiAssisted);
    return { revision: await saveContent(tx, item, change.content), updatedAt };
  });
}

/** One that is missing isn't another one: the check says so if the sheet needs it. */
export function isSameReference(now: string, uploaded: string) {
  const [a, b] = [now, uploaded].map((one) => one.replace(/\s/g, "").toLowerCase());
  return !a || !b || a === b;
}

export type ReplaceOptions = {
  evenIfOtherReference?: boolean | undefined;
  updatedAt?: string | undefined;
};

/**
 * Uploading the file again: a new revision once the last one was checked. A sheet with another
 * reference is probably another workpaper, so it is refused unless `evenIfOtherReference` says
 * that the junior means it. With `updatedAt`, the version this one follows on (M3.9), nothing
 * that was changed elsewhere is overwritten. The same sheet again overwrites nothing: it can be
 * one whose answer got lost.
 */
export function replaceWorkpaper(
  db: Database,
  junior: Person,
  id: string,
  content: WorkpaperContent,
  { evenIfOtherReference = false, updatedAt }: ReplaceOptions = {},
) {
  return asPerson(db, junior, async (tx) => {
    const item = await lockDraft(tx, id);
    if (item.type !== "workpaper") throw new AppError("not_a_workpaper", 409);
    const stored = (await currentRevision(tx, id)).content as WorkpaperContent;
    const isNewest = !updatedAt || item.updatedAt.getTime() === Date.parse(updatedAt);
    if (!isNewest && !isDeepStrictEqual(stored, content)) {
      throw new AppError("changed_elsewhere", 409);
    }
    const references = { now: stored.header.reference, uploaded: content.header.reference };
    if (!evenIfOtherReference && !isSameReference(references.now, references.uploaded)) {
      throw new AppError("other_reference", 409, undefined, { references });
    }
    const version = await touch(tx, id);
    return { revision: await saveContent(tx, item, content), updatedAt: version };
  });
}

/** Writes to the current revision, or to a new one if that was already checked. */
export async function saveContent(
  tx: Transaction,
  item: WorkItem,
  content: unknown,
): Promise<number> {
  const current = await currentRevision(tx, item.id);
  if (isDeepStrictEqual(current.content, content)) return current.number;
  if (!current.checked) {
    await tx.update(workItemRevisions).set({ content }).where(eq(workItemRevisions.id, current.id));
    return current.number;
  }
  const number = current.number + 1;
  await tx.insert(workItemRevisions).values({
    organizationId: item.organizationId,
    juniorId: item.juniorId,
    workItemId: item.id,
    number,
    content,
  });
  return number;
}

/**
 * Freezes the current revision and opens a check on it, which the caller then runs if
 * `started`. Submitting always opens a new check, after which the item can't be changed.
 * Checking the same text again gives the check it already has; a failed one is started
 * again, also when the item is submitted. The item stays locked while this is decided, so
 * a double click gives one check.
 *
 * What the junior marked themselves can come with the first check only (M5.8). That check also
 * decides in which skills this work gives less help (M6.7).
 *
 * Nobody submits without knowing that a problem was held back: that is refused, unless
 * `evenIfHeldBack` says that the junior knows. Nothing is held back in a submitted item.
 */
export type StartOptions = {
  selfReview?: SelfReview | undefined;
  evenIfHeldBack?: boolean | undefined;
};
export function startCheck(
  db: Database,
  junior: Person,
  id: string,
  trigger: "check" | "submit",
  { selfReview, evenIfHeldBack = false }: StartOptions = {},
): Promise<{ checkId: string; revision: number; started: boolean }> {
  return asPerson(db, junior, async (tx) => {
    const item = trigger === "submit" ? await lockDraft(tx, id) : await lockItem(tx, id);
    const current = await currentRevision(tx, id);
    const [earlier] = await tx
      .select({ id: workItemRevisions.id })
      .from(workItemRevisions)
      .where(and(eq(workItemRevisions.workItemId, id), eq(workItemRevisions.isFirstDraft, true)));
    if (selfReview) {
      await storeSelfReview(tx, item, { ...current, isFirst: !earlier }, selfReview);
    }
    if (trigger === "submit") {
      if (earlier && !evenIfHeldBack && (await holdsBack(tx, id))) {
        throw new AppError("problems_held_back", 409);
      }
      await giveAllHelp(tx, id);
    }
    if (trigger === "check") {
      // Locked too: an older run may be storing its results right now.
      const [newest] = await tx
        .select({ id: checks.id, status: statusNow })
        .from(checks)
        .where(eq(checks.revisionId, current.id))
        .orderBy(desc(checks.createdAt))
        .limit(1)
        .for("update");
      if (newest) {
        const started = newest.status === "failed";
        if (started) {
          await tx
            .update(checks)
            .set({ status: "running", startedAt: rightNow, finishedAt: null })
            .where(eq(checks.id, newest.id));
        }
        return { checkId: newest.id, revision: current.number, started };
      }
    }
    if (!earlier) {
      await tx
        .update(workItemRevisions)
        .set({ isFirstDraft: true })
        .where(eq(workItemRevisions.id, current.id));
      if (trigger === "check") await decideHelp(tx, item);
    }
    const [check] = await tx
      .insert(checks)
      .values({
        organizationId: item.organizationId,
        juniorId: item.juniorId,
        revisionId: current.id,
        trigger,
        createdAt: rightNow,
        startedAt: rightNow,
      })
      .returning({ id: checks.id });
    if (!check) throw new Error("the check was not created");
    if (trigger === "submit") {
      await tx
        .update(workItems)
        .set({ status: "submitted", submittedAt: sql`now()`, updatedAt: sql`now()` })
        .where(eq(workItems.id, id));
    }
    return { checkId: check.id, revision: current.number, started: true };
  });
}

/** Whether there is a problem that no check has seen fixed, and that the junior wasn't shown. */
async function holdsBack(tx: Transaction, id: string): Promise<boolean> {
  const threads = await loadThreads(tx, await newestCheck(tx, id));
  return threads.some(({ state, heldBack }) => state === "waiting" && heldBack !== null);
}

/** Not `now()`, the start of the transaction: one that waited for the lock would seem older
 * than the one it waited for. */
const rightNow = sql`clock_timestamp()`;

/** What the junior sees: a draft that has been checked shows as "checked". */
const stateOf = (status: WorkItem["status"], checked: boolean) =>
  status === "draft" && checked ? ("checked" as const) : status;

/** An email's subject or a workpaper's title. */
export const titleOf = sql<string | null>`coalesce(
  ${workItemRevisions.content} ->> 'subject',
  ${workItemRevisions.content} -> 'header' ->> 'title')`;

export function listWorkItems(db: Database, junior: Person) {
  return asPerson(db, junior, async (tx) => {
    const latest = await tx
      .selectDistinctOn([workItems.id], {
        id: workItems.id,
        type: workItems.type,
        status: workItems.status,
        engagement: engagements.code,
        title: titleOf,
        updatedAt: workItems.updatedAt,
        checked: isChecked,
      })
      .from(workItems)
      .innerJoin(engagements, eq(engagements.id, workItems.engagementId))
      .innerJoin(workItemRevisions, eq(workItemRevisions.workItemId, workItems.id))
      .orderBy(asc(workItems.id), desc(workItemRevisions.number));
    return latest
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map(({ status, checked, ...item }) => ({ ...item, state: stateOf(status, checked) }));
  });
}

export function readWorkItem(db: Database, junior: Person, id: string) {
  return asPerson(db, junior, async (tx) => {
    if (!z.uuid().safeParse(id).success) throw new AppError("work_item_not_found", 404);
    const [found] = await tx
      .select({ item: workItems, engagement: engagements.code, client: clients.code })
      .from(workItems)
      .innerJoin(engagements, eq(engagements.id, workItems.engagementId))
      .innerJoin(clients, eq(clients.id, engagements.clientId))
      .where(eq(workItems.id, id));
    if (!found) throw new AppError("work_item_not_found", 404);
    const current = await currentRevision(tx, id);
    // Written by this service only, always from checked content of the item's type.
    const sheet = current.content as WorkpaperContent | null;
    const work =
      found.item.type === "email"
        ? { type: "email" as const, content: current.content as EmailContent | null }
        : {
            ...{ type: "workpaper" as const, ...shownSheet(sheet) },
            ...(sheet?.layout ? { notApplying: await rulesNotApplying(tx, junior, sheet) } : {}),
          };
    return {
      id,
      ...work,
      state: stateOf(found.item.status, current.checked),
      engagement: { code: found.engagement, client: found.client },
      aiAssisted: found.item.aiAssisted,
      revision: current.number,
      updatedAt: found.item.updatedAt,
      submittedAt: found.item.submittedAt,
    };
  });
}

/** The engagements a work item can belong to, for the composer. */
export function listEngagements(db: Database, person: Person) {
  return asPerson(db, person, (tx) =>
    tx
      .select({ code: engagements.code, client: clients.code, clientName: clients.name })
      .from(engagements)
      .innerJoin(clients, eq(clients.id, engagements.clientId))
      .orderBy(asc(engagements.code)),
  );
}
