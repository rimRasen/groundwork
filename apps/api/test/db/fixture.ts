/**
 * A small organization with one row in every table, plus a second organization, for the
 * database tests. Rows are inserted as the owner inside a transaction; `as` then switches
 * to the app role with a user and organization set, exactly like an API request.
 */
import { OUR_SETTINGS } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { createDatabase, type Database } from "../../src/db/client.js";
import * as s from "../../src/db/schema.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "../env.js";

export const ownerDb = createDatabase(testDatabaseOwnerUrl, { maxConnections: 1 });
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const appRole = new URL(testDatabaseUrl).username;
class Rollback extends Error {}

/** Runs `fn` in an owner transaction that is always rolled back. */
export async function inRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await ownerDb.db.transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

type Actor = { userId?: string; organizationId?: string; actor?: "system" };

/** Runs `fn` as the app role with this request context, then switches back to the owner. */
export async function as<T>(tx: Tx, actor: Actor, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`select set_config('app.user_id', ${actor.userId ?? ""}, true),
    set_config('app.organization_id', ${actor.organizationId ?? ""}, true),
    set_config('app.actor', ${actor.actor ?? ""}, true)`);
  await tx.execute(sql`set local role ${sql.identifier(appRole)}`);
  const result = await fn();
  await tx.execute(sql`reset role`);
  return result;
}

/** Like `as`, for a statement the database must refuse. Returns the database's message. */
export async function refused(tx: Tx, actor: Actor, fn: (inner: Tx) => Promise<unknown>) {
  try {
    await tx.transaction(async (inner) => {
      await as(inner, actor, () => fn(inner));
    });
  } catch (error) {
    const cause = (error as { cause?: unknown }).cause;
    return cause instanceof Error ? cause.message : String(error);
  }
  return undefined;
}

const one = <T>(rows: T[]): T => {
  const [row] = rows;
  if (!row) throw new Error("insert returned nothing");
  return row;
};

