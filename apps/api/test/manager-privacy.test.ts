/**
 * A junior's manager never learns that "short on time" or a dispute was used, not even as a
 * number (D-013, D-014, M5.5). The routes come from the app itself: a new one fails the first
 * test here until someone says how a manager would call it, and is then compared as well.
 */
import { readFileSync } from "node:fs";
import { lastFinishedMonth, parsePlaybookYaml } from "@groundwork/core";
import { eq, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Person } from "../src/auth/auth.js";
import { asPerson } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";
import { makeReliable } from "./reliable.js";

const firm = createTestFirm("manager-privacy");
const { db } = firm.owner;
const read = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");

const REASON = "This reference belongs in the email.";
const REVIEW_REASON = "Nobody greets a client like this.";
type View = {
  threads: { id: string; state: string; outcome: string | null; dispute: string | null }[];
  findings: { id: string; threadId: string }[];
  selfReview: object | null;
  lessHelp: { step: number }[];
};

const viewIn = async (res: Response) => {
  expect(res.status).toBe(200);
  return (await res.json()) as View;
};
const asJunior = async (method: string, path: string, body?: unknown) =>
  viewIn(await firm.call("junior", method, path, body));

/** An email with six problems, checked. */
async function checkedEmail(marks?: object[]) {
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "Ledger",
    body: "Dear Ben,\nPer C-2 and B-1 the total is €4,200.\n\nThx,\njunior",
    attachments: [],
  };
  const email = { type: "email", engagement: "TWB-FY26", content };
  const res = await firm.call("junior", "POST", "/work-items", email);
  const { id } = (await res.json()) as { id: string };
  const item = await firm.call("junior", "GET", `/work-items/${id}`);
  const { updatedAt } = (await item.json()) as { updatedAt: string };
  const selfReview = marks && { updatedAt, looksClean: false, marks };
  await asJunior("POST", `/work-items/${id}/check`, { selfReview });
  await firm.background.idle();
  return { id, view: await asJunior("GET", `/work-items/${id}/check`) };
}

/** What the junior is going to use both buttons on. */
let work: Awaited<ReturnType<typeof checkedEmail>>;
let hurried: string;
/** And a review of an AI draft with a mark, which they finish. */
let reviewed: { id: string; marks: { id: string }[] };
let disputed: string;
/** The last finished month, and two reports about it: a draft, and one the junior can read. */
const LAST = lastFinishedMonth(new Date());
const PERIOD = { from: LAST, to: LAST };
let sharedReport: string;
/** The junior's question about a number, which is answered. */
let question: string;

/** A frozen month, so that there is something to report. */
async function addReports() {
  const skills = await db
    .select({ skillId: s.skills.id })
    .from(s.skills)
    .where(eq(s.skills.organizationId, firm.organizationId));
  await db.insert(s.skillSnapshots).values(
    skills.map(({ skillId }) => ({
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, skillId },
      ...{ month: `${LAST}-01`, opportunities: 20, problems: 9 },
      trend: "no_clear_change" as const,
    })),
  );
  const add = async () => {
    const path = `/team/juniors/${firm.ids.junior}/reports`;
    const res = await firm.call("manager", "POST", path, PERIOD);
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const about = { skill: "comm.confidentiality", month: LAST, text: "Which checks were these?" };
  const asked = await firm.call("junior", "POST", "/me/number-questions", about);
  expect(asked.status).toBe(201);
  question = ((await asked.json()) as { id: string }).id;
  const reply = { text: "Let us look at them together." };
  const path = `/number-questions/${question}/answer`;
  expect((await firm.call("manager", "PUT", path, reply)).status).toBe(200);
  sharedReport = await add();
  expect((await firm.call("manager", "POST", `/reports/${sharedReport}/share`)).status).toBe(200);
  await add();
}

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, parsePlaybookYaml(read("playbook.yaml")), {
    CCS: read("client-communication-standard.md"),
  });
  await loadRegister(db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
  work = await checkedEmail();
  const [first, second] = work.view.threads;
  hurried = first?.id ?? "";
  // One with two places, so that an admin could see too much.
  const places = (id: string) => work.view.findings.filter((f) => f.threadId === id).length;
  disputed = work.view.threads.find((t) => places(t.id) === 2)?.id ?? "";
  if (disputed === hurried) hurried = second?.id ?? "";
  const started = await firm.call("junior", "POST", "/exercises/XE01/reviews");
  const { id } = (await started.json()) as { id: string };
  const marked = await firm.call("junior", "POST", `/draft-reviews/${id}/marks`, {
    place: { location: "email.body", span: { start: 0, end: 9 } },
    reason: REVIEW_REASON,
    certainty: "very_sure",
  });
  expect(marked.status).toBe(201);
  reviewed = (await marked.json()) as typeof reviewed;
  await addReports();
});
afterAll(() => firm.tearDown());

