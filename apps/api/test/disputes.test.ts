/**
 * Dispute review and rule health (M8.3), over HTTP as an admin calls it: what the queue shows
 * and hides, what a decision does to the junior's conversation and numbers, and what the
 * counts per rule say.
 */
import { readFileSync } from "node:fs";
import {
  type EmailContent,
  lastFinishedMonth,
  parsePlaybookYaml,
  type Rule,
  wholeMonths,
} from "@groundwork/core";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import * as s from "../src/db/schema.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

type JudgeAnswer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let verdict: JudgeAnswer = () => ({});
const firm = createTestFirm("disputes-test", fakeJudge((prompt) => verdict(prompt)).ai);
const { db } = firm.owner;
const file = new URL("../../../data/firm/playbook.yaml", import.meta.url);
const playbook = parsePlaybookYaml(readFileSync(file, "utf8"));
const ruleOf = (id: string) => playbook.rules.find((rule) => rule.id === id) as Rule;
/** Finds "C-2" and "B-1" in an email to a client. */
const RULE = "COMM-CONF-03";

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  await loadRegister(db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
afterAll(() => firm.tearDown());

let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  verdict = () => ({});
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  // Every test starts without work, with the playbook as it was loaded and scored.
  await db.delete(s.workItems).where(eq(s.workItems.organizationId, firm.organizationId));
  for (const table of [s.evidenceEvents, s.skillSnapshots, s.readinessReports]) {
    await db.delete(table).where(eq(table.organizationId, firm.organizationId));
  }
  await db
    .delete(s.ruleVersions)
    .where(
      and(
        eq(s.ruleVersions.organizationId, firm.organizationId),
        sql`${s.ruleVersions.version} > 1`,
      ),
    );
  await db
    .update(s.rules)
    .set({ enabled: true })
    .where(eq(s.rules.organizationId, firm.organizationId));
  await db
    .update(s.ruleVersions)
    .set({ scored: true })
    .where(eq(s.ruleVersions.organizationId, firm.organizationId));
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

// --- Work, and what the junior does --------------------------------------------------------

const SIGNATURE = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const PLAIN = "Thank you for the ledger.";
const INTERNAL = "Per C-2 there is a question.";
const TWO_PLACES = "Per C-2 and B-1 there is a question.";
const RUDE = "Hurry up with the ledger.";
/** An email with no problems but those in the sentence. */
const email = (sentence = PLAIN): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  subject: "[TWB-FY26] Ledger",
  body: `Dear Ben,\n${sentence}\n\n${SIGNATURE}\n\n${NOTICE}`,
  attachments: [],
});
/** Five problems, of which three are open. */
const FLAWED = { ...email(), subject: "Ledger", body: "Dear Ben,\nPer C-2 it is €4,200.\n\nThx" };

type Thread = {
  id: string;
  state: string;
  level: number;
  nextLevel: number | null;
  exampleFirst: boolean;
  outcome: string | null;
  dispute: string | null;
  messages: { level: number; text: string }[];
};
type View = { checkId: string; status: string; threads: Thread[] };
const ok = async <T>(res: Response, status = 200) => {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
};
const refusal = async (res: Response) => {
  const { error } = (await res.json()) as { error: { code: string } };
  return [res.status, error.code];
};

const newest = async (id: string, who: Who = "junior") =>
  ok<View>(await firm.call(who, "GET", `/work-items/${id}/check`));
async function run(id: string, action: "check" | "submit" = "check", who: Who = "junior") {
  await ok(await firm.call(who, "POST", `/work-items/${id}/${action}`));
  await firm.background.idle();
  return newest(id, who);
}
async function newEmail(content = email(INTERNAL), who: Who = "junior") {
  const item = { type: "email", engagement: "TWB-FY26", content };
  return (await ok<{ id: string }>(await firm.call(who, "POST", "/work-items", item), 201)).id;
}
async function revise(id: string, content: EmailContent, action: "check" | "submit" = "check") {
  const item = await firm.call("junior", "GET", `/work-items/${id}`);
  const { updatedAt } = await ok<{ updatedAt: string }>(item);
  await ok(await firm.call("junior", "PUT", `/work-items/${id}`, { content, updatedAt }));
  return run(id, action);
}
const act = async (threadId: string, method: string, path: string, body?: unknown) =>
  ok<View>(await firm.call("junior", method, `/threads/${threadId}/${path}`, body));
