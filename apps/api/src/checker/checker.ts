/**
 * Runs an open check: which rules apply to the frozen revision, what each finds, and a
 * stored record of both. An opportunity is stored whether the junior got it right or not,
 * because rates are findings divided by opportunities (docs/design/playbook.md).
 *
 * Deterministic rules are run and stored first (M4.1). Then the model judges the others
 * (M4.4), outside any transaction, because an answer can take seconds. The API answers in
 * between (M4.5).
 */
import {
  type EmailContent,
  lacksItsPart,
  type Problem,
  partsOfRule,
  type Rule,
  ruleApplies,
  runRule,
  type Work,
  type WorkpaperContent,
} from "@groundwork/core";
import { and, eq, ne, type SQL, sql } from "drizzle-orm";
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
import { reasonOf } from "../errors.js";
import { recordFirstDraft } from "../evidence/evidence.js";
import { followCheck } from "../mentor/conversations.js";
import { latestVersions } from "../playbook/playbook.js";
import { storedSettings } from "../sheets/sheet-words.js";
import { judge } from "./judge.js";

/** `scored` as it was when the run began: later changes are for later checks (D-019). */
type RuleVersion = { ruleId: string; versionId: string; scored: boolean };
type ToJudge = RuleVersion & { rule: Rule };
/** One time a rule applied. No findings means the junior followed it. */
type Result = RuleVersion & {
  findings: (Problem & { kind: "problem" | "question"; confidence?: number })[];
  lines?: { total: number; failed: number } | undefined;
};

/**
 * How long the model may take for all rules together, second questions included. What has no
 * answer by then counts as not checked. It must stay well under the time after which a
 * running check counts as failed (check-view.ts), so that a healthy one never does.
 */
export const JUDGING_LIMIT_MS = 90_000;

/**
 * Runs and stores the deterministic rules. If the model is needed, returns the function that
 * asks it and finishes the check.
 *
 * Ends as `done`, or as `failed` when not every rule could be checked. What was found is
 * kept either way, and running a failed check again asks only about the rules that have no
 * result yet. What goes wrong is logged, never thrown, unless the database is away.
 */
export async function beginCheck(
  db: Database,
  ai: AiClient,
  junior: Person,
  checkId: string,
): Promise<((signal: AbortSignal) => Promise<void>) | undefined> {
  const giveUp = async (error: unknown, startedAt?: Date) => {
    console.error(`check ${checkId} failed: ${reasonOf(error)}`);
    await asPerson(db, junior, (tx) => fail(tx, checkId, startedAt));
  };
  let left: Left | undefined;
  try {
    left = await asPerson(db, junior, (tx) => checkWithCode(tx, junior, checkId));
  } catch (error) {
    await giveUp(error);
  }
  if (!left) return undefined;
  const { toJudge, work, startedAt } = left;

  return async (signal) => {
    try {
      const { results, complete } = await askModel(ai, toJudge, work, checkId, signal);
      await asPerson(db, junior, async (tx) => {
        if (!(await lockUnfinished(tx, checkId))) return;
        const judged = await store(tx, junior, checkId, results);
        await (complete ? succeed(tx, checkId) : fail(tx, checkId, startedAt));
        await followCheck(tx, junior, checkId, judged);
      });
    } catch (error) {
      await giveUp(error, startedAt);
    }
  };
}

/** Both parts in one go, for a caller that waits for the result. */
export async function runCheck(
  db: Database,
  ai: AiClient,
  junior: Person,
  checkId: string,
  signal = AbortSignal.timeout(JUDGING_LIMIT_MS),
): Promise<void> {
  const judgeRest = await beginCheck(db, ai, junior, checkId);
  await judgeRest?.(signal);
}

type Left = { work: Work; toJudge: ToJudge[]; startedAt: Date };

/** Runs and stores the deterministic rules. Returns what is left for the model, if any. */
async function checkWithCode(
  tx: Transaction,
  junior: Person,
  checkId: string,
): Promise<Left | undefined> {
  const check = await lockUnfinished(tx, checkId);
  // Already finished: running it again must not add anything.
  if (!check) return undefined;
  const work = await readWork(tx, junior, checkId);

  const stored = await rulesWithResult(tx, checkId);
  const results: Result[] = [];
  const toJudge: ToJudge[] = [];
  const latest = await latestVersions(tx, junior.organization.id);
  const inUse = latest.filter(({ enabled }) => enabled);
  for (const { rule, scored, ruleId, versionId } of inUse) {
    if (stored.has(ruleId)) continue;
    if (rule.check.type === "ai_judged") {
      if (ruleApplies(rule, work)) toJudge.push({ rule, scored, ruleId, versionId });
      else if (lacksItsPart(rule, work) && !isFoundByCode(rule, inUse, work)) {
        // Nobody has to judge that the part isn't there.
        const findings = [{ kind: "problem" as const, location: rule.location }];
        results.push({ ruleId, versionId, scored, findings });
      }
      continue;
    }
    const outcome = runRule(rule, work);
    if (outcome.kind !== "applied") continue;
    const findings = outcome.problems.map((problem) => ({ kind: "problem" as const, ...problem }));
    results.push({ ruleId, versionId, scored, findings, lines: outcome.lines });
  }
  const checked = await store(tx, junior, checkId, results);
  if (toJudge.length === 0) await succeed(tx, checkId);
  await followCheck(tx, junior, checkId, checked);
  if (toJudge.length === 0) return undefined;
  return { work, toJudge, startedAt: check.startedAt };
}

