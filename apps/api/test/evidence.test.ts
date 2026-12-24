/**
 * Evidence events (M6.1): what every number about a junior is made from. The first part is
 * the worked examples of docs/design/skill-model.md, with exactly their events.
 */
import { readFileSync } from "node:fs";
import {
  type EmailContent,
  parsePlaybookYaml,
  type Rule,
  type WorkpaperContent,
} from "@groundwork/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "../src/auth/auth.js";
import { runCheck } from "../src/checker/checker.js";
import { asPerson, asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { correctFirstDraft, recordCoaching } from "../src/evidence/evidence.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createWorkpaper, replaceWorkpaper } from "../src/work/work-items.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

type JudgeAnswer = NonNullable<Parameters<typeof fakeJudge>[0]>;
const followsAll: JudgeAnswer = () => ({});
let verdict = followsAll;
const model = fakeJudge((prompt) => verdict(prompt));
const firm = createTestFirm("evidence-test", model.ai);
const { db } = firm.owner;
const file = new URL("../../../data/firm/playbook.yaml", import.meta.url);
const playbook = parsePlaybookYaml(readFileSync(file, "utf8"));
const ruleOf = (id: string) => playbook.rules.find((rule) => rule.id === id) as Rule;
const aiRules = (type: "email" | "workpaper") =>
  playbook.rules.filter((r) => r.applies_to === type && r.check.type === "ai_judged");

const personOf = (who: Who, role: Person["role"]): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role,
});
const junior = () => personOf("junior", "junior");

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  await loadRegister(db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [
      { client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: { "C-1": "Cash" } },
    ],
    staff: { LF: "Lena Fischer" },
  });
});
afterAll(() => firm.tearDown());

/** Every version of a rule, or of all rules. New rules start unscored (D-019). */
const setScored = (scored: boolean, rule?: string) =>
  db
    .update(s.ruleVersions)
    .set({ scored })
    .where(
      and(
        eq(s.ruleVersions.organizationId, firm.organizationId),
        rule ? sql`${s.ruleVersions.content} ->> 'id' = ${rule}` : undefined,
      ),
    );
let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  verdict = followsAll;
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  await setScored(true);
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

// --- Work ----------------------------------------------------------------------------------

const SIGNATURE = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const DISCLAIMER = String(playbook.constants.draft_disclaimer).trim();
const PLAIN = "Thank you for the ledger.";
const AMOUNT = "Draft revenue is €8.2 million.";
const INTERNAL = "Per C-2 there is a question.";
const RUDE = "Hurry up with the ledger.";
/** An email with no problems but those in the sentence. */
const email = (sentence = PLAIN, subject = "[TWB-FY26] Ledger"): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  subject,
  body: `Dear Ben,\n${sentence}\n\n${SIGNATURE}\n\n${NOTICE}`,
  attachments: [],
});
const line = (row: number, over: object = {}) => ({
  ...{ row, description: `Account ${row}`, source: "Bank stmt p.1", tick: "B" },
  ...{ per_client: 100, per_audit: 100, difference: 0 },
  ...over,
});
/** A workpaper with no problems, but for what the test changes. */
function workpaper(
  lines = [line(10), line(11)],
  over: Partial<WorkpaperContent> = {},
): WorkpaperContent {
  const total = lines.length * 100;
  const end = 10 + lines.length;
  return {
    header: {
      ...{ client: "Tidewater Bakeries Ltd", period_end: "31.12.2026", reference: "C-1" },
      ...{ title: "Cash", objective: "To confirm that cash at bank exists and is complete." },
    },
    signoff: {
      preparer: { initials: "LF", date: "08.01.2027" },
      reviewer: { initials: "", date: "" },
    },
    lines,
    totals: { row: end, per_client: total, per_audit: total, difference: 0, tick: "" },
    trial_balance: { row: end + 1, reference: "TB", amount: total, tick: "" },
    unreconciled: { row: end + 2, amount: 0 },
    legend: [{ row: end + 4, symbol: "B", meaning: "Agreed to bank statement without exception" }],
    conclusion: { row: end + 6, text: "Cash at bank exists and is complete, as tested." },
    ...over,
  };
}

/** The model says these rules are broken, at these words. */
const breaks =
  (broken: Record<string, string>, more: Awaited<ReturnType<JudgeAnswer>> = {}): JudgeAnswer =>
  (prompt) => {
    const rule = Object.keys(broken).find((id) => prompt.includes(ruleOf(id).statement));
    return rule ? { violated: true, quote: broken[rule] as string, ...more } : {};
  };
const away = () => {
  throw new Error("away");
};
/** Holds the model's answers back until `release` is called. */
function hold(answer: JudgeAnswer) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  verdict = async (prompt) => {
    await released;
    return answer(prompt);
  };
  return () => {
    release();
    return firm.background.idle();
  };
}

// --- What the junior does ------------------------------------------------------------------

type Thread = {
  id: string;
  state: string;
  outcome: string | null;
  level: number;
  nextLevel: number | null;
};
type View = { checkId: string; status: string; threads: Thread[] };