const short = (threadId: string) => act(threadId, "POST", "short-on-time");
const dispute = (threadId: string, reason?: string) =>
  act(threadId, "POST", "dispute", reason === undefined ? {} : { reason });
const threadIn = (view: View, id: string) => view.threads.find((one) => one.id === id) as Thread;

/** A checked email with one problem, disputed. */
async function disputed(sentence = INTERNAL, reason?: string) {
  const id = await newEmail(email(sentence));
  const view = await run(id);
  expect(view.threads).toHaveLength(1);
  const threadId = (view.threads[0] as Thread).id;
  await dispute(threadId, reason);
  return { id, threadId, disputeId: await disputeOf(id) };
}
async function disputeOf(workItemId: string) {
  const [row] = await db.execute<{ id: string }>(sql`select d.id from disputes d
    join findings f on f.id = d.finding_id join checks c on c.id = f.check_id
    join work_item_revisions r on r.id = c.revision_id where r.work_item_id = ${workItemId}`);
  return row?.id as string;
}
const stored = async (disputeId: string) =>
  (await db.select().from(s.disputes).where(eq(s.disputes.id, disputeId)))[0];

// --- What an admin does ----------------------------------------------------------------------

const decide = (id: string, decision: string, who: Who = "admin") =>
  firm.call(who, "PUT", `/admin/disputes/${id}`, { decision });
const uphold = async (id: string) => ok(await decide(id, "upheld"));
const reject = async (id: string) => ok(await decide(id, "rejected"));

const Place = z.strictObject({
  id: z.uuid(),
  kind: z.enum(["problem", "question"]),
  location: z.string(),
  span: z.unknown(),
  quote: z.string().nullable(),
});
const Item = z.strictObject({
  id: z.uuid(),
  status: z.enum(["open", "upheld", "rejected", "expired"]),
  disputedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().nullable(),
  rule: z.strictObject({
    ...{ id: z.string(), version: z.int(), newestVersion: z.int() },
    // The admin's own playbook.
    rule: z.record(z.string(), z.unknown()),
  }),
  type: z.enum(["email", "workpaper"]),
  content: z.unknown(),
  places: z.array(Place),
});
const Page = z.strictObject({ items: z.array(Item), next: z.uuid().nullable() });
/** Any field that isn't listed above fails here. */
const queue = async (search = "", who: Who = "admin") =>
  Page.parse(await ok(await firm.call(who, "GET", `/admin/disputes${search}`)));
const idsIn = async (search = "") => (await queue(search)).items.map(({ id }) => id);

type Health = {
  month: string;
  rules: {
    id: string;
    version: number;
    enabled: boolean;
    opportunities: number | null;
    findings: number | null;
    disputes: number;
    waiting: number;
    upheld: number;
    falseAlarms: { rate: number; range: { low: number; high: number } } | null;
    hardForEveryone: boolean;
  }[];
};
const health = async () => ok<Health>(await firm.call("admin", "GET", "/admin/rules/health"));
const healthOf = async (id = RULE) => (await health()).rules.find((rule) => rule.id === id);

// --- What was stored ---------------------------------------------------------------------------

/** "first_draft error counted", for the disputed rule. */
async function events(workItemId: string, rule = RULE) {
  const rows = await db
    .select({ key: s.rules.key, event: s.evidenceEvents })
    .from(s.evidenceEvents)
    .innerJoin(s.rules, eq(s.rules.id, s.evidenceEvents.ruleId))
    .where(eq(s.evidenceEvents.workItemId, workItemId));
  return rows
    .filter(({ key }) => key === rule)
    .map(({ event }) => `${event.kind} ${event.result ?? event.outcome} ${event.status}`)
    .sort()
    .reverse();
}
type Skill = { skill: { id: string }; opportunities: number; problems: number };
const skillNow = async () => {
  const path = "/me/progress";
  const { skills } = await ok<{ skills: Skill[] }>(await firm.call("junior", "GET", path));
  const { opportunities, problems } = skills.find(
    (one) => one.skill.id === ruleOf(RULE).skill,
  ) as Skill;
  return `${problems}/${opportunities}`;
};
const clearText = (workItemId: string) =>
  db.transaction(async (tx) => {
    await tx
      .update(s.workItemRevisions)
      .set({ content: null })
      .where(eq(s.workItemRevisions.workItemId, workItemId));
    await tx.execute(sql`update disputes set reason = null
      where organization_id = ${firm.organizationId}`);
  });