/** A part that is missing is one mistake, so only one rule speaks about it: the one that code
 * checks, if there is one. */
function isFoundByCode(rule: Rule, inUse: { rule: Rule }[], work: Work): boolean {
  const { about } = partsOfRule(rule, work);
  return inUse.some(
    ({ rule: other }) =>
      other.check.type === "deterministic" &&
      other.applies_to === rule.applies_to &&
      lacksItsPart(other, work) &&
      partsOfRule(other, work).about.some((part) => about.includes(part)),
  );
}

/** Asks about every rule at the same time. One that fails doesn't stop the others. */
async function askModel(
  ai: AiClient,
  toJudge: ToJudge[],
  work: Work,
  checkId: string,
  signal: AbortSignal,
) {
  const results: Result[] = [];
  let complete = true;
  await Promise.all(
    toJudge.map(async ({ rule, scored, ruleId, versionId }) => {
      try {
        const judgment = await judge(ai, rule, work, signal);
        if (judgment.kind === "followed") {
          results.push({ ruleId, versionId, scored, findings: [] });
        }
        if (judgment.kind === "broken") {
          // Until the rule's accuracy is proven, the mentor asks and doesn't assert, however
          // sure the model says it is (docs/eval/targets.md).
          const kind = scored ? judgment.finding.kind : "question";
          const finding = { ...judgment.finding, kind };
          results.push({ ruleId, versionId, scored, findings: [finding] });
        }
        if (judgment.kind === "rejected") {
          complete = false;
          console.error(`check ${checkId}: ${rule.id} was not judged: no quote from the work`);
        }
      } catch (error) {
        complete = false;
        // Not the whole error: it can hold the request, and so the junior's work.
        console.error(`check ${checkId}: ${rule.id} was not judged: ${reasonOf(error)}`);
      }
    }),
  );
  return { results, complete };
}

/** Adds the results of rules that have none yet, with their evidence if this is the first
 * check, and returns those rules. The check must be locked. */
async function store(
  tx: Transaction,
  junior: Person,
  checkId: string,
  results: Result[],
): Promise<Set<string>> {
  const owner = { organizationId: junior.organization.id, juniorId: junior.user.id, checkId };
  const stored = await rulesWithResult(tx, checkId);
  const added = results.filter(({ ruleId }) => !stored.has(ruleId));
  for (const { versionId: ruleVersionId, findings: found, lines } of added) {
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
  await recordFirstDraft(tx, owner, checkId, added);
  return new Set(added.map(({ ruleId }) => ruleId));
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

/** Locks the check, so that two runs can't store at the same time. Undefined when it is done,
 * or deleted with the junior's account. The item comes first, as everywhere: storing also
 * changes its conversations. */
async function lockUnfinished(tx: Transaction, checkId: string) {
  await tx
    .select({ id: workItems.id })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(eq(checks.id, checkId))
    .for("update", { of: workItems });
  const [check] = await tx
    .select({ status: checks.status, startedAt: checks.startedAt })
    .from(checks)
    .where(eq(checks.id, checkId))
    .for("update");
  return check?.status === "done" ? undefined : check;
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
  const settings = await storedSettings(tx, junior.organization.id);
  return {
    type: "workpaper",
    content: open.content as WorkpaperContent,
    context: {
      engagementIndex: index.map((entry) => entry.reference),
      staffInitials: staff.map((person) => person.initials),
      ...(settings ? { firm: { required: settings.required, marks: settings.marks } } : {}),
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

/** Also when a later run is still busy: every rule has been handled, so nothing is missing. */
const succeed = (tx: Transaction, checkId: string) => finish(tx, checkId, "done");

/** A run that took too long and was started again must not end the later run: that one has
 * its own start. Only a run that got nowhere doesn't know its start. */
const fail = (tx: Transaction, checkId: string, startedAt?: Date) =>
  finish(tx, checkId, "failed", startedAt && startedAtIs(startedAt));

/** JavaScript keeps milliseconds, the database microseconds. */
const startedAtIs = (date: Date) =>
  sql`date_trunc('milliseconds', ${checks.startedAt}) = ${date.toISOString()}::timestamptz`;

function finish(tx: Transaction, checkId: string, status: "done" | "failed", only?: SQL) {
  return tx
    .update(checks)
    .set({ status, finishedAt: sql`now()` })
    .where(and(eq(checks.id, checkId), ne(checks.status, "done"), only));
}
