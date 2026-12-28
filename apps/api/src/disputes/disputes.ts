/**
 * Disputes for the admin (M8.3, docs/design/api/reports-and-admin.md). The queue shows the
 * rule, the places where it was found and the text, never whose work it is or what the mentor
 * said. Row-level security and `app_disputed_work` allow an admin no more than that.
 *
 * Deciding changes the junior's conversation, evidence and month-end numbers, which no admin
 * can read, so it acts as the system.
 */
import type { EmailContent, Location, WorkpaperContent } from "@groundwork/core";
import { and, asc, desc, eq, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, asSystem } from "../db/request.js";
import {
  checks,
  disputes,
  findings,
  rules,
  ruleVersions,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { AppError } from "../errors.js";
import { correctFirstDraft } from "../evidence/evidence.js";
import { followDecision } from "../mentor/conversations.js";
import { sheetForOthers } from "../work/shown-sheet.js";

/** `expired`: nobody decided before the text was deleted, so nobody can any more. */
export const Queue = z.object({
  status: z.enum(["open", "decided", "expired"]).default("open"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  after: z.uuid().optional(),
});
export const Decision = z.object({ decision: z.enum(["upheld", "rejected"]) });
type Decided = z.infer<typeof Decision>["decision"];

type DisputedPlace = Pick<typeof findings.$inferSelect, "id" | "kind" | "span" | "quote"> & {
  location: Location;
};
/** The checked text. Null once it has been deleted, 90 days after the work was closed. */
type DisputedText =
  | { type: "email"; content: EmailContent | null }
  | ({ type: "workpaper" } & ReturnType<typeof sheetForOthers>);

const disputedText = (type: DisputedText["type"], content: unknown): DisputedText =>
  type === "email"
    ? { type, content: content as EmailContent | null }
    : { type, ...sheetForOthers(content as WorkpaperContent | null) };

const work = sql<{ content: unknown; places: DisputedPlace[] }>`(
  select to_jsonb(w) from app_disputed_work(${disputes.id}) w)`;
const isTextGone = sql`(select w.content is null from app_disputed_work(${disputes.id}) w)`;
const WHICH: Record<z.infer<typeof Queue>["status"], SQL | undefined> = {
  open: and(eq(disputes.status, "open"), sql`not ${isTextGone}`),
  expired: and(eq(disputes.status, "open"), isTextGone),
  decided: ne(disputes.status, "open"),
};

/** Those that wait: the oldest first, because their text is deleted first. The others: the
 * newest first. `after` is the last dispute of the page before. */
export function listDisputes(
  db: Database,
  admin: Person,
  { status, limit, after }: z.infer<typeof Queue>,
) {
  const isWaiting = status === "open";
  const [order, isLater] = isWaiting ? [asc, sql`>`] : [desc, sql`<`];
  return asPerson(db, admin, async (tx) => {
    const rows = await tx
      .select({
        id: disputes.id,
        status: disputes.status,
        /** A day in UTC. The moment would say more about who it was than an admin needs. */
        disputedOn: sql<string>`to_char(${disputes.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`,
        reason: disputes.reason,
        key: rules.key,
        version: ruleVersions.version,
        rule: ruleVersions.content,
        newestVersion: sql<number>`(select max(v.version) from rule_versions v
          where v.rule_id = ${rules.id})`,
        work,
      })
      .from(disputes)
      .innerJoin(findings, eq(findings.id, disputes.findingId))
      .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
      .innerJoin(rules, eq(rules.id, ruleVersions.ruleId))
      .where(
        and(
          WHICH[status],
          after === undefined
            ? undefined
            : sql`(${disputes.createdAt}, ${disputes.id}) ${isLater}
              (select d.created_at, d.id from disputes d where d.id = ${after})`,
        ),
      )
      .orderBy(order(disputes.createdAt), order(disputes.id))
      .limit(limit + 1);
    const items = rows
      .slice(0, limit)
      .map(({ key, version, newestVersion, rule, work, ...row }) => ({
        ...row,
        status: status === "expired" ? ("expired" as const) : row.status,
        rule: { id: key, version, newestVersion, rule },
        places: work.places,
        // Written by the work item service only, so it fits the kind of work the rule is for.
        ...disputedText(rule.applies_to, work.content),
      }));
    return { items, next: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
  });
}

/**
 * Upheld: the junior was right. The first draft counts as correct, in the live numbers and in
 * those of its month (D-024), and the conversation is over. Rejected: the conversation goes on
 * where it stopped. All of it happens, or none.
 *
 * A decision is final. Of two at the same moment the first one counts: both wait for the work
 * item, and only an open dispute can be decided.
 */
export function decideDispute(db: Database, admin: Person, id: string, decision: Decided) {
  return asSystem(db, admin.organization.id, async (tx) => {
    const [about] = z.uuid().safeParse(id).success
      ? await tx
          .select({
            workItemId: workItems.id,
            ruleId: ruleVersions.ruleId,
            content: workItemRevisions.content,
          })
          .from(disputes)
          .innerJoin(findings, eq(findings.id, disputes.findingId))
          .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
          .innerJoin(checks, eq(checks.id, findings.checkId))
          .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
          .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
          .where(eq(disputes.id, id))
          .for("update", { of: workItems })
      : [];
    if (!about) throw new AppError("dispute_not_found", 404);
    const [decided] = await tx
      .update(disputes)
      .set({ status: decision, decidedBy: admin.user.id, decidedAt: sql`now()` })
      .where(and(eq(disputes.id, id), eq(disputes.status, "open")))
      .returning({ id: disputes.id });
    if (!decided) throw new AppError("already_decided", 409);
    // Nobody can read any more what it was about, so nobody can judge it.
    if (about.content === null) throw new AppError("dispute_expired", 409);
    if (decision === "upheld") await correctFirstDraft(tx, id);
    await followDecision(tx, about, decision);
    return { id, status: decision };
  });
}