/** More juniors of this firm, each with a checked email in which the rule found this much. */
async function others(problems: boolean[]) {
  const [version] = await db
    .select({ id: s.ruleVersions.id })
    .from(s.ruleVersions)
    .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
    .where(and(eq(s.rules.organizationId, firm.organizationId), eq(s.rules.key, RULE)));
  const [engagement] = await db
    .select()
    .from(s.engagements)
    .where(eq(s.engagements.organizationId, firm.organizationId));
  const { organizationId } = firm;
  for (const [i, hasProblem] of problems.entries()) {
    const address = `extra${i}@disputes-test.test`;
    const [user] = await db
      .insert(s.users)
      .values({ name: `extra${i}`, email: address })
      .onConflictDoUpdate({ target: s.users.email, set: { name: `extra${i}` } })
      .returning();
    const juniorId = user?.id as string;
    await db
      .insert(s.members)
      .values({ organizationId, userId: juniorId, role: "junior" })
      .onConflictDoNothing();
    const own = { organizationId, juniorId };
    const [item] = await db
      .insert(s.workItems)
      .values({ ...own, engagementId: engagement?.id as string, type: "email" })
      .returning();
    const [revision] = await db
      .insert(s.workItemRevisions)
      .values({ ...own, workItemId: item?.id as string, number: 1, content: {} })
      .returning();
    const [check] = await db
      .insert(s.checks)
      .values({ ...own, revisionId: revision?.id as string, trigger: "check", status: "done" })
      .returning();
    const about = { ...own, checkId: check?.id as string, ruleVersionId: version?.id as string };
    await db.insert(s.opportunities).values(about);
    const finding = { ...about, kind: "problem" as const, location: "email.body" };
    // Two places are one problem.
    if (hasProblem) await db.insert(s.findings).values([finding, finding]);
  }
}

// -------------------------------------------------------------------------------------------------

describe("what waits for the junior", () => {
  const waiting = async (who: Who) =>
    (await ok<{ waiting: unknown[] }>(await firm.call(who, "GET", "/me/waiting"))).waiting;

  it.each([uphold, reject])("is an answer to their dispute, not which one", async (decideIt) => {
    const { id, disputeId } = await disputed();
    expect(await waiting("junior")).toEqual([]);
    await decideIt(disputeId);
    const line = { kind: "dispute_answered", count: 1, workItemId: id };
    expect(await waiting("junior")).toEqual([line]);
    // A manager never hears of it.
    expect(await waiting("manager")).toEqual([]);
    // Working on it again means that they were there.
    await revise(id, email("Something else."));
    expect(await waiting("junior")).toEqual([]);
  });

  it("goes away after a week, for submitted work too", async () => {
    const { id, disputeId } = await disputed();
    await run(id, "submit");
    await reject(disputeId);
    expect(await waiting("junior")).toHaveLength(1);
    await db
      .update(s.disputes)
      .set({ decidedAt: sql`now() - interval '7 days 1 minute'` })
      .where(eq(s.disputes.id, disputeId));
    expect(await waiting("junior")).toEqual([]);
  });
});

