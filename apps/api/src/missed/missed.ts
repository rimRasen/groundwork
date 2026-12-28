/**
 * Problems the checker missed (M8.4, docs/design/api/reports-and-admin.md). Whoever may read a
 * piece of work can report one after a check: the junior, or their manager for work the junior
 * shares. Row-level security decides who may (`app_may_report_missed`).
 *
 * A report is about the checker. It is never evidence: nothing here reads or changes findings,
 * conversations, events or months. The junior sees every report about their work. A manager
 * gets no answer but "sent", because what became of it would say something about the junior.
 */
import {
  type EmailContent,
  type Location,
  valuesOf,
  type Work,
  type WorkpaperContent,
} from "@groundwork/core";
import { and, asc, desc, eq, lte, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, asSystem, type Transaction } from "../db/request.js";
import {
  checkerExamples,
  checks,
  clients,
  engagements,
  missedProblems,
  opportunities,
  rules,
  ruleVersions,
  users,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { AppError } from "../errors.js";
import { latestVersions } from "../playbook/playbook.js";
import { storedSettings } from "../sheets/sheet-words.js";
import { sheetForOthers } from "../work/shown-sheet.js";
import { containsName, copiedFrom, textsIn } from "./copied.js";
import {
  EmailExample,
  type Example,
  emailExample,
  tryChecker,
  type WorkpaperExample,
  workpaperExample,
} from "./example.js";
import { findPlace, Place } from "./place.js";

// --- Reporting ---------------------------------------------------------------------------

export const NewReport = z.object({
  /** The rule's id, if the reporter knows it. */
  rule: z.string().nullable(),
  place: Place,
  note: z.string().trim().min(1).max(1_000),
});
type NewReport = z.infer<typeof NewReport>;
/** The junior says which text they mean: it may have changed since it was checked. */
export const NewOwnReport = NewReport.extend({ revision: z.int().min(1) });

const invalid = (...fields: string[]) => new AppError("invalid_input", 422, undefined, { fields });

type Checked = { checkId: string; juniorId: string; type: Work["type"]; content: unknown };

/** The insert answers nothing, because a manager can't read what they have written. */
async function store(tx: Transaction, person: Person, about: Checked, report: NewReport) {
  const place = report.place && findPlace(about.type, about.content, report.place);
  if (place === undefined) throw invalid("place");
  let ruleId: string | undefined;
  if (report.rule !== null) {
    const [version] = await latestVersions(tx, person.organization.id, report.rule);
    if (version?.rule.applies_to !== about.type) throw invalid("rule");
    ruleId = version.ruleId;
  }
  await tx.insert(missedProblems).values({
    organizationId: person.organization.id,
    juniorId: about.juniorId,
    reportedBy: person.user.id,
    checkId: about.checkId,
    ruleId,
    location: place?.location,
    span: place?.span,
    note: report.note,
  });
  return { reported: true as const };
}

export function reportOwn(
  db: Database,
  junior: Person,
  workItemId: string,
  { revision, ...report }: z.infer<typeof NewOwnReport>,
) {
  return asPerson(db, junior, async (tx) => {
    // Row-level security hides everyone else's items.
    const [item] = z.uuid().safeParse(workItemId).success
      ? await tx.select().from(workItems).where(eq(workItems.id, workItemId))
      : [];
    if (!item) throw new AppError("work_item_not_found", 404);
    const [checked] = await tx
      .select({ checkId: checks.id, content: workItemRevisions.content })
      .from(checks)
      .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
      .where(
        and(
          eq(workItemRevisions.workItemId, item.id),
          eq(workItemRevisions.number, revision),
          eq(checks.status, "done"),
        ),
      )
      .orderBy(desc(checks.createdAt))
      .limit(1);
    if (!checked) throw new AppError("not_checked_yet", 404);
    if (checked.content === null) throw new AppError("text_cleared", 409);
    return store(tx, junior, { ...checked, type: item.type, juniorId: junior.user.id }, report);
  });
}

/** A manager's report about work that a junior shares with them. */
export function reportShared(db: Database, manager: Person, exampleId: string, report: NewReport) {
  return asPerson(db, manager, async (tx) => {
    const [shared] = z.uuid().safeParse(exampleId).success
      ? await tx.execute<{ check_id: string | null; junior_id: string }>(
          sql`select check_id, junior_id from app_shared_check(${exampleId}::uuid)`,
        )
      : [];
    const [example] = shared
      ? await tx.execute<{ type: Work["type"]; content: unknown }>(
          sql`select type, content from app_shared_examples(${shared.junior_id}::uuid)
            where id = ${exampleId}`,
        )
      : [];
    if (!shared || !example) throw new AppError("example_not_found", 404);
    if (!shared.check_id) throw new AppError("not_checked_yet", 404);
    return store(
      tx,
      manager,
      { checkId: shared.check_id, juniorId: shared.junior_id, ...example },
      report,
    );
  });
}

const isTextGone = sql<boolean>`${workItemRevisions.content} is null`;
/** A day in UTC, as in the dispute queue. */
const reportedOn = sql<string>`to_char(${missedProblems.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;

/** For the junior: everything anyone reported about this work, their manager included. */
export function listReportsAbout(db: Database, junior: Person, workItemId: string) {
  return asPerson(db, junior, async (tx) => {
    if (!z.uuid().safeParse(workItemId).success) throw new AppError("work_item_not_found", 404);
    const [item] = await tx
      .select({ type: workItems.type })
      .from(workItems)
      .where(eq(workItems.id, workItemId));
    if (!item) throw new AppError("work_item_not_found", 404);
    const rows = await tx
      .select({
        id: missedProblems.id,
        reporterId: missedProblems.reportedBy,
        reporter: users.name,
        reportedOn,
        rule: rules.key,
        location: missedProblems.location,
        span: missedProblems.span,
        note: missedProblems.note,
        status: missedProblems.status,
        content: workItemRevisions.content,
      })
      .from(missedProblems)
      .innerJoin(checks, eq(checks.id, missedProblems.checkId))
      .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
      .leftJoin(users, eq(users.id, missedProblems.reportedBy))
      .leftJoin(rules, eq(rules.id, missedProblems.ruleId))
      .where(eq(workItemRevisions.workItemId, workItemId))
      .orderBy(desc(missedProblems.createdAt), desc(missedProblems.id));
    return {
      reports: rows.map(({ content, status, reporterId, reporter, ...row }) => ({
        ...row,
        isMine: reporterId === junior.user.id,
        /** Null once that person's account was deleted. */
        reporter,
        /** The marked words, from the text itself: a report doesn't keep them. */
        quote: wordsAt(item.type, content, row),
        status: publicStatus(status, content === null),
      })),
    };
  });
}

/** What the report led to is about the playbook. The junior learns whether it was accepted. */
function publicStatus(status: typeof missedProblems.$inferSelect.status, isGone: boolean) {
  if (status === "open") return isGone ? ("expired" as const) : ("open" as const);
  return status === "rejected" ? ("rejected" as const) : ("accepted" as const);
}

type StoredPlace = Pick<typeof missedProblems.$inferSelect, "location" | "span">;
function wordsAt(type: Work["type"], content: unknown, { location, span }: StoredPlace) {
  if (type !== "email" || !content || !span || !("start" in span)) return null;
  const { subject, body } = content as EmailContent;
  return (location === "email.subject" ? subject : body).slice(span.start, span.end);
}

// --- The admin's queue -------------------------------------------------------------------

type MissedWork =
  | { type: "email"; content: EmailContent | null }
  | { type: "workpaper"; content: WorkpaperContent | null };
/** As it goes out: a sheet that isn't in our template under another name. */
type ShownWork =
  | { type: "email"; content: EmailContent | null }
  | ({ type: "workpaper" } & ReturnType<typeof sheetForOthers>);
const shown = (work: MissedWork): ShownWork =>
  work.type === "email" ? work : { type: work.type, ...sheetForOthers(work.content) };
const work = sql<MissedWork>`(
  select to_jsonb(w) from app_missed_work(${missedProblems.id}) w)`;
const isGone = sql`(select w.content is null from app_missed_work(${missedProblems.id}) w)`;
const isOpen = eq(missedProblems.status, "open");
const WHICH: Record<"open" | "decided" | "expired", SQL | undefined> = {
  open: and(isOpen, sql`not ${isGone}`),
  expired: and(isOpen, isGone),
  decided: ne(missedProblems.status, "open"),
};

/** Like the disputes: those that wait come oldest first, the others newest first. Nothing in
 * it says whose work it is or who reported it. */
export function listMissed(
  db: Database,
  admin: Person,
  {
    status,
    limit,
    after,
  }: { status: keyof typeof WHICH; limit: number; after?: string | undefined },
) {
  const [order, isLater] = status === "open" ? [asc, sql`>`] : [desc, sql`<`];
  return asPerson(db, admin, async (tx) => {
    const rows = await tx
      .select({
        id: missedProblems.id,
        status: missedProblems.status,
        reportedOn,
        note: missedProblems.note,
        location: missedProblems.location,
        span: missedProblems.span,
        rule: rules.key,
        decidedRule: sql<string | null>`(select r.key from rules r
          where r.id = ${missedProblems.decidedRuleId})`,
        neededRule: missedProblems.neededRule,
        work,
      })
      .from(missedProblems)
      .leftJoin(rules, eq(rules.id, missedProblems.ruleId))
      .where(
        and(
          WHICH[status],
          after === undefined
            ? undefined
            : sql`(${missedProblems.createdAt}, ${missedProblems.id}) ${isLater}
              (select p.created_at, p.id from missed_problems p where p.id = ${after})`,
        ),
      )
      .orderBy(order(missedProblems.createdAt), order(missedProblems.id))
      .limit(limit + 1);
    const items = rows.slice(0, limit).map(({ work, ...row }) => ({
      ...row,
      location: row.location as Location | null,
      status: status === "expired" ? ("expired" as const) : row.status,
      ...shown(work),
    }));
    return { items, next: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
  });
}

// --- Deciding ----------------------------------------------------------------------------

export const Decision = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("rejected") }),
  z.object({ decision: z.literal("rule_needed"), neededRule: z.string().trim().min(1).max(500) }),
  z.object({ decision: z.literal("found_now"), rule: z.string() }),
  z.object({ decision: z.literal("accepted"), rule: z.string(), example: EmailExample }),
]);
type Decision = z.infer<typeof Decision>;
type DecisionOnWorkpaper = { rule: string; content: WorkpaperContent } & WorkpaperExample;

export async function decideMissed(
  db: Database,
  ai: AiClient,
  admin: Person,
  id: string,
  decision: Decision,
) {
  if (decision.decision === "accepted") {
    const { rule, example } = decision;
    return addExample(db, ai, admin, id, rule, "email", (one) => emailExample(example, one));
  }
  return asSystem(db, admin.organization.id, async (tx) => {
    const about = await lockOpen(tx, id);
    if (decision.decision === "rejected") return decide(tx, admin, id, { status: "rejected" });
    if (decision.decision === "rule_needed") {
      const { neededRule } = decision;
      await refuseCopies(tx, admin, about, [neededRule]);
      return decide(tx, admin, id, { status: "rule_needed", neededRule });
    }
    const { ruleId } = await ruleFor(tx, admin, about, decision.rule);
    return decide(tx, admin, id, {
      ...{ status: "found_now", decidedRuleId: ruleId },
      ruleVersionId: await versionInCheck(tx, about.checkId, ruleId),
    });
  });
}

/** The same with an uploaded sheet as the example. */
export async function decideMissedWorkpaper(
  db: Database,
  ai: AiClient,
  admin: Person,
  id: string,
  { rule, content, ...input }: DecisionOnWorkpaper,
) {
  const settings = await asPerson(db, admin, (tx) => storedSettings(tx, admin.organization.id));
  const firm = settings && { required: settings.required, marks: settings.marks };
  return addExample(db, ai, admin, id, rule, "workpaper", (one) =>
    workpaperExample(content, input, one, firm),
  );
}

/**
 * Accepts a report with a fictional example, if the current checker fails that example. If it
 * finds the problem, nothing is stored and the report stays open: the admin can come closer
 * to what was missed, or decide that the checker finds it by now.
 *
 * The model is asked between two transactions, because an answer can take seconds. The second
 * one stores the example and the decision together, and only if nobody has decided meanwhile.
 */
async function addExample(
  db: Database,
  ai: AiClient,
  admin: Person,
  id: string,
  rule: string,
  type: Work["type"],
  build: (rule: Awaited<ReturnType<typeof ruleFor>>["rule"]) => Example,
) {
  const { organization, user } = admin;
  const { example, version } = await asSystem(db, organization.id, async (tx) => {
    const about = await lockOpen(tx, id);
    // An example is of the same kind as the work.
    if (about.type !== type) throw invalid("example");
    const version = await ruleFor(tx, admin, about, rule);
    const example = build(version.rule);
    await refuseCopies(tx, admin, about, textsOf(example.work));
    return { example, version };
  });

  const { finds, ruleApplied } = await tryChecker(ai, version.rule, example);
  if (finds) throw new AppError("checker_finds_it", 409);

  return asSystem(db, organization.id, async (tx) => {
    const { checkId } = await lockOpen(tx, id);
    await tx.insert(checkerExamples).values({
      organizationId: organization.id,
      ruleVersionId: version.versionId,
      ...example,
      ruleApplied,
      createdBy: user.id,
    });
    const decided = await decide(tx, admin, id, {
      ...{ status: "example_added", decidedRuleId: version.ruleId },
      ruleVersionId: await versionInCheck(tx, checkId, version.ruleId),
    });
    return { ...decided, ruleApplied };
  });
}

/** What an admin made up: not where it stands in a sheet, nor the firm's own marks. */
function textsOf({ type, content, context }: Work): string[] {
  if (type === "email") return textsIn([content, context]);
  const { engagementIndex, staffInitials } = context;
  return textsIn([valuesOf(content), engagementIndex, staffInitials]);
}

/** The work a report is about, locked like in a dispute, if it can still be decided. */
async function lockOpen(tx: Transaction, id: string) {
  const [about] = z.uuid().safeParse(id).success
    ? await tx
        .select({
          checkId: missedProblems.checkId,
          type: workItems.type,
          engagement: engagements.code,
          client: clients.name,
          junior: users.name,
          content: workItemRevisions.content,
          isGone: isTextGone,
        })
        .from(missedProblems)
        .innerJoin(checks, eq(checks.id, missedProblems.checkId))
        .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
        .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
        .innerJoin(engagements, eq(engagements.id, workItems.engagementId))
        .innerJoin(clients, eq(clients.id, engagements.clientId))
        .innerJoin(users, eq(users.id, workItems.juniorId))
        .where(eq(missedProblems.id, id))
        .for("update", { of: workItems })
    : [];
  if (!about) throw new AppError("missed_problem_not_found", 404);
  // Asked after the lock: another admin may have decided while this one waited.
  const [open] = await tx
    .select({ id: missedProblems.id })
    .from(missedProblems)
    .where(and(eq(missedProblems.id, id), isOpen));
  if (!open) throw new AppError("already_decided", 409);
  // Nobody can read any more what it was about, so nobody can judge it.
  if (about.isGone) throw new AppError("missed_problem_expired", 409);
  return about;
}
type About = Awaited<ReturnType<typeof lockOpen>>;

/** Final, like a decision about a dispute. */
async function decide(
  tx: Transaction,
  admin: Person,
  id: string,
  decision: Partial<typeof missedProblems.$inferInsert> & {
    status: Exclude<typeof missedProblems.$inferSelect.status, "open">;
  },
) {
  await tx
    .update(missedProblems)
    .set({ ...decision, decidedBy: admin.user.id, decidedAt: sql`now()` })
    .where(and(eq(missedProblems.id, id), isOpen));
  return { id, status: decision.status };
}

/** The newest version of the rule the admin chose. A rule that is off can miss things too. */
async function ruleFor(tx: Transaction, admin: Person, { type }: About, key: string) {
  const [version] = await latestVersions(tx, admin.organization.id, key);
  if (version?.rule.applies_to !== type) throw invalid("rule");
  return version;
}

/** The version that missed it, so that rule health counts it for the right one: the one whose
 * result the check has, or else the newest there was. None if the rule is younger. */
async function versionInCheck(tx: Transaction, checkId: string, ruleId: string) {
  const [used] = await tx
    .select({ id: ruleVersions.id })
    .from(opportunities)
    .innerJoin(ruleVersions, eq(ruleVersions.id, opportunities.ruleVersionId))
    .where(and(eq(opportunities.checkId, checkId), eq(ruleVersions.ruleId, ruleId)));
  if (used) return used.id;
  const startedAt = tx
    .select({ startedAt: checks.startedAt })
    .from(checks)
    .where(eq(checks.id, checkId));
  const [newest] = await tx
    .select({ id: ruleVersions.id })
    .from(ruleVersions)
    .where(and(eq(ruleVersions.ruleId, ruleId), lte(ruleVersions.createdAt, startedAt)))
    .orderBy(desc(ruleVersions.version))
    .limit(1);
  return newest?.id ?? null;
}

/** What an admin writes stays when the work is gone, so it may not repeat it (copied.ts). */
async function refuseCopies(tx: Transaction, admin: Person, about: About, texts: string[]) {
  const { content, engagement, client, junior } = about;
  const work = textsIn(about.type === "email" ? content : valuesOf(content as WorkpaperContent));
  const recipient =
    about.type === "email"
      ? (content as EmailContent).to.name
      : (content as WorkpaperContent).header.client;
  // Only a name that the admin can read in the work anyway: a refusal must not give it away.
  const signed = work.some((text) => containsName(text, junior)) ? [junior] : [];
  const playbook = await latestVersions(tx, admin.organization.id);
  const repeated = copiedFrom({
    example: texts,
    work,
    names: [recipient, client, engagement, ...signed],
    playbook: playbook.flatMap(({ rule }) => textsIn(rule)),
  });
  if (repeated.length > 0) {
    throw new AppError("copied_from_work", 422, undefined, { repeated });
  }
}
