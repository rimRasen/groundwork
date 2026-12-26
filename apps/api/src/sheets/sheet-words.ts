/**
 * The firm's words for its workpapers (M17.5, docs/design/sheets.md). Every reading and every
 * check uses them, so a wrong one would do harm in the whole firm: only an admin changes them,
 * and never over a change of somebody else that they haven't seen.
 */
import { OUR_SETTINGS, type SheetSettings, SheetSettingsSchema } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { sheetWords, users } from "../db/schema.js";
import { AppError } from "../errors.js";

/** Undefined when the firm stored none: then our template counts. */
export async function storedSettings(
  tx: Transaction,
  organizationId: string,
): Promise<SheetSettings | undefined> {
  const [row] = await tx
    .select({ words: sheetWords.words, required: sheetWords.required, marks: sheetWords.marks })
    .from(sheetWords)
    .where(eq(sheetWords.organizationId, organizationId));
  return row;
}

export const settingsOf = async (tx: Transaction, organizationId: string) =>
  (await storedSettings(tx, organizationId)) ?? OUR_SETTINGS;

const versionOf = (date: Date | undefined) => date?.toISOString() ?? null;

export function readSheetWords(db: Database, admin: Person) {
  return asPerson(db, admin, async (tx) => {
    const [row] = await tx
      .select({ changedAt: sheetWords.changedAt, changedBy: users.name })
      .from(sheetWords)
      .leftJoin(users, eq(users.id, sheetWords.changedBy))
      .where(eq(sheetWords.organizationId, admin.organization.id));
    return {
      ...(await settingsOf(tx, admin.organization.id)),
      /** Null for both while the firm uses our template. */
      changedAt: versionOf(row?.changedAt),
      changedBy: row?.changedBy ?? null,
    };
  });
}

export const NewSheetWords = z.strictObject({
  settings: SheetSettingsSchema,
  /** The version this change is based on, as the last answer gave it. */
  changedAt: z.iso.datetime().nullable(),
});

export async function saveSheetWords(
  db: Database,
  admin: Person,
  { settings, changedAt }: z.infer<typeof NewSheetWords>,
) {
  await asPerson(db, admin, async (tx) => {
    const organizationId = admin.organization.id;
    const row = { ...settings, changedBy: admin.user.id, changedAt: now };
    if (changedAt === null) {
      const added = await tx
        .insert(sheetWords)
        .values({ organizationId, ...row })
        .onConflictDoNothing()
        .returning({ id: sheetWords.organizationId });
      if (added.length === 0) throw new AppError("changed_elsewhere", 409);
      return;
    }
    const changed = await tx
      .update(sheetWords)
      .set(row)
      .where(sql`${sheetWords.changedAt} = ${changedAt}::timestamptz`)
      .returning({ id: sheetWords.organizationId });
    if (changed.length === 0) throw new AppError("changed_elsewhere", 409);
  });
  return readSheetWords(db, admin);
}

/** In milliseconds, as clients get it, and later than the version before. */
const now = sql`date_trunc('milliseconds', clock_timestamp()) + interval '1 millisecond'`;
