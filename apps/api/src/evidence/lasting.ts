/**
 * Does the coaching stick (M6.8)? Reads the evidence as one history per junior and rule. What
 * is made of it is in packages/core (`skills/lasting.ts`). For the junior about themselves,
 * and as the system for the evaluation report (apps/api/eval/coaching.ts). Never for a
 * manager or an admin, not even as a sum: how coaching went is the junior's (D-013).
 */
import { isDeepStrictEqual } from "node:util";
import {
  COACHED_OUTCOMES,
  type CoachedOutcome,
  type Counts,
  type Day,
  dayOf,
  lastingOf,
  type RuleHistory,
} from "@groundwork/core";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { evidenceEvents, rules, ruleVersions } from "../db/schema.js";
import { whatIsChecked } from "../playbook/playbook.js";
import { isScored } from "./progress.js";

export type StoredHistory = RuleHistory & { juniorId: string; ruleId: string };

/**
 * For each rule version, the oldest one that asked for the same. A rule whose requirement
 * changed is another rule here: breaking the new one doesn't repeat a problem with the old.
 */
async function readRequirements(tx: Transaction): Promise<Map<string, string>> {
  const versions = await tx
    .select({
      id: ruleVersions.id,
      ruleId: ruleVersions.ruleId,
      content: ruleVersions.content,
    })
    .from(ruleVersions)
    .orderBy(asc(ruleVersions.ruleId), asc(ruleVersions.version));
  const requirements = new Map<string, string>();
  for (const [i, { id, ruleId, content }] of versions.entries()) {
    const before = versions[i - 1];
    const isSame =
      before?.ruleId === ruleId &&
      isDeepStrictEqual(whatIsChecked(before.content), whatIsChecked(content));
    requirements.set(id, (isSame && requirements.get(before.id)) || id);
  }
  return requirements;
}

const isCoached = (outcome: string | null): outcome is CoachedOutcome =>
  COACHED_OUTCOMES.some((one) => one === outcome);

/**
 * The scored evidence of real work, of everybody that this transaction may read. Practice
 * (M6.5) isn't real work, and a disputed problem may not have been one.
 */
export async function readHistories(tx: Transaction): Promise<StoredHistory[]> {
  const requirements = await readRequirements(tx);
  const events = await tx
    .select({
      juniorId: evidenceEvents.juniorId,
      ruleId: rules.key,
      versionId: evidenceEvents.ruleVersionId,
      // An event without a work item stands for one of its own.
      work: sql<string>`coalesce(${evidenceEvents.workItemId}, ${evidenceEvents.id})::text`,
      kind: evidenceEvents.kind,
      result: evidenceEvents.result,
      outcome: evidenceEvents.outcome,
      at: evidenceEvents.occurredAt,
    })
    .from(evidenceEvents)
    .innerJoin(rules, eq(rules.id, evidenceEvents.ruleId))
    .where(isScored)
    .orderBy(asc(rules.key), asc(evidenceEvents.occurredAt), asc(evidenceEvents.id));
  const histories = new Map<string, StoredHistory>();
  for (const { juniorId, ruleId, versionId, work, kind, result, outcome, at } of events) {
    const key = `${juniorId}/${requirements.get(versionId)}`;
    const history = histories.get(key) ?? { juniorId, ruleId, coached: [], drafts: [] };
    histories.set(key, history);
    if (kind === "first_draft") history.drafts.push({ at, work, broken: result === "error" });
    if (kind === "coaching" && isCoached(outcome)) history.coached.push({ at, work, outcome });
  }
  return [...histories.values()];
}

/** How many a junior sees. */
const MOST = 3;

export type LastingRule = {
  rule: { id: string; title: string };
  /** When the last coaching on it ended, and its latest first draft since. Days in UTC. */
  since: Day;
  latest: Day;
  /** First drafts before the one with the last problem, and since the coaching. */
  before: Counts;
  after: Counts;
};

/**
 * The rules the junior has made stick, the ones with the most evidence first. A finding
 * doesn't tell which rule it is about before the last hint. This may name rules: it only has
 * those without a problem in any first draft for weeks.
 */
export function myLasting(db: Database, junior: Person): Promise<{ lasting: LastingRule[] }> {
  return asPerson(db, junior, async (tx) => {
    const found = (await readHistories(tx))
      .filter(({ juniorId }) => juniorId === junior.user.id)
      .flatMap((history) => {
        const lasting = lastingOf(history);
        return lasting ? [{ ruleId: history.ruleId, ...lasting }] : [];
      })
      .sort((a, b) => b.after.opportunities - a.after.opportunities)
      .slice(0, MOST);
    const titles = await readTitles(tx);
    return {
      lasting: found.map(({ ruleId, since, latest, before, after }) => ({
        rule: { id: ruleId, title: titles.get(ruleId) ?? ruleId },
        ...{ since: dayOf(since), latest: dayOf(latest), before, after },
      })),
    };
  });
}

/** The newest title of every rule. */
async function readTitles(tx: Transaction) {
  const rows = await tx
    .selectDistinctOn([rules.key], {
      key: rules.key,
      title: sql<string | null>`${ruleVersions.content} ->> 'title'`,
    })
    .from(rules)
    .innerJoin(ruleVersions, eq(ruleVersions.ruleId, rules.id))
    .orderBy(asc(rules.key), sql`${ruleVersions.version} desc`);
  return new Map(rows.map(({ key, title }) => [key, title]));
}

/** Coached problems that no number has, because their rule isn't scored yet or was unsure. */
export async function countUnscored(tx: Transaction): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(evidenceEvents)
    .where(and(eq(evidenceEvents.kind, "coaching"), eq(evidenceEvents.status, "not_scored")));
  return row?.count ?? 0;
}
