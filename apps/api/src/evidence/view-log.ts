/**
 * Who opened a junior's page or a report about them (M7.7, D-013). An entry is written in
 * the transaction that reads the page, after everything on it was read: when the reading
 * fails there is no entry, and when the entry can't be written the manager gets no page.
 * Every opening is an entry. Only the list for the junior brings them together, by day.
 */
import { and, desc, eq, isNull, lt, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { readinessReports, users, viewLog } from "../db/schema.js";
import { AppError } from "../errors.js";

/** The page, or the report with this id. */
export async function logView(
  tx: Transaction,
  viewer: Person,
  juniorId: string,
  reportId?: string,
): Promise<void> {
  await tx.insert(viewLog).values({
    ...{ organizationId: viewer.organization.id, juniorId, viewerId: viewer.user.id },
    ...(reportId === undefined ? { viewed: "junior_page" } : { viewed: "report", reportId }),
  });
}

export const WhichViews = z.object({
  /** A report's id. Without it: who opened the junior's page. */
  report: z.string().optional(),
  /** `next` of the answer before. */
  before: z.iso.date().optional(),
});

/** So many days with an opening are in one answer. */
const DAYS = 10;

/** One line for each manager and day (in UTC), the newest days first. */
export function myViews(
  db: Database,
  junior: Person,
  { report, before }: z.infer<typeof WhichViews>,
) {
  const day = sql<string>`to_char(${viewLog.viewedAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  return asPerson(db, junior, async (tx) => {
    if (report !== undefined) {
      const isThis = eq(sql`${readinessReports.id}::text`, report);
      const found = await tx
        .select({ id: readinessReports.id })
        .from(readinessReports)
        .where(isThis);
      if (found.length === 0) throw new AppError("report_not_found", 404);
    }
    const which: (SQL | undefined)[] = [
      eq(viewLog.juniorId, junior.user.id),
      report === undefined ? isNull(viewLog.reportId) : eq(viewLog.reportId, report),
      before === undefined
        ? undefined
        : lt(viewLog.viewedAt, sql`${before}::date::timestamp at time zone 'UTC'`),
    ];
    // One more than fits says whether there is another part.
    const days = await tx
      .selectDistinct({ day })
      .from(viewLog)
      .where(and(...which))
      .orderBy(desc(day))
      .limit(DAYS + 1);
    const last = days.slice(0, DAYS).at(-1)?.day;
    if (last === undefined) return { views: [], next: null };
    const rows = await tx
      .selectDistinct({ day, id: viewLog.viewerId, name: users.name })
      .from(viewLog)
      .leftJoin(users, eq(users.id, viewLog.viewerId))
      .where(and(...which, sql`${viewLog.viewedAt} >= ${last}::date::timestamp at time zone 'UTC'`))
      .orderBy(desc(day), users.name, viewLog.viewerId);
    return {
      views: rows.map(({ day, id, name }) => ({
        /** Null once their account is deleted. */
        viewer: id !== null && name !== null ? { id, name } : null,
        day,
      })),
      next: days.length > DAYS ? last : null,
    };
  });
}