const ok = async <T>(res: Response) => {
  expect(res.status).toBeLessThan(300);
  return (await res.json()) as T;
};
const post = async (path: string, body?: unknown) =>
  ok<View>(await firm.call("junior", "POST", path, body));
const newest = async (id: string) =>
  ok<View>(await firm.call("junior", "GET", `/work-items/${id}/check`));

async function newEmail(content = email()) {
  const item = { type: "email", engagement: "TWB-FY26", content };
  return (await ok<{ id: string }>(await firm.call("junior", "POST", "/work-items", item))).id;
}
const newWorkpaper = async (content: WorkpaperContent) =>
  (await createWorkpaper(firm.main.db, junior(), { engagement: "TWB-FY26", content })).id;
/** Checks or submits, and waits for the model. */
async function run(id: string, action: "check" | "submit" = "check") {
  await post(`/work-items/${id}/${action}`);
  await firm.background.idle();
  return newest(id);
}
async function save(id: string, content: EmailContent) {
  const item = await firm.call("junior", "GET", `/work-items/${id}`);
  const { updatedAt } = await ok<{ updatedAt: string }>(item);
  await ok(await firm.call("junior", "PUT", `/work-items/${id}`, { content, updatedAt }));
}
async function revise(id: string, content: EmailContent, action: "check" | "submit" = "check") {
  await save(id, content);
  return run(id, action);
}
/** A checked email with one problem. */
async function begin(sentence: string) {
  const id = await newEmail(email(sentence));
  const view = await run(id);
  expect(view.threads).toHaveLength(1);
  return { id, threadId: (view.threads[0] as Thread).id };
}
/** Takes hints up to this level; a rule without a question goes from the flag to level 2. */
async function climb(threadId: string, to: number) {
  for (let next: number | null = 1; next !== null && next <= to; ) {
    const res = await firm.call("junior", "PUT", `/threads/${threadId}/level`, { level: next });
    const { threads } = await ok<View>(res);
    next = threads.find((thread) => thread.id === threadId)?.nextLevel ?? null;
  }
}
const short = (threadId: string) => post(`/threads/${threadId}/short-on-time`);
const fine = (threadId: string) => post(`/threads/${threadId}/fine-as-it-is`);
const openDispute = (threadId: string) => post(`/threads/${threadId}/dispute`, {});

// --- What was stored -----------------------------------------------------------------------

/** The events of these items, oldest item first. */
async function eventsOf(ids: string | string[], kind?: "first_draft" | "coaching") {
  const wanted = [ids].flat();
  const rows = await db
    .select({ rule: s.rules.key, skill: s.skills.key, event: s.evidenceEvents })
    .from(s.evidenceEvents)
    .innerJoin(s.rules, eq(s.rules.id, s.evidenceEvents.ruleId))
    .innerJoin(s.skills, eq(s.skills.id, s.evidenceEvents.skillId))
    .where(
      and(
        inArray(s.evidenceEvents.workItemId, wanted),
        kind ? eq(s.evidenceEvents.kind, kind) : undefined,
      ),
    );
  const order = (id: string | null) => wanted.indexOf(id ?? "");
  return rows
    .map(({ event, ...names }) => ({ ...event, ...names }))
    .sort(
      (a, b) =>
        order(a.workItemId) - order(b.workItemId) ||
        a.kind.localeCompare(b.kind) * -1 ||
        a.rule.localeCompare(b.rule),
    );
}
type Event = Awaited<ReturnType<typeof eventsOf>>[number];
const show = (event: Event) => `${event.rule} ${event.result ?? event.outcome} ${event.status}`;
/** Short, for reading: "COMM-DIS-01 error counted". */
const drafts = async (ids: string | string[], of = "") =>
  (await eventsOf(ids, "first_draft")).filter((e) => (e.rule + e.skill).includes(of)).map(show);
const coaching = async (ids: string | string[]) => (await eventsOf(ids, "coaching")).map(show);
const times = <T>(n: number, value: T) => Array<T>(n).fill(value);
/** The rules a check has a result for. */
const appliedIn = async (checkId: string) =>
  (
    await db
      .select({ rule: s.rules.key })
      .from(s.opportunities)
      .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.opportunities.ruleVersionId))
      .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
      .where(eq(s.opportunities.checkId, checkId))
  )
    .map(({ rule }) => rule)
    .sort();