describe("the queue", () => {
  it("shows the rule, every place, the text and the reason, and nothing about whose it is", async () => {
    const { id, threadId, disputeId } = await disputed(TWO_PLACES, "Both are in the letter.");
    const { items, next } = await queue();
    expect(next).toBeNull();
    expect(items).toMatchObject([
      {
        ...{ id: disputeId, status: "open", reason: "Both are in the letter.", type: "email" },
        rule: { id: RULE, version: 1, newestVersion: 1, rule: { title: ruleOf(RULE).title } },
        content: email(TWO_PLACES),
      },
    ]);
    expect(items[0]?.places.map(({ quote }) => quote).sort()).toEqual(["B-1", "C-2"]);
    const raw = await (await firm.call("admin", "GET", "/admin/disputes")).text();
    const { messages } = threadIn(await newest(id), threadId);
    expect(messages.length).toBeGreaterThan(1);
    for (const secret of [
      ...[firm.ids.junior, "junior@", id, threadId, "juniorId", "thread", "messages"],
      ...messages.map(({ text }) => text),
    ]) {
      expect(raw, secret).not.toContain(secret);
    }
  });

  it("shows only the places of the disputed rule, in the revision it was found in", async () => {
    const id = await newEmail(FLAWED);
    const view = await run(id);
    const quoted = async () => (await queue()).items[0]?.places.map(({ quote }) => quote);
    const [row] = await db.execute<{ id: string }>(sql`select t.id from mentor_threads t
      join rules r on r.id = t.rule_id where t.work_item_id = ${id} and r.key = ${RULE}`);
    expect(view.threads.length).toBeGreaterThan(3);
    await dispute(row?.id as string);
    expect(await quoted()).toEqual(["C-2"]);
    await revise(id, email("Per B-1 there is another one."));
    expect(await quoted()).toEqual(["C-2"]);
    expect((await queue()).items[0]?.content).toEqual(FLAWED);
  });

  it("keeps the version the work was judged by", async () => {
    await disputed();
    const rule = { ...ruleOf(RULE), title: "Another title" };
    const path = `/admin/playbook/rules/${RULE}`;
    await ok(await firm.call("admin", "PUT", path, { version: 1, rule }));
    expect((await queue()).items[0]?.rule).toMatchObject({
      ...{ version: 1, newestVersion: 2, rule: { title: ruleOf(RULE).title } },
    });
  });

  it("comes in pages: the longest waiting first, then the newest decision", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await disputed()).disputeId);
    const first = await queue("?limit=2");
    expect([first.items.map(({ id }) => id), first.next]).toEqual([ids.slice(0, 2), ids[1]]);
    expect(await idsIn(`?limit=2&after=${first.next}`)).toEqual(ids.slice(2));
    // The last one of a page can be decided before the next page is read.
    await uphold(ids[1] as string);
    expect(await idsIn(`?limit=2&after=${first.next}`)).toEqual(ids.slice(2));
    await reject(ids[0] as string);
    expect(await idsIn()).toEqual(ids.slice(2));
    expect(await idsIn("?status=decided")).toEqual([ids[1], ids[0]]);
    expect(await idsIn(`?status=decided&after=${ids[1]}`)).toEqual([ids[0]]);
    expect((await queue("?status=decided")).items.map(({ status }) => status)).toEqual([
      ...["upheld", "rejected"],
    ]);
  });

  it.each(["status=all", "limit=0", "limit=101", "after=x"])("refuses ?%s", async (search) => {
    const res = await firm.call("admin", "GET", `/admin/disputes?${search}`);
    expect(await refusal(res)).toEqual([422, "invalid_input"]);
  });

  it("is for admins, and each firm has its own", async () => {
    const { disputeId, threadId } = await disputed();
    for (const who of ["junior", "otherJunior", "manager", "otherManager"] as const) {
      const calls = [
        firm.call(who, "GET", "/admin/disputes"),
        firm.call(who, "GET", "/admin/rules/health"),
        decide(disputeId, "upheld", who),
      ];
      for (const call of calls) expect(await refusal(await call), who).toEqual([403, "forbidden"]);
    }
    expect(await queue("", "outsider")).toEqual({ items: [], next: null });
    for (const id of [disputeId, threadId, "nope"]) {
      const res = await decide(id, "upheld", "outsider");
      expect(await refusal(res)).toEqual([404, "dispute_not_found"]);
    }
    expect(await refusal(await decide(disputeId, "maybe"))).toEqual([422, "invalid_input"]);
    expect(await stored(disputeId)).toMatchObject({ status: "open", decidedBy: null });
  });
});

describe("a dispute whose text was deleted", () => {
  it("can't be decided any more, and says so instead of waiting for ever", async () => {
    const { id, threadId, disputeId } = await disputed(INTERNAL, "It is in the letter.");
    await clearText(id);
    expect(await idsIn()).toEqual([]);
    expect((await queue("?status=expired")).items).toMatchObject([
      { id: disputeId, status: "expired", content: null, reason: null },
    ]);
    expect(await healthOf()).toMatchObject({ disputes: 1, waiting: 0, upheld: 0 });
    for (const decision of ["upheld", "rejected"]) {
      expect(await refusal(await decide(disputeId, decision))).toEqual([409, "dispute_expired"]);
    }
    expect(await stored(disputeId)).toMatchObject({ status: "open", decidedAt: null });
    expect(await events(id)).toEqual(["first_draft error counted"]);
    const [thread] = await db
      .select()
      .from(s.mentorThreads)
      .where(eq(s.mentorThreads.id, threadId));
    expect(thread).toMatchObject({ state: "disputed", outcome: null });
  });
});

