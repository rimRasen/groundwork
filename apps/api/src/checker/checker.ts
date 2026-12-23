/**
 * Runs an open check: which rules apply to the frozen revision, what each finds, and a
 * stored record of both. An opportunity is stored whether the junior got it right or not,
 * because rates are findings divided by opportunities (docs/design/playbook.md).
 *
 * Deterministic rules are run and stored first (M4.1). Then the model judges the others
 * (M4.4), outside any transaction, because an answer can take seconds.
 */
import {
  type EmailContent,
  type Problem,
  type Rule,
  ruleApplies,
  runRule,
  type Work,
  type WorkpaperContent,
} from "@groundwork/core";
import { and, eq, ne, sql } from "drizzle-orm";
import type { AiClient } from "../ai/client.js";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import {
  checks,
  clients,
  engagements,
  engagementWorkpapers,
  findings,
  firmStaff,
  opportunities,
  ruleVersions,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { latestVersions } from "../playbook/playbook.js";
import { judge } from "./judge.js";

type RuleVersion = { ruleId: string; versionId: string };
type ToJudge = RuleVersion & { rule: Rule; scored: boolean };
/** One time a rule applied. No findings means the junior followed it. */
type Result = RuleVersion & {
  findings: (Problem & { kind: "problem" | "question"; confidence?: number })[];
  lines?: { total: number; failed: number } | undefined;
};

/**
 * Ends as `done`, or as `failed` when not every rule could be checked. What was found is
 * kept either way, and running a failed check again asks only about the rules that have no
 * result yet. A model that fails is logged, never thrown.
 */
export async function runCheck(
  db: Database,
  ai: AiClient,
  junior: Person,
  checkId: string,
): Promise<void> {
  try {
    const open = await asPerson(db, junior, (tx) => checkWithCode(tx, junior, checkId));
    // Already finished: running it again must not add anything.
    if (!open) return;
    const { results, complete } = await askModel(ai, open.toJudge, open.work, checkId);
    await asPerson(db, junior, async (tx) => {
      if (!(await lockUnfinished(tx, checkId))) return;
      await store(tx, junior, checkId, results);
      await finish(tx, checkId, complete ? "done" : "failed");
    });
  } catch (error) {
    await asPerson(db, junior, (tx) => finish(tx, checkId, "failed"));
    throw error;
  }
}

/** Runs and stores the deterministic rules. Returns what is left for the model. */
async function checkWithCode(
  tx: Transaction,
  junior: Person,
  checkId: string,
): Promise<{ work: Work; toJudge: ToJudge[] } | undefined> {
  if (!(await lockUnfinished(tx, checkId))) return undefined;
  await tx
    .update(checks)
    .set({ status: "running", finishedAt: null })
    .where(eq(checks.id, checkId));
  const work = await readWork(tx, junior, checkId);

  const stored = await rulesWithResult(tx, checkId);
  const results: Result[] = [];
  const toJudge: ToJudge[] = [];
  for (const { rule, enabled, scored, ruleId, versionId } of await latestVersions(
    tx,
    junior.organization.id,
  )) {
    if (!enabled || stored.has(ruleId)) continue;
    if (rule.check.type === "ai_judged") {
      if (ruleApplies(rule, work)) toJudge.push({ rule, scored, ruleId, versionId });
      continue;
    }
    const outcome = runRule(rule, work);
    if (outcome.kind !== "applied") continue;
    const findings = outcome.problems.map((problem) => ({ kind: "problem" as const, ...problem }));
    results.push({ ruleId, versionId, findings, lines: outcome.lines });
  }
  await store(tx, junior, checkId, results);
  return { work, toJudge };
}

/** Asks about every rule at the same time. One that fails doesn't stop the others. */
async function askModel(ai: AiClient, toJudge: ToJudge[], work: Work, checkId: string) {
  const results: Result[] = [];
  let complete = true;
  await Promise.all(
    toJudge.map(async ({ rule, scored, ruleId, versionId }) => {
      try {
        const judgment = await judge(ai, rule, work);
        if (judgment.kind === "followed") results.push({ ruleId, versionId, findings: [] });
        if (judgment.kind === "broken") {
          // Until the rule's accuracy is proven, the mentor asks and doesn't assert, however
          // sure the model says it is (docs/eval/targets.md).
          const kind = scored ? judgment.finding.kind : "question";
          results.push({ ruleId, versionId, findings: [{ ...judgment.finding, kind }] });
        }
        if (judgment.kind === "rejected") {
          complete = false;
          console.error(`check ${checkId}: ${rule.id} was not judged: no quote from the work`);
        }
      } catch (error) {
        complete = false;
        // Not the whole error: it can hold the request, and so the junior's work.
        const reason = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
        console.error(`check ${checkId}: ${rule.id} was not judged: ${reason}`);
      }
    }),
  );
  return { results, complete };
}

/** Adds the results of rules that have none yet. The check must be locked. */
async function store(tx: Transaction, junior: Person, checkId: string, results: Result[]) {
  const owner = { organizationId: junior.organization.id, juniorId: junior.user.id, checkId };
  const stored = await rulesWithResult(tx, checkId);
  for (const { ruleId, versionId: ruleVersionId, findings: found, lines } of results) {
    if (stored.has(ruleId)) continue;
    await tx.insert(opportunities).values({
      ...owner,
      ruleVersionId,
      linesTotal: lines?.total,
      linesFailed: lines?.failed,
    });
    for (const finding of found) {
      await tx.insert(findings).values({ ...owner, ruleVersionId, ...finding });
    }
  }
}

/** By rule and not by version: a rule may be edited before a failed check runs again. */
async function rulesWithResult(tx: Transaction, checkId: string): Promise<Set<string>> {
  const rows = await tx
    .select({ ruleId: ruleVersions.ruleId })
    .from(opportunities)
    .innerJoin(ruleVersions, eq(ruleVersions.id, opportunities.ruleVersionId))
    .where(eq(opportunities.checkId, checkId));
  return new Set(rows.map((row) => row.ruleId));
}

/** Locks the check, so that two runs can't store at the same time. False when it is done. */
async function lockUnfinished(tx: Transaction, checkId: string): Promise<boolean> {
  const [check] = await tx
    .select({ status: checks.status })
    .from(checks)
    .where(eq(checks.id, checkId))
    .for("update");
  return check !== undefined && check.status !== "done";
}

async function readWork(tx: Transaction, junior: Person, checkId: string): Promise<Work> {
  const [open] = await tx
    .select({
      type: workItems.type,
      content: workItemRevisions.content,
      engagementId: workItems.engagementId,
      auditReportSigned: sql<boolean>`coalesce(${engagements.auditReportSignedOn} <= current_date, false)`,
    })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .innerJoin(engagements, eq(engagements.id, workItems.engagementId))
    .where(eq(checks.id, checkId));
  if (!open) throw new Error(`check ${checkId} has no work`);
  return withContext(tx, junior, open);
}

type OpenCheck = Pick<typeof workItems.$inferSelect, "type" | "engagementId"> & {
  /** Written by the work item service only, so it fits the type. */
  content: unknown;
  auditReportSigned: boolean;
};

/** Adds what the checks need to know but the work itself doesn't say. */
async function withContext(tx: Transaction, junior: Person, open: OpenCheck): Promise<Work> {
  if (open.type === "email") {
    const content = open.content as EmailContent;
    return {
      type: "email",
      content,
      context: {
        sender: junior.user.name,
        recipientClient: await clientName(tx, content),
        auditReportSigned: open.auditReportSigned,
      },
    };
  }
  const index = await tx
    .select({ reference: engagementWorkpapers.reference })
    .from(engagementWorkpapers)
    .where(eq(engagementWorkpapers.engagementId, open.engagementId));
  const staff = await tx.select({ initials: firmStaff.initials }).from(firmStaff);
  return {
    type: "workpaper",
    content: open.content as WorkpaperContent,
    context: {
      engagementIndex: index.map((entry) => entry.reference),
      staffInitials: staff.map((person) => person.initials),
    },
  };
}

async function clientName(tx: Transaction, { to }: EmailContent): Promise<string | null> {
  if (to.type !== "client") return null;
  const [client] = await tx
    .select({ name: clients.name })
    .from(clients)
    .where(eq(clients.code, to.client));
  return client?.name ?? null;
}

function finish(tx: Transaction, checkId: string, status: "done" | "failed") {
  return tx
    .update(checks)
    .set({ status, finishedAt: sql`now()` })
    .where(and(eq(checks.id, checkId), ne(checks.status, "done")));
}