export async function seed(tx: Tx) {
  const org = one(
    await tx.insert(s.organizations).values({ name: "Firm A", slug: "test-firm-a" }).returning(),
  );
  const otherOrg = one(
    await tx.insert(s.organizations).values({ name: "Firm B", slug: "test-firm-b" }).returning(),
  );
  const person = async (name: string, organizationId: string, role: s.Role) => {
    const user = one(
      await tx
        .insert(s.users)
        .values({ name, email: `${name}@example.test` })
        .returning(),
    );
    await tx.insert(s.members).values({ organizationId, userId: user.id, role });
    return user.id;
  };
  const signIn = async (userId: string) => {
    await tx.insert(s.sessions).values({ userId, token: userId, expiresAt: new Date() });
    await tx.insert(s.accounts).values({ userId, accountId: userId, providerId: "credential" });
  };
  const people = {
    junior: await person("junior", org.id, "junior"),
    otherJunior: await person("other-junior", org.id, "junior"),
    manager: await person("manager", org.id, "manager"),
    otherManager: await person("other-manager", org.id, "manager"),
    admin: await person("admin", org.id, "admin"),
    outsider: await person("outsider", otherOrg.id, "admin"),
  };
  await signIn(people.junior);
  const organizationId = org.id;
  await tx
    .insert(s.passwordResets)
    .values({ organizationId, userId: people.junior, adminId: people.admin });
  const juniorId = people.junior;
  const mine = { organizationId, juniorId };

  await tx
    .insert(s.managerAssignments)
    .values({ organizationId, managerId: people.manager, juniorId });
  const client = one(
    await tx.insert(s.clients).values({ organizationId, code: "TWB", name: "Bakery" }).returning(),
  );
  const engagement = one(
    await tx
      .insert(s.engagements)
      .values({ organizationId, clientId: client.id, code: "TWB-FY26", periodEnd: "2026-12-31" })
      .returning(),
  );
  await tx
    .insert(s.engagementWorkpapers)
    .values({ organizationId, engagementId: engagement.id, reference: "C-1", title: "Cash" });
  await tx
    .insert(s.firmStaff)
    .values({ organizationId, name: "Junior", initials: "JJ", userId: juniorId });
  await tx.insert(s.sheetWords).values({
    ...{ organizationId, ...OUR_SETTINGS },
    ...{ changedBy: people.admin, changedAt: new Date() },
  });
  const document = one(
    await tx
      .insert(s.playbookDocuments)
      .values({ organizationId, key: "CCS", path: "data/firm/ccs.md", name: "Standard" })
      .returning(),
  );
  await tx.insert(s.playbookSections).values({
    organizationId,
    documentId: document.id,
    section: "3.1",
    title: "Drafts",
    text: "Mark drafts.",
  });
  const skill = one(
    await tx
      .insert(s.skills)
      .values({
        organizationId,
        key: "comm.disclaimers",
        area: "Communication",
        name: "Disclaimers",
        description: "Uses disclaimers",
      })
      .returning(),
  );
  const rule = one(
    await tx.insert(s.rules).values({ organizationId, key: "COMM-DIS-01" }).returning(),
  );
  const version = one(
    await tx
      .insert(s.ruleVersions)
      .values({
        organizationId,
        ruleId: rule.id,
        version: 1,
        skillId: skill.id,
        content: {} as never,
        createdBy: people.admin,
      })
      .returning(),
  );

  const workItem = one(
    await tx
      .insert(s.workItems)
      .values({ ...mine, engagementId: engagement.id, type: "email", aiAssisted: true })
      .returning(),
  );
  const revision = one(
    await tx
      .insert(s.workItemRevisions)
      .values({
        ...mine,
        workItemId: workItem.id,
        number: 1,
        content: { body: "secret draft" },
        isFirstDraft: true,
      })
      .returning(),
  );
  await tx
    .insert(s.selfReviews)
    .values({ ...mine, workItemId: workItem.id, looksClean: false, marks: [{ quote: "secret" }] });
  await tx.insert(s.lessHelp).values({
    ...{ ...mine, workItemId: workItem.id, skillId: skill.id, ruleIds: [rule.id] },
    ...{ step: 2, opportunities: 40, problems: 2 },
  });
  const check = one(
    await tx
      .insert(s.checks)
      .values({ ...mine, revisionId: revision.id, trigger: "check" })
      .returning(),
  );
  await tx
    .insert(s.sharedExamples)
    .values({ ...mine, workItemId: workItem.id, note: "secret note" });
  const about = { ...mine, checkId: check.id, ruleVersionId: version.id };
  await tx.insert(s.opportunities).values(about);
  const finding = one(
    await tx
      .insert(s.findings)
      .values({ ...about, kind: "problem", location: "email.body", quote: "secret" })
      .returning(),
  );
  const [missed, checkerExample] = [
    one(
      await tx
        .insert(s.missedProblems)
        .values({
          ...{ ...mine, reportedBy: people.manager, checkId: check.id, ruleId: rule.id },
          ...{ location: "email.body", span: { start: 0, end: 6 }, note: "secret report" },
          ...{ status: "example_added", decidedRuleId: rule.id, ruleVersionId: version.id },
          ...{ decidedBy: people.admin, decidedAt: new Date() },
        })
        .returning(),
    ),
    one(
      await tx
        .insert(s.checkerExamples)
        .values({
          ...{ organizationId, ruleVersionId: version.id, ruleApplied: true },
          ...{ work: {} as never, expected: { location: "email.body" } },
          createdBy: people.admin,
        })
        .returning(),
    ),
  ];
  const thread = one(
    await tx
      .insert(s.mentorThreads)
      .values({ ...mine, workItemId: workItem.id, ruleId: rule.id, ruleVersionId: version.id })
      .returning(),
  );
  await tx.insert(s.mentorMessages).values({
    ...mine,
    threadId: thread.id,
    author: "mentor",
    level: 1,
    source: "template",
    body: "secret hint",
  });
  const event = {
    ...mine,
    skillId: skill.id,
    ruleId: rule.id,
    ruleVersionId: version.id,
    workItemId: workItem.id,
    checkId: check.id,
    occurredAt: new Date(),
  };
  await tx.insert(s.evidenceEvents).values([
    { ...event, kind: "first_draft", result: "error" },
    { ...event, kind: "coaching", outcome: "short_on_time", threadId: thread.id },
  ]);
  await tx.insert(s.skillSnapshots).values({
    ...mine,
    skillId: skill.id,
    month: "2026-12-01",
    opportunities: 5,
    problems: 1,
    trend: "not_enough_evidence",
  });
  const report = one(
    await tx
      .insert(s.readinessReports)
      .values({
        ...mine,
        managerId: people.manager,
        periodStart: "2026-07-01",
        periodEnd: "2026-12-31",
        content: {},
      })
      .returning(),
  );
  // Nobody's hand writes this one: a trigger does when a manager deletes a draft.
  const draft = { periodStart: "2026-07-01", periodEnd: "2026-09-30" };
  await tx.insert(s.deletedDrafts).values({ ...mine, ...draft, deletedAt: new Date() });
  await tx.insert(s.viewLog).values([
    { ...mine, viewerId: people.manager, viewed: "report", reportId: report.id },
    { ...mine, viewerId: people.manager, viewed: "junior_page" },
  ]);
  await tx.insert(s.numberQuestions).values({
    ...mine,
    skillId: skill.id,
    ...{ periodStart: "2026-12-01", periodEnd: "2026-12-31", text: "Why so many?" },
    ...{ answer: "Let us look.", answeredBy: people.manager, answeredAt: new Date() },
  });

  // A finished review of an AI draft, with a mark and a problem that was missed.
  const draftReview = one(
    await tx
      .insert(s.draftReviews)
      .values({ ...mine, exerciseId: "XE01", type: "email", attempt: 1, draftVersion: "v1" })
      .returning(),
  );
  const ofReview = { ...mine, reviewId: draftReview.id };
  await tx.insert(s.draftReviewMarks).values({
    ...ofReview,
    location: "email.body",
    span: { start: 0, end: 4 },
    quote: "Dear",
    reason: "too formal",
    certainty: "not_sure",
    caught: [],
  });
  const draftProblem = one(
    await tx
      .insert(s.draftReviewProblems)
      .values({ ...ofReview, rule: "COMM-CONF-02", caught: false, level: 0 })
      .returning(),
  );
  await tx
    .update(s.draftReviews)
    .set({ decision: "send", finishedAt: new Date() })
    .where(eq(s.draftReviews.id, draftReview.id));

  return {
    ...{
      org,
      otherOrg,
      people,
      workItem,
      revision,
      check,
      finding,
      thread,
      version,
      event,
      report,
    },
    ...{ missed, checkerExample },
    ...{ draftReview, draftProblem },
  };
}

export type Seeded = Awaited<ReturnType<typeof seed>>;

/** Adds a dispute by the junior on the seeded finding. */
export const dispute = (tx: Tx, f: Seeded) =>
  tx.insert(s.disputes).values({
    organizationId: f.org.id,
    juniorId: f.people.junior,
    findingId: f.finding.id,
    reason: "secret reason",
    decidedBy: f.people.admin,
  });

/** The tables, in any schema, with a row that contains these words in any column. */
export async function tablesContaining(tx: Pick<Tx, "execute">, words: string): Promise<string[]> {
  const tables = await tx.execute<{ schema: string; name: string }>(sql`
    select n.nspname as schema, c.relname as name
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'm') and n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg_%'`);
  const found: string[] = [];
  for (const { schema, name } of tables) {
    const [row] = await tx.execute<{ found: boolean }>(sql`select exists (
      select 1 from ${sql.identifier(schema)}.${sql.identifier(name)} t
      where position(lower(${words}) in lower(t::text)) > 0) as found`);
    if (row?.found) found.push(`${schema}.${name}`);
  }
  return found.sort();
}
