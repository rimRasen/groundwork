/**
 * An item's conversations, read together with the check they are seen from, and what the
 * junior gets of them (docs/design/api/conversations.md). Changing them: conversations.ts.
 */
import { type Location, SEVERITIES } from "@groundwork/core";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { byPlace } from "../checker/by-place.js";
import type { Transaction } from "../db/request.js";
import {
  checks,
  disputes,
  findings,
  mentorMessages,
  mentorThreads,
  opportunities,
  rules,
  ruleVersions,
  workItemRevisions,
} from "../db/schema.js";
import { heldBack, stepsByRule } from "../fading/less-help.js";
import { spottedRules } from "../self-review/self-review.js";
import { shownExample } from "./example.js";
import { type Level, nextLevel } from "./hints.js";

export type SeenFrom = {
  workItemId: string;
  checkId: string;
  status: string;
  trigger: "check" | "submit";
};
export type Thread = Awaited<ReturnType<typeof loadThreads>>[number];

export async function loadThreads(tx: Transaction, check: SeenFrom) {
  const rows = await tx
    .select({
      id: mentorThreads.id,
      juniorId: mentorThreads.juniorId,
      ruleId: mentorThreads.ruleId,
      ruleVersionId: mentorThreads.ruleVersionId,
      rule: ruleVersions.content,
      enabled: rules.enabled,
      state: mentorThreads.state,
      level: mentorThreads.level,
      outcome: mentorThreads.outcome,
      createdAt: mentorThreads.createdAt,
    })
    .from(mentorThreads)
    .innerJoin(ruleVersions, eq(ruleVersions.id, mentorThreads.ruleVersionId))
    .innerJoin(rules, eq(rules.id, mentorThreads.ruleId))
    .where(eq(mentorThreads.workItemId, check.workItemId));
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const messages = await tx
    .select({
      threadId: mentorMessages.threadId,
      id: mentorMessages.id,
      author: mentorMessages.author,
      level: mentorMessages.level,
      source: mentorMessages.source,
      text: mentorMessages.body,
      createdAt: mentorMessages.createdAt,
    })
    .from(mentorMessages)
    .where(inArray(mentorMessages.threadId, ids))
    .orderBy(asc(mentorMessages.createdAt), asc(mentorMessages.id));
  const found = await tx
    .select({
      id: findings.id,
      ruleId: ruleVersions.ruleId,
      checkId: findings.checkId,
      revisionId: checks.revisionId,
      kind: findings.kind,
      location: findings.location,
      span: findings.span,
      quote: findings.quote,
      dispute: disputes.status,
    })
    .from(findings)
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .leftJoin(disputes, eq(disputes.findingId, findings.id))
    .where(eq(workItemRevisions.workItemId, check.workItemId))
    .orderBy(desc(checks.createdAt));
  const results = await tx
    .select({ ruleId: ruleVersions.ruleId })
    .from(opportunities)
    .innerJoin(ruleVersions, eq(ruleVersions.id, opportunities.ruleVersionId))
    .where(eq(opportunities.checkId, check.checkId));
  const hasResult = new Set(results.map((result) => result.ruleId));
  const spotted = await spottedRules(tx, check.workItemId);
  const steps = await stepsByRule(tx, check.workItemId);
  const first = await firstMeetings(tx, check.workItemId);

  return rows.map(({ enabled, ...row }) => {
    const ofRule = found.filter((finding) => finding.ruleId === row.ruleId);
    // The places of the last check that found the problem: a newer one may still be busy.
    const newest = ofRule[0]?.checkId;
    const earlier = ofRule.find((finding) => finding.checkId !== newest)?.checkId;
    const placesIn = (checkId: string | undefined) =>
      ofRule
        .filter((finding) => finding.checkId === checkId)
        .sort(byPlace)
        .map((place) => ({ ...place, location: place.location as Location }));
    const places = placesIn(newest);
    const about = {
      messages: messages.filter((message) => message.threadId === row.id),
      /** Of the one finding that was disputed, which may be from an earlier check. */
      dispute: ofRule.find((finding) => finding.dispute)?.dispute ?? null,
      unsure: places.every((place) => place.kind === "question"),
      /** The junior had marked it before the first check. */
      spotted: spotted.has(row.ruleId),
    };
    return {
      ...row,
      ...about,
      level: row.level as Level,
      places,
      /** Where the check before that one found it. Empty if it was the first. */
      placesBefore: placesIn(earlier),
      /** The junior's first conversation about this rule. */
      isFirst: first.has(row.id),
      /** The check found the problem. */
      found: places[0]?.checkId === check.checkId,
      /** The rule was switched off, so the check didn't look at it. */
      isOff: !enabled && !hasResult.has(row.ruleId),
      /** The check has no result for the rule, and may still get one. */
      pending: !hasResult.has(row.ruleId) && check.status !== "done",
      /** The junior doesn't get to know of it, or only that it is there (M6.7). */
      heldBack: heldBack({ ...row, ...about }, steps.get(row.ruleId)),
    };
  });
}