// --- Every route, as a manager would call it -----------------------------------------------

type Call = { path: string; body?: unknown; status: number; withoutCookie?: true };
/** Every route of the API: how a manager calls it for this junior and this work, and what
 * they get. A route that answers something must be listed with a call that really does. */
const calls = (): Record<string, Call[]> => {
  const thread = (action: string, body?: unknown): Call[] =>
    work.view.threads.map(({ id }) => ({ path: `/threads/${id}/${action}`, body, status: 403 }));
  const one = (path: string, status: number, body?: unknown): Call[] => [{ path, status, body }];
  const item = `/work-items/${work.id}`;
  const review = `/draft-reviews/${reviewed.id}`;
  const markId = reviewed.marks[0]?.id;
  return {
    "GET /health": one("/health", 200),
    // Signing in reads people and passwords only; a success would answer a new token.
    "POST /auth/sign-in/email": one("/auth/sign-in/email", 401, {
      email: "manager@manager-privacy.test",
      password: "not-the-password",
    }),
    // With their cookie it would end their session, and every later call would answer 401.
    "POST /auth/sign-out": [{ path: "/auth/sign-out", status: 200, body: {}, withoutCookie: true }],
    "GET /me": one("/me", 200),
    "GET /me/password-resets": one("/me/password-resets", 200),
    "POST /me/password": one("/me/password", 422, {}),
    "GET /me/progress": one("/me/progress", 403),
    "GET /me/lasting": one("/me/lasting", 403),
    "GET /me/less-help": one("/me/less-help", 403),
    "GET /me/judgment": one("/me/judgment", 403),
    "GET /me/manager-view": one("/me/manager-view", 403),
    "GET /me/views": one("/me/views", 403),
    "GET /me/waiting": one("/me/waiting", 200),
    "POST /me/number-questions": one("/me/number-questions", 403, {}),
    "GET /me/shared-examples": one("/me/shared-examples", 403),
    "POST /me/shared-examples": one("/me/shared-examples", 403, { workItemId: work.id, note: "" }),
    "DELETE /me/shared-examples/:id": one(`/me/shared-examples/${work.id}`, 403),
    "GET /team/juniors": one("/team/juniors", 200),
    "GET /team/overview": one("/team/overview", 200),
    "GET /team/juniors/:id": one(`/team/juniors/${firm.ids.junior}`, 200),
    "GET /team/juniors/:id/months": one(`/team/juniors/${firm.ids.junior}/months`, 200),
    "PUT /number-questions/:id/answer": one(`/number-questions/${question}/answer`, 409, {
      text: "Another answer.",
    }),
    // Answers the draft that is there already.
    "POST /team/juniors/:id/reports": one(`/team/juniors/${firm.ids.junior}/reports`, 201, PERIOD),
    "GET /reports": one("/reports", 200),
    "GET /reports/:id": one(`/reports/${sharedReport}`, 200),
    // Shared, so it stays.
    "DELETE /reports/:id": one(`/reports/${sharedReport}`, 409),
    "PUT /reports/:id/done": one(`/reports/${sharedReport}/done`, 403, { done: true }),
    "POST /reports/:id/share": one(`/reports/${sharedReport}/share`, 409),
    "PUT /reports/:id/comments": one(`/reports/${sharedReport}/comments`, 403, { comments: [] }),
    "POST /reports/:id/finalize": one(`/reports/${sharedReport}/finalize`, 409),
    "GET /playbook/hard-for-everyone": one("/playbook/hard-for-everyone", 200),
    "GET /engagements": one("/engagements", 200),
    "GET /playbook": one("/playbook", 200),
    "GET /playbook/rules/:id": one("/playbook/rules/COMM-CONF-03", 200),
    "GET /playbook/sections/:document/:section": one("/playbook/sections/CCS/3.1", 200),
    "GET /admin/users": one("/admin/users", 403),
    "POST /admin/users": one("/admin/users", 403, {}),
    "DELETE /admin/users/:id": one(`/admin/users/${firm.ids.junior}`, 403),
    "PUT /admin/users/:id/password": one(`/admin/users/${firm.ids.junior}/password`, 403, {}),
    "POST /admin/assignments": one("/admin/assignments", 403, {}),
    "DELETE /admin/assignments/:managerId/:juniorId": one(
      `/admin/assignments/${firm.ids.manager}/${firm.ids.junior}`,
      403,
    ),
    "POST /admin/playbook/rules": one("/admin/playbook/rules", 403, {}),
    "PUT /admin/playbook/rules/:id": one("/admin/playbook/rules/COMM-CONF-03", 403, {}),
    "PUT /admin/playbook/rules/:id/enabled": one(
      "/admin/playbook/rules/COMM-CONF-03/enabled",
      403,
      { enabled: true },
    ),
    "GET /admin/disputes": one("/admin/disputes", 403),
    "PUT /admin/disputes/:id": one(`/admin/disputes/${work.id}`, 403, { decision: "upheld" }),
    "GET /admin/rules/health": one("/admin/rules/health", 403),
    "GET /admin/sheet-words": one("/admin/sheet-words", 403),
    "PUT /admin/sheet-words": one("/admin/sheet-words", 403, {}),
    "GET /admin/missed-problems": one("/admin/missed-problems", 403),
    "PUT /admin/missed-problems/:id": one(`/admin/missed-problems/${work.id}`, 403, {}),
    "PUT /admin/missed-problems/:id/workpaper": one(
      `/admin/missed-problems/${work.id}/workpaper`,
      403,
      new FormData(),
    ),
    "GET /work-items/:id/missed-problems": one(`${item}/missed-problems`, 403),
    "POST /work-items/:id/missed-problems": one(`${item}/missed-problems`, 403, {}),
    // Not shared, so there is nothing to report on.
    "POST /team/shared-examples/:id/missed-problems": one(
      `/team/shared-examples/${work.id}/missed-problems`,
      404,
      { rule: null, place: null, note: "Hm?" },
    ),
    "GET /work-items": one("/work-items", 403),
    "POST /work-items": one("/work-items", 403, {}),
    "POST /work-items/workpaper": one("/work-items/workpaper", 403, new FormData()),
    "PUT /work-items/:id/workpaper": one(`${item}/workpaper`, 403, new FormData()),
    "GET /work-items/:id": one(item, 403),
    "PUT /work-items/:id": one(item, 403, {}),
    "DELETE /work-items/:id": one(item, 403),
    "POST /work-items/:id/check": one(`${item}/check`, 403),
    "GET /work-items/:id/check": one(`${item}/check`, 403),
    "POST /work-items/:id/show-everything": one(`${item}/show-everything`, 403),
    "POST /work-items/:id/submit": one(`${item}/submit`, 403),
    "PUT /threads/:id/level": thread("level", { level: 1 }),
    "POST /threads/:id/messages": thread("messages", { text: "Hm?" }),
    "POST /threads/:id/fine-as-it-is": thread("fine-as-it-is"),
    "POST /threads/:id/short-on-time": thread("short-on-time"),
    "POST /threads/:id/dispute": thread("dispute", {}),
    "GET /exercises": one("/exercises", 403),
    "GET /exercises/:id": one("/exercises/XE01", 403),
    "POST /exercises/:id/reviews": one("/exercises/XE01/reviews", 403),
    "POST /draft-reviews/:id/marks": one(`${review}/marks`, 403, {}),
    "PUT /draft-reviews/:id/marks/:markId": one(`${review}/marks/${markId}`, 403, {}),
    "DELETE /draft-reviews/:id/marks/:markId": one(`${review}/marks/${markId}`, 403),
    "POST /draft-reviews/:id/finish": one(`${review}/finish`, 403, {}),
    "PUT /draft-reviews/:id/problems/:problemId/level": one(
      `${review}/problems/${markId}/level`,
      403,
      { level: 1 },
    ),
  };
};
/** "ALL /*" is what runs before every route (app.ts), and answers nothing itself. */
const routesOfApp = () =>
  [...new Set(firm.app.routes.map((r) => `${r.method} ${r.path}`))]
    .filter((route) => route !== "ALL /*")
    .sort();