describe("upholding", () => {
  it("changes the junior's estimate and the rule's false-alarm rate", async () => {
    await others([true, true, true, true, false]);
    const { id, disputeId } = await disputed(TWO_PLACES);
    await newEmail(email()).then((plain) => run(plain));
    expect(await skillNow()).toMatch(/^1\//);
    expect(await healthOf()).toMatchObject({
      ...{ opportunities: 7, findings: 5, disputes: 1, waiting: 1, upheld: 0 },
      falseAlarms: { rate: 0, range: { low: 0 } },
    });
    const before = await skillNow();
    await uphold(disputeId);
    expect(await skillNow()).toBe(before.replace("1/", "0/"));
    const after = await healthOf();
    expect(after).toMatchObject({
      ...{ opportunities: 7, findings: 5, disputes: 1, waiting: 0, upheld: 1 },
      falseAlarms: { rate: 0.2 },
    });
    expect(after?.falseAlarms?.range.low).toBeCloseTo(0.047, 2);
    expect(after?.falseAlarms?.range.high).toBeCloseTo(0.56, 2);
    expect(await events(id)).toEqual([
      ...["first_draft correct corrected", "coaching disputed_upheld counted"],
    ]);
  });

  it("closes the conversation for good, also when a later check finds it again", async () => {
    const { id, threadId, disputeId } = await disputed();
    await uphold(disputeId);
    /** The places follow the newest check that found it. Nothing else may change. */
    const talkIn = (view: View) => ({ ...threadIn(view, threadId), places: undefined });
    const closed = talkIn(await newest(id));
    expect(closed).toMatchObject({
      state: "closed",
      outcome: "disputed_upheld",
      dispute: "upheld",
    });
    expect(closed.messages.at(-1)).toMatchObject({ author: "mentor", text: UPHELD });
    expect(await stored(disputeId)).toMatchObject({
      ...{ status: "upheld", decidedBy: firm.ids.admin, decidedAt: expect.any(Date) },
    });
    expect(talkIn(await revise(id, email(`${INTERNAL} And more.`)))).toEqual(closed);
    expect(talkIn(await run(id, "submit"))).toEqual(closed);
    expect(await events(id)).toEqual([
      ...["first_draft correct corrected", "coaching disputed_upheld counted"],
    ]);
  });

  it.each([
    ["short on time", "short_on_time"],
    ["submitted as it was", "overridden"],
  ])("replaces how it had ended: %s", async (how, outcome) => {
    const id = await newEmail();
    const [{ id: threadId }] = (await run(id)).threads as [Thread];
    if (how === "short on time") await short(threadId);
    else await run(id, "submit");
    await dispute(threadId);
    expect(await events(id)).toContain(`coaching ${outcome} counted`);
    await uphold(await disputeOf(id));
    expect(await events(id)).toEqual([
      ...["first_draft correct corrected", "coaching disputed_upheld counted"],
    ]);
  });

  /** A dispute about work of the last finished month, whose numbers are frozen. */
  async function lastMonth() {
    const one = await disputed();
    const month = lastFinishedMonth(new Date());
    const occurredAt = new Date(`${month}-15T12:00:00Z`);
    await db
      .update(s.evidenceEvents)
      .set({ occurredAt })
      .where(eq(s.evidenceEvents.workItemId, one.id));
    await runSnapshots(firm.main.db, new Date(), undefined, firm.organizationId);
    // The month behind the manager's page, which doesn't send a number that rests on so few
    // checks (manager-visibility.test.ts).
    const problems = async () => {
      const [row] = await db
        .select({ problems: s.skillSnapshots.problems })
        .from(s.skillSnapshots)
        .innerJoin(s.skills, eq(s.skills.id, s.skillSnapshots.skillId))
        .where(
          and(
            eq(s.skillSnapshots.juniorId, firm.ids.junior),
            eq(s.skillSnapshots.month, `${month}-01`),
            eq(s.skills.key, ruleOf(RULE).skill),
          ),
        );
      return row?.problems;
    };
    expect(await problems()).toBe(1);
    return { ...one, month, problems };
  }

  it("corrects the month behind what the manager sees", async () => {
    const { disputeId, problems } = await lastMonth();
    await uphold(disputeId);
    expect(await problems()).toBe(0);
  });

  it("leaves a month in a final report as it was, but not the junior's live numbers", async () => {
    const { disputeId, problems, month } = await lastMonth();
    await db.insert(s.readinessReports).values({
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, content: {} },
      ...{ state: "final", periodStart: `${month}-01`, periodEnd: wholeMonths(month).to },
    });
    await uphold(disputeId);
    expect(await problems()).toBe(1);
    expect(await skillNow()).toMatch(/^0\//);
  });

  it("happens completely or not at all", async () => {
    const { id, threadId, disputeId, problems } = await lastMonth();
    await db.execute(
      sql.raw(`create function refuse_upheld() returns trigger language plpgsql as
      $$ begin raise exception 'refused'; end $$`),
    );
    // The last thing it writes.
    await db.execute(
      sql.raw(`create trigger refuse_upheld before insert on evidence_events
      for each row when (new.outcome = 'disputed_upheld'
        and new.organization_id = '${firm.organizationId}') execute function refuse_upheld()`),
    );
    try {
      expect((await decide(disputeId, "upheld")).status).toBe(500);
    } finally {
      await db.execute(sql`drop trigger refuse_upheld on evidence_events`);
      await db.execute(sql`drop function refuse_upheld()`);
    }
    expect(await stored(disputeId)).toMatchObject({ status: "open", decidedAt: null });
    expect(threadIn(await newest(id), threadId)).toMatchObject({ state: "disputed" });
    expect(await events(id)).toEqual(["first_draft error counted"]);
    expect(await problems()).toBe(1);
    await uphold(disputeId);
    expect(await problems()).toBe(0);
  });
});

describe("a decision", () => {
  it.each([
    ["upheld", "rejected"],
    ["rejected", "upheld"],
    ["upheld", "upheld"],
    ["rejected", "rejected"],
  ])("is made once: %s and %s at the same moment", async (one, other) => {
    const { id, threadId, disputeId } = await disputed();
    const answers = await Promise.all([decide(disputeId, one), decide(disputeId, other)]);
    expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
    const won = answers[0]?.status === 200 ? one : other;
    for (const res of answers) {
      if (res.status === 200) expect(await res.json()).toEqual({ id: disputeId, status: won });
      else expect(await refusal(res)).toEqual([409, "already_decided"]);
    }
    expect(await refusal(await decide(disputeId, one))).toEqual([409, "already_decided"]);
    expect(await stored(disputeId)).toMatchObject({ status: won });
    expect(threadIn(await newest(id), threadId)).toMatchObject({
      ...{ dispute: won, state: won === "upheld" ? "closed" : "open" },
    });
  });

  it("and the junior's own step at the same moment don't undo each other", async () => {
    const { id, threadId, disputeId } = await disputed();
    await Promise.all([reject(disputeId), short(threadId), run(id)]);
    expect(threadIn(await newest(id), threadId)).toMatchObject({
      ...{ state: "closed", outcome: "short_on_time", dispute: "rejected", level: 3 },
    });
    expect(await events(id)).toEqual([
      ...["first_draft error counted", "coaching short_on_time counted"],
    ]);
  });
});

const UPHELD = "An admin agrees with you. This is fine as it is.";
const REJECTED =
  "An admin looked at this, and the rule applies here. Asking doesn't count against you.";
const GO_ON = `${REJECTED} Let's go on from here.`;

describe("rejecting", () => {
  it.each([0, 1, 2])("lets the junior go on where they were, at level %i", async (reached) => {
    const id = await newEmail();
    const [{ id: threadId, nextLevel }] = (await run(id)).threads as [Thread];
    let next = nextLevel;
    while (next !== null && next <= reached) {
      next = threadIn(await act(threadId, "PUT", "level", { level: next }), threadId).nextLevel;
    }
    const { level } = threadIn(await newest(id), threadId);
    await dispute(threadId);
    await reject(await disputeOf(id));
    const thread = threadIn(await newest(id), threadId);
    expect(thread).toMatchObject({ state: "open", dispute: "rejected", outcome: null, level });
    // The answer, and then an ordinary flag, as for any conversation whose turn it is.
    expect(thread.messages.at(-2)).toMatchObject({ author: "mentor", text: GO_ON });
    expect(thread.messages.at(-1)).toMatchObject({
      ...{ level: 0, text: "Take another look at the first paragraph." },
    });
    expect(thread.nextLevel).toBe(next);
    expect(await events(id)).toEqual(["first_draft error counted"]);

    // It is still the first time this rule comes up, so the choice is there as before.
    expect(thread.exampleFirst).toBe(reached === 0);

    // Asking again changes nothing: one dispute per conversation.
    expect(threadIn(await dispute(threadId), threadId)).toEqual(thread);
    const fixed = threadIn(await revise(id, email()), threadId);
    expect(fixed).toMatchObject({
      state: "closed",
      outcome: expect.stringMatching(/^fixed_after/),
    });
  });

  it("closes one whose fix was shown in the meantime, like any 'short on time'", async () => {
    const { id, threadId, disputeId } = await disputed();
    await short(threadId);
    const before = threadIn(await newest(id), threadId);
    expect(before).toMatchObject({ state: "disputed", level: 3, outcome: null });
    await reject(disputeId);
    // It is over, so there is nothing to go on with.
    expect(threadIn(await newest(id), threadId)).toEqual({
      ...{ ...before, state: "closed", dispute: "rejected", outcome: "short_on_time" },
      messages: [...before.messages, expect.objectContaining({ level: 3, text: REJECTED })],
    });
    expect(await events(id)).toEqual([
      ...["first_draft error counted", "coaching short_on_time counted"],
    ]);
    expect(threadIn(await run(id, "submit"), threadId).outcome).toBe("short_on_time");
  });

  it("waits for a free place when three others are open", async () => {
    const id = await newEmail(FLAWED);
    const [{ id: threadId }] = (await run(id)).threads as [Thread];
    await dispute(threadId);
    await reject(await disputeOf(id));
    const view = await newest(id);
    const thread = threadIn(view, threadId);
    expect(thread).toMatchObject({ state: "waiting", dispute: "rejected" });
    expect(thread.messages.at(-1)).toMatchObject({ text: GO_ON });
    expect(view.threads.filter(({ state }) => state === "open")).toHaveLength(3);
  });

  it("closes one that was fixed in the meantime, and only answers", async () => {
    const { id, threadId, disputeId } = await disputed();
    const before = threadIn(await revise(id, email()), threadId);
    expect(before.state).toBe("disputed");
    await reject(disputeId);
    const after = threadIn(await newest(id), threadId);
    expect(after).toMatchObject({ state: "closed", outcome: "fixed_after_flag" });
    expect(after.messages).toEqual([
      ...before.messages,
      expect.objectContaining({ author: "mentor", text: REJECTED }),
    ]);
  });

  it("closes one that was submitted in the meantime as overridden", async () => {
    const { id, threadId, disputeId } = await disputed();
    await run(id, "submit");
    await reject(disputeId);
    expect(threadIn(await newest(id), threadId)).toMatchObject({
      ...{ state: "closed", outcome: "overridden" },
    });
  });

  it("reopens a fixed one whose problem came back while the admin was deciding", async () => {
    const id = await newEmail();
    const [{ id: threadId }] = (await run(id)).threads as [Thread];
    await revise(id, email());
    await dispute(threadId);
    await revise(id, email(INTERNAL));
    expect(threadIn(await newest(id), threadId).outcome).toBe("fixed_after_flag");
    await reject(await disputeOf(id));
    expect(threadIn(await newest(id), threadId)).toMatchObject({ state: "open", outcome: null });
    expect(await events(id)).toEqual(["first_draft error counted"]);
  });

  it("keeps an uncertain question a question", async () => {
    verdict = (prompt) =>
      prompt.includes(ruleOf("COMM-TONE-01").statement)
        ? { violated: true, quote: "Hurry up", confidence: "medium" }
        : {};
    const { id, threadId, disputeId } = await disputed(RUDE);
    await reject(disputeId);
    expect(threadIn(await newest(id), threadId)).toMatchObject({ state: "open", kind: "question" });
    const fine = threadIn(await act(threadId, "POST", "fine-as-it-is"), threadId);
    expect(fine).toMatchObject({ state: "closed", outcome: "fine_as_it_is" });
  });
});

describe("rule health", () => {
  it("lists every rule, and a rate only from 5 problems on", async () => {
    await others([true, true, true, true, false]);
    const { rules } = await health();
    expect(rules).toHaveLength(playbook.rules.length);
    expect(await healthOf()).toMatchObject({
      ...{ opportunities: 5, findings: 4, falseAlarms: null, hardForEveryone: false },
    });
  });

  it("counts a piece of work once, however often it was checked", async () => {
    await others([false, false, false, false, false]);
    const id = await newEmail(email(TWO_PLACES));
    await run(id);
    await revise(id, email(INTERNAL));
    await run(id, "submit");
    expect(await healthOf()).toMatchObject({ opportunities: 6, findings: 1 });
  });

  it("holds back what would be the error rate of fewer than 5 juniors, not the disputes", async () => {
    await others([true, true, true, true]);
    const { disputeId } = await disputed();
    // The fifth junior is this one.
    expect(await healthOf()).toMatchObject({ opportunities: 5, findings: 5 });
    await db.delete(s.workItems).where(sql`junior_id in
      (select id from users where email = 'extra0@disputes-test.test')`);
    for (let i = 0; i < 4; i++) await run(await newEmail());
    await uphold(disputeId);
    expect(await healthOf()).toMatchObject({
      ...{ opportunities: null, findings: null, falseAlarms: null, disputes: 1, upheld: 1 },
    });
  });

  it("starts again when an edit changes what is checked, not when it changes the words", async () => {
    await uphold((await disputed()).disputeId);
    let version = 1;
    const edit = async (over: Partial<Rule>) => {
      const rule = { ...ruleOf(RULE), ...over };
      const path = `/admin/playbook/rules/${RULE}`;
      await ok(await firm.call("admin", "PUT", path, { version, rule }));
      version += 1;
      const { version: now, upheld } = (await healthOf()) ?? {};
      expect(now).toBe(version);
      return upheld;
    };
    const words = {
      title: "Another title",
      severity: "minor" as const,
      source: { document: "CCS", section: "2.1" },
      questions: ["What would the client make of this?"],
    };
    expect(await edit(words)).toBe(1);
    expect(await edit({ ...words, statement: "Another requirement for the text." })).toBe(0);
    expect(await edit({ ...words, examples: { good: "Good.", bad: "Bad." } })).toBe(0);
    expect(await edit(words)).toBe(1);
  });

  it("puts the rules with upheld disputes first", async () => {
    await disputed("Thx for the ledger.");
    await uphold((await disputed()).disputeId);
    const { rules } = await health();
    expect(rules.slice(0, 2).map(({ id }) => id)).toEqual([RULE, "COMM-TONE-02"]);
  });
});

describe("switching a rule off", () => {
  const PATH = `/admin/playbook/rules/${RULE}/enabled`;
  const off = (body: object = {}) => firm.call("admin", "PUT", PATH, { enabled: false, ...body });

  it.each(["check", "submit"] as const)(
    "never counts as a problem the junior fixed, at the next %s",
    async (action) => {
      const id = await newEmail();
      const [{ id: threadId }] = (await run(id)).threads as [Thread];
      await ok(await off());
      const view = await revise(id, email(`${INTERNAL} And more.`), action);
      const thread = threadIn(view, threadId);
      expect(thread).toMatchObject({ state: "closed", outcome: "fine_as_it_is" });
      expect(thread.messages.at(-1)?.text).toBe("I looked at this again, and it's fine as it is.");
      expect(await events(id)).toEqual(["first_draft error counted"]);
    },
  );

  it("leaves a conversation about a rule that is on alone", async () => {
    const id = await newEmail();
    const [{ id: threadId }] = (await run(id)).threads as [Thread];
    expect(threadIn(await revise(id, email()), threadId).outcome).toBe("fixed_after_flag");
  });

  it("is refused for another version than the one the admin saw", async () => {
    expect(await refusal(await off({ version: 2 }))).toEqual([409, "rule_changed"]);
    expect(await healthOf()).toMatchObject({ enabled: true });
    await ok(await off({ version: 1 }));
    expect(await healthOf()).toMatchObject({ enabled: false });
  });
});