/**
 * The item's conversations that are the junior's first about their rule (D-030): in no other
 * work had the mentor spoken about it before. Only the order in which the mentor first spoke
 * counts. So it stays true on a reload and when another conversation about the rule opens
 * later, one that never got a word (waiting, held back) doesn't count, and neither a decided
 * dispute nor cleared texts change it: the messages stay, without their words.
 */
async function firstMeetings(tx: Transaction, workItemId: string): Promise<Set<string>> {
  const rows = await tx.execute<{ id: string }>(sql`
    select t.id from mentor_threads t
    where t.work_item_id = ${workItemId} and not exists (
      select 1 from mentor_threads o
      join mentor_messages m on m.thread_id = o.id and m.author = 'mentor'
      where o.junior_id = t.junior_id and o.rule_id = t.rule_id and o.id <> t.id
        and m.created_at < coalesce(
          (select min(own.created_at) from mentor_messages own
            where own.thread_id = t.id and own.author = 'mentor'),
          'infinity'))`);
  return new Set(rows.map(({ id }) => id));
}

/** The junior may start with the worked example instead of the question. Only until they have
 * gone on: from then on it is an ordinary conversation. */
export const canStartWithExample = ({
  isFirst,
  state,
  level,
}: Pick<Thread, "isFirst" | "state" | "level">) => isFirst && state === "open" && level === 0;

/** The most severe first, then what the junior didn't spot, then in the order of the text
 * (docs/design/mentor-policy.md). */
export function byPriority(a: Thread, b: Thread): number {
  const severity = (thread: Thread) => SEVERITIES.indexOf(thread.rule.severity);
  const [x, y] = [a.places[0], b.places[0]];
  return (
    severity(a) - severity(b) ||
    Number(a.spotted) - Number(b.spotted) ||
    (x && y ? byPlace(x, y) : 0)
  );
}

const STATES = { open: 0, waiting: 1, disputed: 2, closed: 2 };

/** Open conversations first, then the waiting ones in the order they will open, then the
 * rest. A conversation keeps its position while others open and close. */
function inOrder(a: Thread, b: Thread): number {
  if (a.state === "waiting" && b.state === "waiting") return byPriority(a, b);
  const start = (thread: Thread) => (thread.messages[0]?.createdAt ?? thread.createdAt).getTime();
  return STATES[a.state] - STATES[b.state] || start(a) - start(b) || (a.id < b.id ? -1 : 1);
}

export const threadViews = (threads: Thread[]) => [...threads].sort(inOrder).map(viewOf);

/** Before level 3 nothing here may tell which rule it is, so fields are picked, not removed. */
function viewOf(thread: Thread) {
  const { id, state, level, pending, outcome, dispute, rule } = thread;
  const canGoOn = state === "open" || state === "closed";
  return {
    id,
    state,
    kind: thread.unsure ? ("question" as const) : ("problem" as const),
    level,
    nextLevel: canGoOn && level < 3 ? nextLevel(level as 0 | 1 | 2, rule) : null,
    exampleFirst: canStartWithExample(thread),
    pending,
    outcome,
    dispute,
    messages: thread.messages.map(({ threadId: _, ...message }) => message),
    /** Where the last check that found the problem found it, also once it is fixed. */
    places: thread.places.map(({ id, kind, location, span, quote }) => ({
      ...{ id, kind, location: location as string, span, quote },
    })),
    section: level >= 2 ? { ...rule.source } : null,
    rule:
      level === 3
        ? {
            id: rule.id,
            title: rule.title,
            statement: rule.statement,
            goodExample: shownExample(rule),
          }
        : null,
  };
}
