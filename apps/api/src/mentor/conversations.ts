/**
 * The hint ladder (M5.2, docs/design/mentor-policy.md): which conversations are open and what
 * each action of the junior does. The levels are decided here, never by the model.
 *
 * Every change locks the work item first, so two actions, or an action and a check that ends,
 * never change its conversations at the same time.
 */
import type { EmailContent, WorkpaperContent } from "@groundwork/core";
import { and, eq, inArray, lt, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import type { Person } from "../auth/auth.js";
import { newestCheck, viewOfNewest } from "../checker/check-view.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import {
  checks,
  disputes,
  findings,
  mentorMessages,
  mentorThreads,
  playbookDocuments,
  playbookSections,
  ruleVersions,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { AppError, reasonOf } from "../errors.js";
import { recordCoaching } from "../evidence/evidence.js";
import { giveAllHelp } from "../fading/less-help.js";
import { hint, type Level, nextLevel, opening, type Topic } from "./hints.js";
import { changedAt, samePlace } from "./match.js";
import type { MentorWork } from "./place.js";
import { noAnswer, type Reply, type ReplyInput, replyToJunior } from "./reply.js";
import type { Section } from "./section.js";
import {
  byPriority,
  canStartWithExample,
  loadThreads,
  type SeenFrom,
  type Thread,
} from "./threads.js";
import { replies } from "./words.js";

export const MOST_OPEN = 3;

/**
 * How long the model may take for one reply, retries included. Then a template answers. It
 * leaves half a second for the rest of the 5 seconds in docs/eval/targets.md.
 */
export const REPLY_LIMIT_MS = 4_500;

/** Whose conversations they are. An admin's decision changes them too. */
type Owner = { user: { id: string }; organization: { id: string } };

/** Not `now()`, the start of the transaction: messages of one transaction need an order. */
const rightNow = sql`clock_timestamp()`;

// --- After a check ---------------------------------------------------------------------

/**
 * Brings the item's conversations in line with what the check has found so far. Only the
 * newest check changes them. The caller has locked the item (checker.ts).
 *
 * This runs twice in most checks: after the exact rules and after the model. `newRules` are
 * the rules whose result came in just now, so the mentor doesn't speak twice about the others.
 */
export async function followCheck(
  tx: Transaction,
  junior: Owner,
  checkId: string,
  newRules: Set<string>,
) {
  const [item] = await tx
    .select({ id: workItemRevisions.workItemId })
    .from(checks)
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(eq(checks.id, checkId));
  if (!item) return;
  const check = await newestCheck(tx, item.id);
  if (check.checkId !== checkId) return;

  await linkFindings(tx, junior, check);
  for (const thread of await loadThreads(tx, check)) {
    if (thread.state !== "open" && thread.state !== "waiting") continue;
    if (!thread.found) {
      if (!thread.pending) await closeGone(tx, junior, thread, checkId);
    } else if (check.trigger === "submit") {
      await close(tx, thread.id, thread.unsure ? "fine_as_it_is" : "overridden");
    } else if (thread.state === "open" && newRules.has(thread.ruleId)) {
      await followUp(tx, junior, thread);
    }
  }
  await openNext(tx, junior, check);
}

/**
 * The check no longer finds the problem. An exact rule is then satisfied, but a model may
 * also have changed its mind: without a change in the text that is no fix. Neither is a rule
 * that an admin switched off: nobody looked. About a waiting one the mentor never spoke, so
 * it says nothing now either.
 */
async function closeGone(tx: Transaction, junior: Owner, thread: Thread, checkId: string) {
  const [now] = await tx
    .select({ id: checks.revisionId })
    .from(checks)
    .where(eq(checks.id, checkId));
  const isFixed = !thread.isOff && (await hasChanged(tx, thread, thread.places, now?.id));
  if (thread.state === "open") {
    const text = isFixed ? replies.fixed : replies.fineAfterAll;
    await say(tx, junior, thread, { level: thread.level, text, source: "template" });
  }
  await close(tx, thread.id, isFixed ? FIXED[thread.level] : "fine_as_it_is");
}

/** The problem is still there after a revision. If it is only at new places now, the old ones
 * are confirmed and the new ones flagged. Otherwise the same hint comes again, once per level,
 * and only if the junior tried: they may have worked on another problem first. */
async function followUp(tx: Transaction, junior: Owner, thread: Thread) {
  const { places, placesBefore, level } = thread;
  const topic = await topicOf(tx, thread);
  const was = await workOf(tx, placesBefore[0]?.revisionId);
  const isThere = placesBefore.some((old) =>
    places.some((place) => samePlace(old, place, was, topic.work)),
  );
  if (!isThere && (await hasChanged(tx, thread, placesBefore, places[0]?.revisionId))) {
    const flag = hint(0, topic);
    const text = `${replies.fixed} ${flag.text}`;
    await say(tx, junior, thread, { level: 0, text, source: "template" });
    return;
  }
  const hasTried = placesBefore.some((place) => changedAt(place, was, topic.work));
  const again = hint(level, topic);
  if (again && hasTried && !wasRepeated(thread)) {
    await say(tx, junior, thread, { ...again, source: "template" });
  }
}

/** Whether the text at all these places is different in the later revision. Only asked for a
 * rule judged by a model: an exact rule can also be fixed somewhere else. */
async function hasChanged(
  tx: Transaction,
  { rule }: Thread,
  places: Thread["places"],
  revisionId: string | undefined,
): Promise<boolean> {
  if (rule.check.type !== "ai_judged") return true;
  const was = await workOf(tx, places[0]?.revisionId);
  const is = await workOf(tx, revisionId);
  return places.every((place) => changedAt(place, was, is));
}

/** Whether this level's hint was already given a second time. An answer to the junior follows
 * the junior's own message, so it doesn't count, and neither does a confirmed fix. */
function wasRepeated({ messages, level }: Thread): boolean {
  const byMentor = (message?: Thread["messages"][number]) => message?.author === "mentor";
  const first = messages.findIndex((message) => byMentor(message) && message.level === level);
  return messages.some(
    (message, i) =>
      i > first &&
      byMentor(message) &&
      byMentor(messages[i - 1]) &&
      message.level === level &&
      message.text !== replies.fixed,
  );
}

/** Level 3 closes a conversation, so only a dispute could leave one there. */
const FIXED = {
  0: "fixed_after_flag",
  1: "fixed_after_question",
  2: "fixed_after_pointer",
  3: "revealed",
} as const satisfies Record<Level, string>;

/** Every rule with a finding gets a conversation, or keeps the one it has. One that was fixed
 * waits for its turn again, unless the junior has read the worked example since then. One that
 * an admin still has to decide about stays exactly as it is. */
async function linkFindings(tx: Transaction, junior: Owner, check: SeenFrom) {
  const found = await tx
    .selectDistinct({ ruleId: ruleVersions.ruleId, ruleVersionId: ruleVersions.id })
    .from(findings)
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .where(eq(findings.checkId, check.checkId));
  if (found.length === 0) return;
  const undecided = tx
    .select({ ruleId: ruleVersions.ruleId })
    .from(disputes)
    .innerJoin(findings, eq(findings.id, disputes.findingId))
    .innerJoin(ruleVersions, eq(ruleVersions.id, findings.ruleVersionId))
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
    .where(and(eq(workItemRevisions.workItemId, check.workItemId), eq(disputes.status, "open")));
  const isBack = and(
    eq(mentorThreads.workItemId, check.workItemId),
    notInArray(mentorThreads.ruleId, undecided),
    inArray(
      mentorThreads.ruleId,
      found.map(({ ruleId }) => ruleId),
    ),
    inArray(mentorThreads.outcome, [FIXED[0], FIXED[1], FIXED[2]]),
  );
  const revealed = await tx
    .update(mentorThreads)
    .set({ outcome: "revealed" })
    .where(and(isBack, eq(mentorThreads.level, 3)))
    .returning({ id: mentorThreads.id });
  const reopened = await tx
    .update(mentorThreads)
    .set({ state: "waiting", outcome: null, closedAt: null })
    .where(isBack)
    .returning({ id: mentorThreads.id });
  for (const { id } of [...revealed, ...reopened]) await recordCoaching(tx, id);
  await tx
    .insert(mentorThreads)
    .values(
      found.map((rule) => ({
        organizationId: junior.organization.id,
        juniorId: junior.user.id,
        workItemId: check.workItemId,
        ...rule,
        state: "waiting" as const,
      })),
    )
    .onConflictDoUpdate({
      target: [mentorThreads.workItemId, mentorThreads.ruleId],
      set: { ruleVersionId: sql`excluded.rule_version_id` },
      // What a closed conversation said belongs to the version it was about, and so does a
      // dispute.
      setWhere: notInArray(mentorThreads.state, ["closed", "disputed"]),
    });
}

/** Fills the free places, from what the newest check found: a waiting one whose rule has no
 * result yet stays where it is. One that is held back takes no place (M6.7). After submitting
 * nothing opens any more. */
async function openNext(tx: Transaction, junior: Owner, check: SeenFrom) {
  if (check.trigger === "submit") return;
  const threads = await loadThreads(tx, check);
  const free = MOST_OPEN - threads.filter((thread) => thread.state === "open").length;
  const next = threads
    .filter((thread) => thread.state === "waiting" && thread.found && !thread.heldBack)
    .sort(byPriority)
    .slice(0, Math.max(0, free));
  for (const thread of next) {
    const said = thread.messages.flatMap(({ author, text }) => (author === "mentor" ? text : []));
    const start = opening(await topicOf(tx, thread), said);
    const level = Math.max(thread.level, start.level);
    await tx
      .update(mentorThreads)
      .set({ state: "open", level })
      .where(eq(mentorThreads.id, thread.id));
    await say(tx, junior, thread, { ...start, source: "template" });
  }
}

// --- After an admin's decision -----------------------------------------------------------

/**
 * Upheld: there was no problem, so the conversation is over, whatever had become of it.
 *
 * Rejected: it goes on as if the dispute had never stopped it. One that waited for the admin
 * waits for its turn again and keeps its level. If the junior looked at the fix in the
 * meantime there is nothing left to say, so it closes like any other "short on time": that is
 * the only way to level 3 while a dispute is open. Then the newest check has its say, because
 * the ones since the dispute left the conversation alone.
 *
 * Either way the mentor says what was decided, before anything else it says now.
 *
 * The caller has locked the item, stored the decision and acts as the system.
 */
export async function followDecision(
  tx: Transaction,
  about: { workItemId: string; ruleId: string },
  decision: "upheld" | "rejected",
) {
  const [thread] = await tx
    .select()
    .from(mentorThreads)
    .where(
      and(eq(mentorThreads.workItemId, about.workItemId), eq(mentorThreads.ruleId, about.ruleId)),
    );
  if (!thread) throw new Error("a dispute without a conversation");
  const isThis = eq(mentorThreads.id, thread.id);
  const junior = { user: { id: thread.juniorId }, organization: { id: thread.organizationId } };
  const level = thread.level as Level;
  if (decision === "upheld") {
    const closedAt = sql`coalesce(${mentorThreads.closedAt}, ${rightNow})`;
    await tx
      .update(mentorThreads)
      .set({ state: "closed", outcome: "disputed_upheld", closedAt })
      .where(isThis);
    await say(tx, junior, thread, { level, text: replies.upheld, source: "template" });
    await recordCoaching(tx, thread.id);
    return;
  }
  const [answer] = await say(tx, junior, thread, {
    ...{ level, text: replies.rejected, source: "template" },
  });
  if (thread.state === "disputed") {
    if (thread.level === 3) await close(tx, thread.id, "short_on_time");
    else await tx.update(mentorThreads).set({ state: "waiting" }).where(isThis);
  }
  const { checkId } = await newestCheck(tx, about.workItemId);
  await followCheck(tx, junior, checkId, new Set());
  // Only now is it known whether the conversation goes on.
  const [now] = await tx.select({ state: mentorThreads.state }).from(mentorThreads).where(isThis);
  if (answer && now?.state !== "closed") {
    const body = `${replies.rejected} ${replies.goOn}`;
    await tx.update(mentorMessages).set({ body }).where(eq(mentorMessages.id, answer.id));
  }
}

// --- What the junior does ----------------------------------------------------------------

/** Shows the next level, or the example at once where the junior may start with it. One that
 * was already shown changes nothing. */
export function showLevel(db: Database, junior: Person, id: string, level: 1 | 2 | 3) {
  return change(db, junior, id, async (tx, thread) => {
    if (level <= thread.level) return;
    refuseIf(thread, "waiting", "disputed");
    const isExampleFirst = level === 3 && canStartWithExample(thread);
    if (!isExampleFirst && level !== nextLevel(thread.level as 0 | 1 | 2, thread.rule)) {
      throw new AppError("level_not_next", 409);
    }
    const next = hint(level, await topicOf(tx, thread));
    if (!next) throw new Error(`thread ${id} has no hint for level ${level}`);
    await show(tx, junior, thread, { ...next, source: "template" });
  });
}

/** "It's fine as it is": closes an uncertain question. The outcome counts nowhere. */
export function closeAsFine(db: Database, junior: Person, id: string) {
  return change(db, junior, id, async (tx, thread) => {
    if (thread.outcome === "fine_as_it_is") return;
    if (!thread.unsure) throw new AppError("not_a_question", 409);
    refuseIf(thread, "waiting", "disputed", "closed");
    await close(tx, id, "fine_as_it_is");
  });
}

/** "Short on time: show me the fix" (D-014): the worked example at once, from any state and
 * with no question asked. A closed or disputed one stays that. */
export function showFix(db: Database, junior: Person, id: string) {
  return change(db, junior, id, async (tx, thread) => {
    if (thread.level === 3) return;
    const fix = hint(3, await topicOf(tx, thread));
    await show(tx, junior, thread, { ...fix, source: "template" }, "short_on_time");
  });
}

/**
 * "I think this is wrong": the mentor stops until an admin decides (disputes.ts). One per
 * conversation, stored on the first place the newest check found. It is about all of them.
 * A closed one keeps its state and outcome until then.
 */
export function openDispute(db: Database, junior: Person, id: string, reason?: string) {
  return change(db, junior, id, async (tx, thread) => {
    if (thread.dispute) return;
    const [place] = thread.places;
    if (!place) throw new Error(`thread ${id} has no finding to dispute`);
    await tx.insert(disputes).values({
      organizationId: junior.organization.id,
      juniorId: junior.user.id,
      findingId: place.id,
      reason: reason || null,
    });
    const text = replies.disputed;
    await say(tx, junior, thread, { level: thread.level, text, source: "template" });
    if (thread.state === "closed") return;
    await tx.update(mentorThreads).set({ state: "disputed" }).where(eq(mentorThreads.id, id));
  });
}

/**
 * Stores what the junior typed, asks the model outside any transaction, and then stores the
 * reply, unless the conversation has moved on by then.
 */
export async function sendMessage(
  db: Database,
  ai: AiClient,
  junior: Person,
  id: string,
  typed: string,
  signal = AbortSignal.timeout(REPLY_LIMIT_MS),
) {
  const asked = await asPerson(db, junior, (tx) => storeTyped(tx, junior, id, typed));
  const reply = asked && (await replyWithin(ai, id, asked, signal));
  return change(db, junior, id, async (tx, thread) => {
    if (reply && fits(reply, asked, thread)) await show(tx, junior, thread, reply);
  });
}

/** Undefined when the same message is already being answered (a double click). */
async function storeTyped(
  tx: Transaction,
  junior: Person,
  id: string,
  typed: string,
): Promise<ReplyInput | undefined> {
  const { thread } = await lock(tx, id);
  refuseIf(thread, "waiting", "disputed", "closed");
  const last = thread.messages.at(-1);
  // Unanswered: the reply is on its way, or the server stopped before it came.
  const again = last?.author === "junior" && last.text === typed ? last : undefined;
  if (again && (await isBeingAnswered(tx, again.id))) return undefined;
  if (!again) {
    await say(tx, junior, thread, {
      level: thread.level,
      text: typed,
      source: "typed",
      author: "junior",
    });
  }
  return {
    ...(await topicOf(tx, thread)),
    level: thread.level as 0 | 1 | 2,
    conversation: thread.messages
      .filter((message) => message !== again)
      .map(({ author, text }) => ({ author, text: text ?? "" })),
    typed,
  };
}

/** Twice the time a reply may take: after that nobody is working on it any more. */
async function isBeingAnswered(tx: Transaction, messageId: string): Promise<boolean> {
  const seconds = (2 * REPLY_LIMIT_MS) / 1000;
  const [message] = await tx
    .select({
      recent: sql<boolean>`${mentorMessages.createdAt} > now() - make_interval(secs => ${seconds})`,
    })
    .from(mentorMessages)
    .where(eq(mentorMessages.id, messageId));
  return message?.recent === true;
}

/** Whatever goes wrong, the junior gets an answer. */
async function replyWithin(
  ai: AiClient,
  id: string,
  input: ReplyInput,
  signal: AbortSignal,
): Promise<Reply> {
  const failed = (reason: string) => console.error(`thread ${id}: no reply: ${reason}`);
  try {
    const reply = await replyToJunior(ai, input, undefined, signal);
    if (reply.failure) failed(reply.failure);
    return reply;
  } catch (error) {
    failed(reasonOf(error));
    return noAnswer(input);
  }
}

/** False when the conversation closed or went up a level while the model was busy: the reply
 * is about a level that is no longer the current one. Only a higher level still helps. */
const fits = (reply: Reply, asked: ReplyInput | undefined, thread: Thread) =>
  thread.state === "open" &&
  (reply.level > thread.level || (reply.level === thread.level && asked?.level === thread.level));

/**
 * "Show me everything" (M6.7): from now on this piece of work gets all help. No trace is left
 * that it was asked for. Pressing it again, or without need, changes nothing.
 */
export function showEverything(db: Database, junior: Person, workItemId: string) {
  return asPerson(db, junior, async (tx) => {
    const [item] = z.uuid().safeParse(workItemId).success
      ? await tx
          .select({ status: workItems.status })
          .from(workItems)
          .where(eq(workItems.id, workItemId))
          .for("update")
      : [];
    if (!item) throw new AppError("work_item_not_found", 404);
    const check = await newestCheck(tx, workItemId);
    await giveAllHelp(tx, workItemId);
    if (item.status !== "closed") await openNext(tx, junior, check);
    return viewOfNewest(tx, workItemId);
  });
}

// --- Building blocks ---------------------------------------------------------------------

type State = Thread["state"];

const refuseIf = ({ state }: Thread, ...states: State[]) => {
  if (states.includes(state)) throw new AppError(`thread_${state}`, 409);
};

/** One change by the junior. Afterwards a free place is filled, in the same answer. */
function change(
  db: Database,
  junior: Person,
  id: string,
  act: (tx: Transaction, thread: Thread) => Promise<void>,
) {
  return asPerson(db, junior, async (tx) => {
    const { thread, check } = await lock(tx, id);
    await act(tx, thread);
    await openNext(tx, junior, check);
    return viewOfNewest(tx, check.workItemId);
  });
}

/** Locks the item and reads the conversation as it is then. */
async function lock(tx: Transaction, id: string) {
  if (!z.uuid().safeParse(id).success) throw new AppError("thread_not_found", 404);
  const [item] = await tx
    .select({ id: workItems.id, status: workItems.status })
    .from(mentorThreads)
    .innerJoin(workItems, eq(workItems.id, mentorThreads.workItemId))
    .where(eq(mentorThreads.id, id))
    .for("update", { of: workItems });
  if (!item) throw new AppError("thread_not_found", 404);
  // Its text is cleared some time after it closes, and nothing new may be added to it.
  if (item.status === "closed") throw new AppError("work_item_closed", 409);
  const check = await newestCheck(tx, item.id);
  const thread = (await loadThreads(tx, check)).find((one) => one.id === id);
  if (!thread) throw new AppError("thread_not_found", 404);
  return { thread, check };
}

type Said = {
  level: Level;
  text: string;
  source: "template" | "generated" | "typed";
  author?: "mentor" | "junior";
};

function say(tx: Transaction, junior: Owner, thread: Pick<Thread, "id">, said: Said) {
  return tx
    .insert(mentorMessages)
    .values({
      organizationId: junior.organization.id,
      juniorId: junior.user.id,
      threadId: thread.id,
      author: said.author ?? "mentor",
      level: said.level,
      source: said.source,
      body: said.text,
      createdAt: rightNow,
    })
    .returning({ id: mentorMessages.id });
}

/** Says something and goes to its level. Seeing the worked example closes the conversation;
 * one that was closed before keeps its outcome, and a disputed one stays disputed. */
async function show(
  tx: Transaction,
  junior: Person,
  thread: Thread,
  said: Said,
  outcome: "revealed" | "short_on_time" = "revealed",
) {
  await say(tx, junior, thread, said);
  await tx
    .update(mentorThreads)
    .set({ level: said.level })
    .where(and(eq(mentorThreads.id, thread.id), lt(mentorThreads.level, said.level)));
  const isGoingOn = thread.state === "open" || thread.state === "waiting";
  if (said.level === 3 && isGoingOn) await close(tx, thread.id, outcome);
}

async function close(
  tx: Transaction,
  id: string,
  outcome: NonNullable<(typeof mentorThreads.$inferSelect)["outcome"]>,
) {
  await tx
    .update(mentorThreads)
    .set({ state: "closed", outcome, closedAt: rightNow })
    .where(eq(mentorThreads.id, id));
  await recordCoaching(tx, id);
}

/** What the mentor's words are made from. */
async function topicOf(tx: Transaction, thread: Thread): Promise<Topic> {
  const { rule, places, unsure, isFirst } = thread;
  return {
    rule,
    places,
    unsure,
    isFirst,
    work: await workOf(tx, places[0]?.revisionId),
    section: await sectionOf(tx, rule.source),
    question: await timesBefore(tx, thread),
  };
}

async function workOf(tx: Transaction, revisionId: string | undefined): Promise<MentorWork> {
  if (!revisionId) throw new Error("a conversation without a place in the work");
  const [work] = await tx
    .select({ type: workItems.type, content: workItemRevisions.content })
    .from(workItemRevisions)
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(eq(workItemRevisions.id, revisionId));
  if (!work?.content) throw new Error(`revision ${revisionId} has no text`);
  // Written by the work item service only, so it fits the type.
  return work as MentorWork & { content: EmailContent & WorkpaperContent };
}

/** The pointer only needs the names, so a section that isn't stored doesn't stop it. */
async function sectionOf(tx: Transaction, source: Topic["rule"]["source"]): Promise<Section> {
  const [stored] = await tx
    .select({
      name: playbookDocuments.name,
      title: playbookSections.title,
      text: playbookSections.text,
    })
    .from(playbookDocuments)
    .leftJoin(
      playbookSections,
      and(
        eq(playbookSections.documentId, playbookDocuments.id),
        eq(playbookSections.section, source.section),
      ),
    )
    .where(eq(playbookDocuments.key, source.document));
  return {
    document: { id: source.document, name: stored?.name ?? source.document },
    section: source.section,
    title: stored?.title ?? "",
    text: stored?.text ?? "",
  };
}

/** How often the junior had this rule in earlier work: the next time they get the rule's
 * other question, if it has two. */
const timesBefore = (tx: Transaction, thread: Thread) =>
  tx.$count(
    mentorThreads,
    and(
      eq(mentorThreads.juniorId, thread.juniorId),
      eq(mentorThreads.ruleId, thread.ruleId),
      lt(mentorThreads.createdAt, thread.createdAt),
    ),
  );