/** What M8.3 will do when an admin upholds the dispute of a conversation. */
const uphold = (threadId: string) =>
  asSystem(firm.main.db, firm.organizationId, async (tx) => {
    const [dispute] = await tx
      .select({ id: s.disputes.id })
      .from(s.disputes)
      .innerJoin(s.findings, eq(s.findings.id, s.disputes.findingId))
      .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.findings.ruleVersionId))
      .innerJoin(s.checks, eq(s.checks.id, s.findings.checkId))
      .innerJoin(s.workItemRevisions, eq(s.workItemRevisions.id, s.checks.revisionId))
      .innerJoin(
        s.mentorThreads,
        and(
          eq(s.mentorThreads.workItemId, s.workItemRevisions.workItemId),
          eq(s.mentorThreads.ruleId, s.ruleVersions.ruleId),
        ),
      )
      .where(eq(s.mentorThreads.id, threadId));
    if (!dispute) throw new Error("no dispute");
    await tx.update(s.disputes).set({ status: "upheld" }).where(eq(s.disputes.id, dispute.id));
    return correctFirstDraft(tx, dispute.id);
  });

// -------------------------------------------------------------------------------------------

describe("the worked examples of the skill model", () => {
  const ASSURING = "Good news, the balance looks fine.";
  const withDisclaimer = `${AMOUNT} ${DISCLAIMER}`;
  /** One checked email per sentence. */
  async function checked(sentences: string[]) {
    verdict = (prompt) =>
      prompt.includes(ASSURING) ? breaks({ "COMM-DIS-02": "the balance looks fine" })(prompt) : {};
    const ids: string[] = [];
    const threads: Thread[] = [];
    for (const sentence of sentences) {
      const id = await newEmail(email(sentence));
      ids.push(id);
      threads.push(...(await run(id)).threads);
    }
    return { ids, threads };
  }

  it("1: a skill over a month, with three findings coached", async () => {
    const { ids, threads } = await checked([
      ...times(2, AMOUNT),
      ...times(6, withDisclaimer),
      ASSURING,
      ...times(3, PLAIN),
    ]);
    const all = (await drafts(ids, "comm.disclaimers")).sort();
    expect(all).toHaveLength(20);
    expect(all).toEqual([
      ...times(6, "COMM-DIS-01 correct counted"),
      ...times(2, "COMM-DIS-01 error counted"),
      ...times(11, "COMM-DIS-02 correct counted"),
      "COMM-DIS-02 error counted",
    ]);

    const [first, second, third] = threads as [Thread, Thread, Thread];
    expect(threads).toHaveLength(3);
    await climb(first.id, 1);
    await revise(ids[0] as string, email(withDisclaimer));
    await short(second.id);
    await climb(third.id, 2);
    await revise(ids[8] as string, email(PLAIN));
    expect(await coaching(ids)).toEqual([
      "COMM-DIS-01 fixed_after_question counted",
      "COMM-DIS-01 short_on_time counted",
      "COMM-DIS-02 fixed_after_pointer counted",
    ]);
    expect((await drafts(ids, "comm.disclaimers")).sort()).toEqual(all);
  });

  it("1: the month before, 10 problems in 20 opportunities", async () => {
    // The example doesn't say which rule they are about.
    const { ids } = await checked([
      ...times(5, `${AMOUNT} ${ASSURING}`),
      ...times(5, withDisclaimer),
    ]);
    expect((await drafts(ids, "comm.disclaimers")).sort()).toEqual([
      ...times(5, "COMM-DIS-01 correct counted"),
      ...times(5, "COMM-DIS-01 error counted"),
      ...times(5, "COMM-DIS-02 correct counted"),
      ...times(5, "COMM-DIS-02 error counted"),
    ]);
  });

  it("2: a line-by-line rule counts once per workpaper", async () => {
    const lines = Array.from({ length: 10 }, (_, i) =>
      line(10 + i, i === 3 || i === 7 ? { source: "" } : {}),
    );
    const ids = [await newWorkpaper(workpaper(lines))];
    for (let i = 0; i < 5; i++) ids.push(await newWorkpaper(workpaper()));
    for (const id of ids) await run(id, "submit");
    const events = (await eventsOf(ids, "first_draft")).filter((e) => e.rule === "WP-REF-03");
    expect(
      events.map(({ result, status, linesTotal, linesFailed }) => [
        ...[result, status, linesTotal, linesFailed],
      ]),
    ).toEqual([["error", "counted", 10, 2], ...times(5, ["correct", "counted", 2, 0])]);
  });

  it("3: a dispute upheld", async () => {
    const wrongly = "Agreed to bank statement without exception";
    const ids = [
      await newWorkpaper(workpaper()),
      await newWorkpaper(workpaper([line(10), line(11, { tick: "Z" })])),
      await newWorkpaper(workpaper()),
    ];
    verdict = breaks({ "WP-TICK-02": wrongly });
    const [thread] = (await run(ids[0] as string)).threads as [Thread];
    verdict = followsAll;
    for (const id of ids.slice(1)) await run(id);
    const before = [
      "WP-TICK-01 correct counted",
      "WP-TICK-02 error counted",
      "WP-TICK-01 error counted",
      ...["WP-TICK-02", "WP-TICK-01", "WP-TICK-02"].map((rule) => `${rule} correct counted`),
    ];
    expect(await drafts(ids, "wp.tickmarks")).toEqual(before);

    await openDispute(thread.id);
    expect(await drafts(ids, "wp.tickmarks")).toEqual(before);
    expect(await uphold(thread.id)).toBe(true);
    expect(await drafts(ids, "wp.tickmarks")).toEqual(
      before.with(1, "WP-TICK-02 correct corrected"),
    );
  });

  it("4: three opportunities, all correct", async () => {
    const ids = [await newWorkpaper(workpaper()), await newWorkpaper(workpaper())];
    await run(ids[0] as string);
    // Two rules belong to this skill, so for an odd number one is switched off.
    const setEnabled = (enabled: boolean) =>
      firm.call("admin", "PUT", "/admin/playbook/rules/WP-SIGN-02/enabled", { enabled });
    await ok(await setEnabled(false));
    try {
      await run(ids[1] as string);
    } finally {
      await ok(await setEnabled(true));
    }
    expect(await drafts(ids, "wp.signoffs")).toEqual([
      "WP-SIGN-01 correct counted",
      "WP-SIGN-02 correct counted",
      "WP-SIGN-01 correct counted",
    ]);
  });

  /** Ten emails: a confident finding, an uncertain one, and eight without. */
  async function december() {
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const confidence = i === 0 ? "high" : "medium";
      verdict = i < 2 ? breaks({ "COMM-DIS-02": "ledger" }, { confidence }) : followsAll;
      ids.push(await newEmail());
      await run(ids[i] as string);
    }
    return ids;
  }

  it("5: coached but not scored", async () => {
    expect(await drafts(await december(), "COMM-DIS-02")).toEqual([
      "COMM-DIS-02 error counted",
      "COMM-DIS-02 error not_scored",
      ...times(8, "COMM-DIS-02 correct counted"),
    ]);
    await setScored(false, "COMM-DIS-02");
    expect(await drafts(await december(), "COMM-DIS-02")).toEqual([
      ...times(2, "COMM-DIS-02 error not_scored"),
      ...times(8, "COMM-DIS-02 correct not_scored"),
    ]);
  });
});

