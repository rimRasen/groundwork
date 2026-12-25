/**
 * Work a junior chooses to show their managers (M7.1). Only submitted work: that version
 * can't change any more. What a manager gets of it is decided by `app_shared_examples()` in
 * the database. Sharing isn't activity, so it doesn't keep the text any longer, and when the
 * text is cleared the example goes too (retention.ts).
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson } from "../db/request.js";
import { sharedExamples, workItemRevisions, workItems } from "../db/schema.js";
import { AppError } from "../errors.js";
import { titleOf } from "./work-items.js";

export const NewSharedExample = z.object({
  workItemId: z.string(),
  /** Why they chose it. May be empty. */
  note: z.string().trim().max(1_000),
});
export type NewSharedExample = z.infer<typeof NewSharedExample>;

export function shareExample(db: Database, junior: Person, { workItemId, note }: NewSharedExample) {
  return asPerson(db, junior, async (tx) => {
    // Row-level security hides everyone else's items.
    const [item] = z.uuid().safeParse(workItemId).success
      ? await tx.select().from(workItems).where(eq(workItems.id, workItemId))
      : [];
    if (!item) throw new AppError("work_item_not_found", 404);
    if (!item.submittedAt) throw new AppError("not_submitted", 409);
    if (item.textClearedAt) throw new AppError("text_cleared", 409);
    const [shared] = await tx
      .insert(sharedExamples)
      .values({
        organizationId: junior.organization.id,
        juniorId: junior.user.id,
        workItemId: item.id,
        note,
      })
      .onConflictDoNothing()
      .returning({ id: sharedExamples.id });
    if (!shared) throw new AppError("already_shared", 409);
    return shared;
  });
}

/** The junior's own list, newest first. */
export function listSharedExamples(db: Database, junior: Person) {
  return asPerson(db, junior, (tx) =>
    tx
      .select({
        id: sharedExamples.id,
        workItemId: sharedExamples.workItemId,
        type: workItems.type,
        title: titleOf,
        note: sharedExamples.note,
        /** Problems a manager reported that the check had missed (M8.4). */
        reports: sql<number>`(select count(*)::int from missed_problems p
          join checks c on c.id = p.check_id
          join work_item_revisions r on r.id = c.revision_id
          where r.work_item_id = ${workItems.id} and p.reported_by is distinct from p.junior_id)`,
        sharedAt: sharedExamples.createdAt,
      })
      .from(sharedExamples)
      .innerJoin(workItems, eq(workItems.id, sharedExamples.workItemId))
      .innerJoin(
        workItemRevisions,
        and(
          eq(workItemRevisions.workItemId, workItems.id),
          eq(
            workItemRevisions.number,
            sql`(select max(n.number) from work_item_revisions n where n.work_item_id = work_items.id)`,
          ),
        ),
      )
      .orderBy(desc(sharedExamples.createdAt), asc(sharedExamples.id)),
  );
}

/** The manager stops seeing it at once, and the note is gone. */
export function unshareExample(db: Database, junior: Person, id: string) {
  return asPerson(db, junior, async (tx) => {
    const deleted = z.uuid().safeParse(id).success
      ? await tx.delete(sharedExamples).where(eq(sharedExamples.id, id)).returning()
      : [];
    if (deleted.length === 0) throw new AppError("example_not_found", 404);
  });
}