/** Status, headers and body of every call, by route and path. */
async function everyAnswer(who: Who) {
  const answers: Record<string, unknown> = {};
  for (const [route, list] of Object.entries(calls())) {
    for (const { path, body, withoutCookie } of list) {
      const caller = withoutCookie ? undefined : who;
      const res = await firm.call(caller, route.split(" ")[0] as string, path, body);
      const headers = Object.fromEntries(res.headers);
      answers[`${route} → ${path}`] = [res.status, headers, await res.text()];
    }
  }
  return answers;
}

const personOf = (who: "junior" | "manager" | "admin"): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role: who,
});
/** Every row this person can read, from every table that row-level security guards for them. */
async function everyRow(who: "junior" | "manager" | "admin") {
  const signIn: PgTable[] = [s.accounts, s.sessions, s.verifications];
  const tables = Object.values<unknown>(s).filter(
    (table): table is PgTable => is(table, PgTable) && !signIn.includes(table),
  );
  return asPerson(firm.main.db, personOf(who), async (tx) => {
    const rows: Record<string, Record<string, unknown>[]> = {};
    // Sorted, because without an order PostgreSQL may answer the same rows in another one.
    for (const table of tables) {
      const all: Record<string, unknown>[] = await tx.select().from(table);
      const text = (row: object) => JSON.stringify(row);
      rows[getTableName(table)] = all.sort((a, b) => text(a).localeCompare(text(b)));
    }
    return rows;
  });
}
const COACHING = [
  ...["work_items", "work_item_revisions", "self_reviews", "less_help", "checks"],
  ...[
    "opportunities",
    "findings",
    "mentor_threads",
    "mentor_messages",
    "disputes",
    "evidence_events",
    "shared_examples",
    "missed_problems",
    "checker_examples",
  ],
  ...["draft_reviews", "draft_review_marks", "draft_review_problems"],
];