describe("first-draft events", () => {
  it("are one per opportunity of the first check, with its rule version and time", async () => {
    const id = await newEmail(email(INTERNAL));
    const { checkId } = await run(id);
    const events = await eventsOf(id);
    expect(events.map((e) => e.rule)).toEqual(await appliedIn(checkId));
    expect(events.length).toBeGreaterThan(8);
    expect(events.filter((e) => e.result === "error").map((e) => e.rule)).toEqual(["COMM-CONF-03"]);
    const [check] = await db.select().from(s.checks).where(eq(s.checks.id, checkId));
    const applied = await db
      .select({ id: s.opportunities.ruleVersionId })
      .from(s.opportunities)
      .where(eq(s.opportunities.checkId, checkId));
    expect(events.map((e) => e.ruleVersionId).sort()).toEqual(applied.map((a) => a.id).sort());
    for (const event of events) {
      expect(event).toMatchObject({
        ...{ kind: "first_draft", checkId, threadId: null, outcome: null },
        ...{ juniorId: firm.ids.junior, organizationId: firm.organizationId },
        ...{ occurredAt: check?.createdAt, skill: ruleOf(event.rule).skill },
        ...{ linesTotal: null, linesFailed: null },
      });
    }
  });

  it("leave out a rule the model says doesn't apply", async () => {
    const { statement } = ruleOf("COMM-STR-02");
    verdict = (prompt) => (prompt.includes(statement) ? { applies: false } : {});
    const id = await newEmail();
    expect((await run(id)).status).toBe("done");
    expect(await drafts(id, "COMM-STR-02")).toEqual([]);
    expect(await drafts(id, "COMM-STR-03")).toEqual(["COMM-STR-03 correct counted"]);
  });

  it("are neither added nor changed by later checks and submitting", async () => {
    const id = await newEmail(email(INTERNAL));
    await run(id);
    const before = await eventsOf(id, "first_draft");
    verdict = breaks({ "COMM-TONE-01": "Hurry up" });
    // Fixed, a new problem, and rules that didn't apply before.
    await revise(id, email(`${RUDE} ${AMOUNT} Please find the list attached.`));
    await run(id, "submit");
    expect(await eventsOf(id, "first_draft")).toEqual(before);
  });

  it("come from submitting when nothing was checked before", async () => {
    const id = await newEmail(email(INTERNAL));
    const { checkId } = await run(id, "submit");
    expect((await eventsOf(id, "first_draft")).map((e) => e.rule)).toEqual(
      await appliedIn(checkId),
    );
    expect(await drafts(id, "COMM-CONF-03")).toEqual(["COMM-CONF-03 error counted"]);
    expect(await coaching(id)).toEqual(["COMM-CONF-03 overridden counted"]);
  });

  it("are written once when two checks start at the same moment", async () => {
    for (const actions of [
      ["check", "check"],
      ["check", "submit"],
    ] as const) {
      const id = await newEmail(email(INTERNAL));
      await Promise.all(actions.map((action) => post(`/work-items/${id}/${action}`)));
      await firm.background.idle();
      const checks = await db
        .select({ id: s.checks.id })
        .from(s.checks)
        .innerJoin(s.workItemRevisions, eq(s.workItemRevisions.id, s.checks.revisionId))
        .where(eq(s.workItemRevisions.workItemId, id))
        .orderBy(s.checks.createdAt);
      const events = await eventsOf(id, "first_draft");
      expect(events.map((e) => e.rule)).toEqual(await appliedIn(checks[0]?.id as string));
      expect(new Set(events.map((e) => e.checkId))).toEqual(new Set([checks[0]?.id]));
    }
  });

  it("follow the results: the exact rules first, then the model's", async () => {
    const id = await newEmail(email(RUDE));
    const release = hold(breaks({ "COMM-TONE-01": "Hurry up" }));
    const { checkId } = await post(`/work-items/${id}/check`);
    const judged = aiRules("email").map((rule) => rule.id);
    const early = (await eventsOf(id)).map((e) => e.rule);
    expect(early).toEqual(await appliedIn(checkId));
    expect(early.filter((rule) => judged.includes(rule))).toEqual([]);
    await release();
    const all = await eventsOf(id);
    expect(all.map((e) => e.rule)).toEqual([...early, ...judged].sort());
    expect(new Set(all.map((e) => e.occurredAt.getTime())).size).toBe(1);
    expect(await drafts(id, "COMM-TONE-01")).toEqual(["COMM-TONE-01 error counted"]);
  });

  it("still come from the first check when a later one overtakes it", async () => {
    const id = await newEmail(email(RUDE));
    const release = hold((prompt) =>
      prompt.includes(RUDE) ? breaks({ "COMM-TONE-01": "Hurry up" })(prompt) : {},
    );
    const { checkId } = await post(`/work-items/${id}/check`);
    await save(id, email());
    await post(`/work-items/${id}/check`);
    await release();
    const events = await eventsOf(id, "first_draft");
    expect(new Set(events.map((e) => e.checkId))).toEqual(new Set([checkId]));
    expect(await drafts(id, "COMM-TONE-01")).toEqual(["COMM-TONE-01 error counted"]);
  });

  it("are completed by a retry after the model failed, and only by that", async () => {
    const { statement } = ruleOf("COMM-TONE-01");
    verdict = (prompt) => (prompt.includes(statement) ? away() : {});
    const id = await newEmail(email(RUDE));
    expect((await run(id)).status).toBe("failed");
    const before = await eventsOf(id);
    expect(before.map((e) => e.rule)).not.toContain("COMM-TONE-01");
    expect(before.map((e) => e.rule)).toContain("COMM-DIS-02");
    // Now it would also call another rule broken, but that one has its result.
    verdict = breaks({ "COMM-TONE-01": "Hurry up", "COMM-DIS-02": "ledger" });
    const { status, checkId } = await run(id);
    expect(status).toBe("done");
    const after = await eventsOf(id);
    expect(after.filter((e) => e.rule !== "COMM-TONE-01")).toEqual(before);
    expect(await drafts(id, "COMM-TONE-01")).toEqual(["COMM-TONE-01 error counted"]);
    expect(new Set(after.map((e) => e.occurredAt.getTime())).size).toBe(1);

    await Promise.all([1, 2].map(() => runCheck(firm.main.db, model.ai, junior(), checkId)));
    await run(id);
    expect(await eventsOf(id)).toEqual(after);
  });

  it("stay incomplete when the first check never got a result for a rule", async () => {
    verdict = away;
    const id = await newEmail(email(RUDE));
    await run(id);
    const before = await eventsOf(id);
    verdict = followsAll;
    await revise(id, email());
    await run(id, "submit");
    expect(await eventsOf(id)).toEqual(before);
    expect(await drafts(id, "COMM-TONE-01")).toEqual([]);
  });

  it("keep the status from when the check ran", async () => {
    await setScored(false, "COMM-CONF-03");
    const unscored = await newEmail(email(INTERNAL));
    // Scored while the model is busy: this check began before that.
    await setScored(false, "COMM-STR-03");
    const release = hold(followsAll);
    await post(`/work-items/${unscored}/check`);
    await setScored(true);
    await release();
    expect(await drafts(unscored, "COMM-CONF-03")).toEqual(["COMM-CONF-03 error not_scored"]);
    expect(await drafts(unscored, "COMM-STR-03")).toEqual(["COMM-STR-03 correct not_scored"]);

    const scored = await newEmail(email(INTERNAL));
    await run(scored);
    await setScored(false);
    await run(scored, "submit");
    expect(await drafts(scored, "COMM-CONF-03")).toEqual(["COMM-CONF-03 error counted"]);
  });
});

describe("coaching events", () => {
  it.each([
    [0, "fixed_after_flag"],
    [1, "fixed_after_question"],
    [2, "fixed_after_pointer"],
  ])("say how a problem was fixed after level %i: %s", async (reached, outcome) => {
    const { id, threadId } = await begin(INTERNAL);
    await climb(threadId, reached);
    expect(await coaching(id)).toEqual([]);
    await revise(id, email());
    expect(await coaching(id)).toEqual([`COMM-CONF-03 ${outcome} counted`]);
    const [event] = (await eventsOf(id, "coaching")) as [Event];
    const [thread] = await db
      .select()
      .from(s.mentorThreads)
      .where(eq(s.mentorThreads.id, threadId));
    const [draft] = (await eventsOf(id, "first_draft")) as [Event];
    // From the check that found it, at the time it closed.
    expect(event).toMatchObject({
      ...{ threadId, checkId: draft.checkId, occurredAt: thread?.closedAt, result: null },
      ...{ ruleVersionId: thread?.ruleVersionId, skill: "comm.confidentiality" },
      ...{ juniorId: firm.ids.junior, organizationId: firm.organizationId },
    });
  });

  it("say what was revealed, short on time or submitted while open", async () => {
    const revealed = await begin(INTERNAL);
    await climb(revealed.threadId, 3);
    const hurried = await begin(INTERNAL);
    await Promise.all([1, 2, 3].map(() => short(hurried.threadId)));
    const submitted = await begin(INTERNAL);
    await run(submitted.id, "submit");
    const ids = [revealed.id, hurried.id, submitted.id];
    const expected = ["revealed", "short_on_time", "overridden"].map(
      (outcome) => `COMM-CONF-03 ${outcome} counted`,
    );
    expect(await coaching(ids)).toEqual(expected);
    // Help afterwards, a fix, and submitting don't change what is written.
    await short(submitted.threadId);
    for (const { id } of [revealed, hurried]) await revise(id, email(), "submit");
    expect(await coaching(ids)).toEqual(expected);
  });

  it("go when a fixed problem comes back, and come again when it closes", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, email());
    const [first] = (await eventsOf(id, "coaching")) as [Event];
    await revise(id, email("Per B-1 there is a question."));
    expect(await coaching(id)).toEqual([]);
    await revise(id, email());
    const [second, ...more] = (await eventsOf(id, "coaching")) as [Event];
    expect(more).toEqual([]);
    expect(second).toMatchObject({ outcome: "fixed_after_flag", threadId });
    expect(second.occurredAt.getTime()).toBeGreaterThan(first.occurredAt.getTime());

    await revise(id, email(INTERNAL));
    await climb(threadId, 1);
    await revise(id, email());
    expect(await coaching(id)).toEqual(["COMM-CONF-03 fixed_after_question counted"]);
    await revise(id, email(INTERNAL), "submit");
    expect(await coaching(id)).toEqual(["COMM-CONF-03 overridden counted"]);
    expect(await drafts(id, "COMM-CONF-03")).toEqual(["COMM-CONF-03 error counted"]);
  });

  it("follow an outcome that changes while the conversation stays closed", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, email());
    const [before] = (await eventsOf(id, "coaching")) as [Event];
    await climb(threadId, 3);
    expect(await coaching(id)).toEqual(["COMM-CONF-03 fixed_after_flag counted"]);
    await revise(id, email(INTERNAL));
    expect(await eventsOf(id, "coaching")).toEqual([{ ...before, outcome: "revealed" }]);
  });

  it("are never written for 'fine as it is'", async () => {
    verdict = breaks({ "COMM-TONE-01": "Hurry up" }, { confidence: "low" });
    const pressed = await begin(RUDE);
    await fine(pressed.threadId);
    const submitted = await begin(RUDE);
    await run(submitted.id, "submit");
    const changedMind = await begin(RUDE);
    verdict = followsAll;
    await revise(changedMind.id, email(RUDE, "[TWB-FY26] The ledger"));
    const ids = [pressed.id, submitted.id, changedMind.id];
    const threads = await db
      .select({ outcome: s.mentorThreads.outcome })
      .from(s.mentorThreads)
      .where(inArray(s.mentorThreads.workItemId, ids));
    expect(threads).toEqual(times(3, { outcome: "fine_as_it_is" }));
    expect(await coaching(ids)).toEqual([]);
  });

  it("of an uncertain finding are not scored, also when it was really fixed", async () => {
    verdict = breaks({ "COMM-TONE-01": "Hurry up" }, { confidence: "medium" });
    const fixed = await begin(RUDE);
    const hurried = await begin(RUDE);
    await short(hurried.threadId);
    verdict = followsAll;
    await revise(fixed.id, email());
    expect(await coaching([fixed.id, hurried.id])).toEqual([
      "COMM-TONE-01 fixed_after_flag not_scored",
      "COMM-TONE-01 short_on_time not_scored",
    ]);
  });

  it("of an unscored rule are not scored, by what it was when the check ran", async () => {
    await setScored(false, "COMM-CONF-03");
    const unscored = await begin(INTERNAL);
    await setScored(true);
    const scored = await begin(INTERNAL);
    await setScored(false, "COMM-CONF-03");
    for (const { threadId } of [unscored, scored]) await short(threadId);
    expect(await coaching([unscored.id, scored.id])).toEqual([
      "COMM-CONF-03 short_on_time not_scored",
      "COMM-CONF-03 short_on_time counted",
    ]);
  });

  it("wait for the admin when the problem is disputed", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await openDispute(threadId);
    await short(threadId);
    await revise(id, email());
    await run(id, "submit");
    expect(await coaching(id)).toEqual([]);
  });

  it("are replaced when a dispute about a closed conversation is upheld", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await short(threadId);
    await openDispute(threadId);
    expect(await coaching(id)).toEqual(["COMM-CONF-03 short_on_time counted"]);
    // Deciding is M8.3: it sets the outcome, and then calls this.
    for (const _ of [1, 2]) {
      await asSystem(firm.main.db, firm.organizationId, async (tx) => {
        const outcome = "disputed_upheld";
        await tx.update(s.mentorThreads).set({ outcome }).where(eq(s.mentorThreads.id, threadId));
        await recordCoaching(tx, threadId);
      });
      expect(await coaching(id)).toEqual(["COMM-CONF-03 disputed_upheld counted"]);
    }
  });
});