/** Each test calls every route a manager has, several times. */
vi.setConfig({ testTimeout: 30_000 });

describe("what a manager can learn", () => {
  it("is tested for every route the app has", () => {
    expect(Object.keys(calls()).sort()).toEqual(routesOfApp());
  });

  it("is the same before and after their junior used short on time, a dispute and an AI draft", async () => {
    const before = { answers: await everyAnswer("manager"), rows: await everyRow("manager") };
    const adminBefore = await everyRow("admin");
    const juniorBefore = await everyRow("junior");
    // Each call reaches its route: a wrong path or a crash would also "not differ".
    for (const [route, list] of Object.entries(calls())) {
      for (const { path, status } of list) {
        expect(before.answers[`${route} → ${path}`], path).toMatchObject({ 0: status });
      }
    }

    await asJunior("POST", `/threads/${hurried}/short-on-time`);
    const view = await asJunior("POST", `/threads/${disputed}/dispute`, { reason: REASON });
    const thread = (id: string) => view.threads.find((t) => t.id === id);
    expect(thread(hurried)).toMatchObject({ state: "closed", outcome: "short_on_time" });
    expect(thread(disputed)).toMatchObject({ state: "disputed", dispute: "open" });
    const finish = `/draft-reviews/${reviewed.id}/finish`;
    const finished = await firm.call("junior", "POST", finish, { decision: "send" });
    expect(finished.status).toBe(200);

    const after = { answers: await everyAnswer("manager"), rows: await everyRow("manager") };
    expect(after).toEqual(before);
    // Without the paths this test called, which hold the ids.
    const said = JSON.stringify([Object.values(after.answers), after.rows]);
    for (const word of [REASON, REVIEW_REASON, "short_on_time", hurried, disputed, reviewed.id]) {
      expect(said).not.toContain(word);
    }
    for (const table of COACHING) expect(after.rows[table], table).toEqual([]);

    // The comparison does see a difference where there is one.
    const juniorAfter = await everyRow("junior");
    expect(juniorAfter).not.toEqual(juniorBefore);
    expect(juniorAfter.disputes).toHaveLength(1);

    // An admin gets the disputed finding and its revision, and nothing else that is new.
    const adminAfter = await everyRow("admin");
    const {
      disputes: [dispute],
    } = adminAfter as { disputes: [typeof s.disputes.$inferSelect] };
    expect(dispute).toMatchObject({ reason: REASON, status: "open" });
    const [check] = await db
      .select({ revisionId: s.checks.revisionId })
      .from(s.checks)
      .innerJoin(s.findings, eq(s.findings.checkId, s.checks.id))
      .where(eq(s.findings.id, dispute.findingId));
    expect(adminAfter).toEqual({
      ...adminBefore,
      disputes: [dispute],
      findings: [expect.objectContaining({ id: dispute.findingId })],
      work_item_revisions: [expect.objectContaining({ id: check?.revisionId })],
    });
    for (const table of COACHING) expect(adminBefore[table], table).toEqual([]);
  });

  it("an admin still sees only that finding and revision after more work", async () => {
    const res = await firm.call("junior", "GET", `/work-items/${work.id}`);
    const { content, updatedAt } = (await res.json()) as { content: object; updatedAt: string };
    const body = "Dear Ben,\nPer C-2 it is €4,300.\n\nThx,\njunior";
    await firm.call("junior", "PUT", `/work-items/${work.id}`, {
      content: { ...content, body },
      updatedAt,
    });
    await asJunior("POST", `/work-items/${work.id}/check`);
    await firm.background.idle();
    await checkedEmail();
    const mine = await everyRow("junior");
    expect(mine.work_item_revisions).toHaveLength(3);
    const seen = await everyRow("admin");
    expect(seen.disputes).toHaveLength(1);
    expect(seen.findings).toEqual([expect.objectContaining({ id: seen.disputes?.[0]?.findingId })]);
    expect(seen.work_item_revisions).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toContain("4,300");
    for (const table of ["mentor_threads", "mentor_messages", "checks", "work_items"]) {
      expect(seen[table], table).toEqual([]);
    }
    const manager = await everyRow("manager");
    for (const table of COACHING) expect(manager[table], table).toEqual([]);
  });

  it.each(["rejected", "upheld"])(
    "is the same after an admin decided: %s, and so for another junior",
    async (decision) => {
      const { view } = await checkedEmail();
      const twoPlaces = view.threads.find(
        ({ id }) => view.findings.filter(({ threadId }) => threadId === id).length === 2,
      );
      const seen = async () => ({
        manager: [await everyAnswer("manager"), await everyRow("manager")],
        otherJunior: await everyAnswer("otherJunior"),
      });
      // These calls start the other junior's own exercise, which only the first round changes.
      await everyAnswer("otherJunior");
      const before = await seen();
      const change = { reason: REASON };
      const after = await asJunior("POST", `/threads/${twoPlaces?.id}/dispute`, change);
      expect(await seen()).toEqual(before);
      const list = await firm.call("admin", "GET", "/admin/disputes");
      const { items } = (await list.json()) as { items: { id: string }[] };
      const id = items.at(-1)?.id;
      const res = await firm.call("admin", "PUT", `/admin/disputes/${id}`, { decision });
      expect(res.status).toBe(200);
      expect(after.threads.find((t) => t.id === twoPlaces?.id)?.dispute).toBe("open");
      expect(await seen()).toEqual(before);
    },
  );

  it("is the same after the junior looked for problems before the check, for an admin too", async () => {
    const seen = async () => ({
      manager: [await everyAnswer("manager"), await everyRow("manager")],
      admin: await everyRow("admin"),
    });
    const before = await seen();
    const greeting = "Dear Ben,";
    const marks = [{ location: "email.body", span: { start: 0, end: greeting.length } }];
    const { id, view } = await checkedEmail(marks);
    expect(view.selfReview).toMatchObject({ marks: [{ quote: greeting }], result: { spotted: 0 } });
    expect((await everyRow("junior")).self_reviews).toEqual([
      expect.objectContaining({ workItemId: id, marks }),
    ]);
    expect(await seen()).toEqual(before);

    // A dispute shows an admin the work, but not what the junior had marked in it.
    const [thread] = view.threads;
    await asJunior("POST", `/threads/${thread?.id}/dispute`, { reason: REASON });
    const admin = await everyRow("admin");
    expect(admin.disputes?.length).toBeGreaterThan(0);
    expect(admin.self_reviews).toEqual([]);
    const queue = await firm.call("admin", "GET", "/admin/disputes");
    expect(await queue.text()).not.toMatch(/selfReview|looksClean|spotted/);
    const { manager } = await seen();
    expect(manager).toEqual(before.manager);
  });

  it("is the same when the junior gets less help, and when they ask for everything", async () => {
    await makeReliable(firm, { "comm.structure": 2, "comm.tone": 3 });
    const seen = async () => ({
      manager: [await everyAnswer("manager"), await everyRow("manager")],
      admin: await everyRow("admin"),
    });
    const before = await seen();
    const { id, view } = await checkedEmail();
    expect(view.lessHelp.map(({ step }) => step)).toEqual([2, 3]);
    expect((await everyRow("junior")).less_help).toHaveLength(2);
    expect(await seen()).toEqual(before);
    const refused = await firm.call("junior", "POST", `/work-items/${id}/submit`);
    expect(refused.status).toBe(409);
    expect(await seen()).toEqual(before);

    // A dispute shows an admin the work, but not that some of it was held back.
    await asJunior("POST", `/threads/${view.threads[0]?.id}/dispute`, { reason: REASON });
    expect((await everyRow("admin")).less_help).toEqual([]);
    const queue = await firm.call("admin", "GET", "/admin/disputes");
    expect(await queue.text()).not.toMatch(/lessHelp|heldBack|hidden|"step"/);
    const disputed = await seen();
    expect(disputed.manager).toEqual(before.manager);

    const all = await asJunior("POST", `/work-items/${id}/show-everything`);
    expect(all.findings.length).toBeGreaterThan(view.findings.length);
    expect((await everyRow("junior")).less_help).toEqual([]);
    expect(await seen()).toEqual(disputed);
  });

  it("is the same after the junior reported a missed problem, and an admin decided", async () => {
    const { id } = await checkedEmail();
    const seen = async () => [await everyAnswer("manager"), await everyRow("manager")];
    const before = await seen();
    const change = { revision: 1, rule: "COMM-CONF-03", place: null, note: REASON };
    const path = `/work-items/${id}/missed-problems`;
    expect((await firm.call("junior", "POST", path, change)).status).toBe(201);
    expect(await seen()).toEqual(before);
    // To an admin the report is new, and nothing around it: no finding, no check, no item.
    const admin = await everyRow("admin");
    const [report] = admin.missed_problems ?? [];
    expect(report).toMatchObject({ note: REASON, status: "open" });
    for (const table of ["work_items", "checks", "opportunities", "mentor_threads"]) {
      expect(admin[table], table).toEqual([]);
    }
    const decision = { decision: "found_now", rule: "COMM-CONF-03" };
    const decided = await firm.call(
      "admin",
      "PUT",
      `/admin/missed-problems/${report?.id}`,
      decision,
    );
    expect(decided.status).toBe(200);
    expect(await seen()).toEqual(before);
  });
});