describe("an upheld dispute", () => {
  const RULE = "COMM-CONF-03";
  const CORRECTED = [`${RULE} correct corrected`];
  const STILL = [`${RULE} error counted`];

  it("corrects the first draft once, and no later step undoes it", async () => {
    const { id, threadId } = await begin(INTERNAL);
    const others = (await eventsOf(id)).filter((e) => e.rule !== RULE);
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(true);
    const after = await eventsOf(id);
    expect(await drafts(id, RULE)).toEqual(CORRECTED);
    expect(after.filter((e) => e.rule !== RULE)).toEqual(others);
    expect(await uphold(threadId)).toBe(true);
    await revise(id, email("Per B-1 there is a question."));
    await run(id, "submit");
    expect(await eventsOf(id, "first_draft")).toEqual(after);
  });

  it("speaks for every place of the check it was about", async () => {
    const { id, threadId } = await begin("Per C-2 and B-1 there is a question.");
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(true);
    expect(await drafts(id, RULE)).toEqual(CORRECTED);
  });

  it("leaves an uncertain finding out of every rate", async () => {
    verdict = breaks({ "COMM-TONE-01": "Hurry up" }, { confidence: "medium" });
    const { id, threadId } = await begin(RUDE);
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(true);
    expect(await drafts(id, "COMM-TONE-01")).toEqual(["COMM-TONE-01 correct not_scored"]);
  });

  it.each([
    ["the same words, with other text changed", INTERNAL, `${INTERNAL} And another one.`, true],
    ["the same words, submitted", INTERNAL, INTERNAL, true],
    ["both places are still there", "Per C-2 and B-1.", "Per C-2 and B-1. Thanks.", true],
    ["the first draft's words were replaced", INTERNAL, "Per B-1 there is a question.", false],
    ["the first draft's place was fixed", INTERNAL, "A question.\n\nThe ledger is B-1.", false],
    ["one of two places was fixed", "Per C-2 and B-1.", "Per C-2 and the ledger.", false],
    ["one of two equal places was fixed", "Per C-2.\n\nSee C-2.", "Per it.\n\nSee C-2.", false],
    ["another place comes first now", INTERNAL, `See B-1.\n\n${INTERNAL}`, false],
  ])("about a later check: %s", async (_, before, after, corrects) => {
    const { id, threadId } = await begin(before);
    await revise(id, email(after), before === after ? "submit" : "check");
    if (before === after) {
      // The submit closed it; the dispute is about the submit's finding.
      expect(await coaching(id)).toEqual([`${RULE} overridden counted`]);
    }
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(corrects);
    expect(await drafts(id, RULE)).toEqual(corrects ? CORRECTED : STILL);
  });

  it("about a later check: the same thing is still missing", async () => {
    const { id, threadId } = await begin(AMOUNT);
    await revise(id, email(`${AMOUNT} More follows.`));
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(true);
    expect(await drafts(id, "COMM-DIS-01")).toEqual(["COMM-DIS-01 correct corrected"]);
  });

  it("about a later check: the model quotes other words of the same text", async () => {
    verdict = breaks({ "COMM-TONE-01": "Hurry up" });
    const { id, threadId } = await begin(RUDE);
    verdict = breaks({ "COMM-TONE-01": "Hurry up with the ledger" });
    await revise(id, email(RUDE, "[TWB-FY26] The ledger"));
    await openDispute(threadId);
    expect(await uphold(threadId)).toBe(true);
    expect(await drafts(id, "COMM-TONE-01")).toEqual(["COMM-TONE-01 correct corrected"]);
  });

  it("about a later check of a workpaper: by row, not by its number", async () => {
    const blank = { description: "Petty cash", source: "" };
    const revised = async (first: WorkpaperContent, next: WorkpaperContent) => {
      const id = await newWorkpaper(first);
      const [thread] = (await run(id)).threads as [Thread];
      await replaceWorkpaper(firm.main.db, junior(), id, next);
      await run(id);
      await openDispute(thread.id);
      await uphold(thread.id);
      return drafts(id, "WP-REF-03");
    };
    const first = workpaper([line(10), line(11, blank)]);
    const moved = workpaper([line(10), line(11), line(12, blank)]);
    expect(await revised(first, moved)).toEqual(["WP-REF-03 correct corrected"]);
    const another = workpaper([line(10, { source: "" }), line(11, { description: "Petty cash" })]);
    expect(await revised(first, another)).toEqual(["WP-REF-03 error counted"]);
  });

  it("changes nothing when the first draft had no such problem", async () => {
    const id = await newEmail();
    await run(id);
    const [thread] = (await revise(id, email(INTERNAL))).threads as [Thread];
    await openDispute(thread.id);
    expect(await uphold(thread.id)).toBe(false);
    expect(await drafts(id, RULE)).toEqual([`${RULE} correct counted`]);
  });

  it("about a later check whose text is gone changes nothing", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, email(`${INTERNAL} And another one.`));
    await openDispute(threadId);
    await db
      .update(s.workItemRevisions)
      .set({ content: null })
      .where(eq(s.workItemRevisions.workItemId, id));
    expect(await uphold(threadId)).toBe(false);
    expect(await drafts(id, RULE)).toEqual(STILL);
  });

  it("must be upheld, and corrected by the system: anyone else gets an error", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await openDispute(threadId);
    const [dispute] = await db
      .select({ id: s.disputes.id })
      .from(s.disputes)
      .innerJoin(s.findings, eq(s.findings.id, s.disputes.findingId))
      .innerJoin(s.evidenceEvents, eq(s.evidenceEvents.checkId, s.findings.checkId))
      .where(eq(s.evidenceEvents.workItemId, id));
    const disputeId = dispute?.id as string;
    const bySystem = asSystem(firm.main.db, firm.organizationId, (tx) =>
      correctFirstDraft(tx, disputeId),
    );
    await expect(bySystem).rejects.toThrow("not an upheld dispute");
    await db.update(s.disputes).set({ status: "upheld" }).where(eq(s.disputes.id, disputeId));
    const byAdmin = asPerson(firm.main.db, personOf("admin", "admin"), (tx) =>
      correctFirstDraft(tx, disputeId),
    );
    await expect(byAdmin).rejects.toThrow("not an upheld dispute");
    expect(await drafts(id, RULE)).toEqual(STILL);
  });
});

describe("events and what caused them", () => {
  /** No event can be stored for this rule while `during` runs. */
  async function refusing(kind: string, during: () => Promise<void>) {
    await db.execute(
      sql.raw(`create function refuse_event() returns trigger language plpgsql as
      $$ begin raise exception 'refused'; end $$`),
    );
    await db.execute(
      sql.raw(`create trigger refuse_event before insert on evidence_events
      for each row when (new.kind = '${kind}') execute function refuse_event()`),
    );
    try {
      await during();
    } finally {
      await db.execute(sql`drop trigger refuse_event on evidence_events`);
      await db.execute(sql`drop function refuse_event()`);
    }
  }

  it("are stored together or not at all: a check", async () => {
    const id = await newEmail(email(INTERNAL));
    await refusing("first_draft", async () => {
      const { status, checkId } = await run(id);
      expect(status).toBe("failed");
      expect(await appliedIn(checkId)).toEqual([]);
    });
    const { status, checkId } = await run(id);
    expect(status).toBe("done");
    expect((await eventsOf(id)).map((e) => e.rule)).toEqual(await appliedIn(checkId));
  });

  it("are stored together or not at all: a conversation", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await refusing("coaching", async () => {
      const res = await firm.call("junior", "POST", `/threads/${threadId}/short-on-time`);
      expect(res.status).toBe(500);
      expect((await newest(id)).threads).toMatchObject([{ state: "open", level: 0 }]);
    });
    await short(threadId);
    expect(await coaching(id)).toEqual([`COMM-CONF-03 short_on_time counted`]);
  });
});

describe("who can read events", () => {
  it("is the junior they are about, and nobody else", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await short(threadId);
    await openDispute(threadId);
    const seenBy = (who: Who, role: Person["role"]) =>
      asPerson(firm.main.db, personOf(who, role), (tx) =>
        tx
          .select({ id: s.evidenceEvents.id, item: s.evidenceEvents.workItemId })
          .from(s.evidenceEvents),
      );
    const mine = (await seenBy("junior", "junior")).filter(({ item }) => item === id);
    expect(mine).toHaveLength((await eventsOf(id)).length);
    expect(mine.length).toBeGreaterThan(8);
    for (const [who, role] of [
      ["manager", "manager"],
      ["otherManager", "manager"],
      ["admin", "admin"],
      ["otherJunior", "junior"],
      ["outsider", "admin"],
    ] as const) {
      expect(await seenBy(who, role), who).toEqual([]);
    }
  });
});
