/**
 * A junior's manager never learns that "short on time" or a dispute was used, not even as a
 * number (D-013, D-014, M5.5). The routes come from the app itself: a new one fails the first
 * test here until someone says how a manager would call it, and is then compared as well.
 */
import { readFileSync } from "node:fs";
import { parsePlaybookYaml } from "@groundwork/core";
import { eq, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Person } from "../src/auth/auth.js";
import { asPerson } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("manager-privacy");
const { db } = firm.owner;
const read = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");

const REASON = "This reference belongs in the email.";
const REVIEW_REASON = "Nobody greets a client like this.";
type View = {
  threads: { id: string; state: string; outcome: string | null; dispute: string | null }[];
  findings: { id: string; threadId: string }[];
};

const viewIn = async (res: Response) => {
  expect(res.status).toBe(200);
  return (await res.json()) as View;
};
const asJunior = async (method: string, path: string, body?: unknown) =>
  viewIn(await firm.call("junior", method, path, body));

/** An email with six problems, checked. */
async function checkedEmail() {
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "Ledger",
    body: "Dear Ben,\nPer C-2 and B-1 the total is €4,200.\n\nThx,\njunior",
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const res = await firm.call("junior", "POST", "/work-items", item);
  const { id } = (await res.json()) as { id: string };
  await asJunior("POST", `/work-items/${id}/check`);
  await firm.background.idle();
  return { id, view: await asJunior("GET", `/work-items/${id}/check`) };
}

/** What the junior is going to use both buttons on. */
let work: Awaited<ReturnType<typeof checkedEmail>>;
let hurried: string;
/** And a review of an AI draft with a mark, which they finish. */
let reviewed: { id: string; marks: { id: string }[] };
let disputed: string;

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
});
afterAll(() => firm.tearDown());

// --- Every route, as a manager would call it -----------------------------------------------

type Call = { path: string; body?: unknown; status: number };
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
    "GET /auth/*": [...one("/auth/get-session", 200), ...one("/auth/list-sessions", 200)],
    // Signing in reads people and passwords only; a success would answer a new token.
    "POST /auth/*": one("/auth/sign-in/email", 401, {
      email: "manager@manager-privacy.test",
      password: "not-the-password",
    }),
    "GET /me": one("/me", 200),
    "GET /me/progress": one("/me/progress", 403),
    "GET /team/juniors": one("/team/juniors", 200),
    "GET /engagements": one("/engagements", 200),
    "GET /playbook": one("/playbook", 200),
    "GET /playbook/rules/:id": one("/playbook/rules/COMM-CONF-03", 200),
    "GET /playbook/sections/:document/:section": one("/playbook/sections/CCS/3.1", 200),
    "GET /admin/users": one("/admin/users", 403),
    "POST /admin/users": one("/admin/users", 403, {}),
    "DELETE /admin/users/:id": one(`/admin/users/${firm.ids.junior}`, 403),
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
    "GET /work-items": one("/work-items", 403),
    "POST /work-items": one("/work-items", 403, {}),
    "POST /work-items/workpaper": one("/work-items/workpaper", 403, new FormData()),
    "PUT /work-items/:id/workpaper": one(`${item}/workpaper`, 403, new FormData()),
    "GET /work-items/:id": one(item, 403),
    "PUT /work-items/:id": one(item, 403, {}),
    "POST /work-items/:id/check": one(`${item}/check`, 403),
    "GET /work-items/:id/check": one(`${item}/check`, 403),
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
const routesOfApp = () => [...new Set(firm.app.routes.map((r) => `${r.method} ${r.path}`))].sort();

/** Status, headers and body of every call, by route and path. */
async function everyAnswer(who: Who) {
  const answers: Record<string, unknown> = {};
  for (const [route, list] of Object.entries(calls())) {
    for (const { path, body } of list) {
      const res = await firm.call(who, route.split(" ")[0] as string, path, body);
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
    for (const table of tables) rows[getTableName(table)] = await tx.select().from(table);
    return rows;
  });
}
const COACHING = [
  ...["work_items", "work_item_revisions", "self_reviews", "checks", "opportunities"],
  ...["findings", "mentor_threads", "mentor_messages", "disputes", "evidence_events"],
  ...["draft_reviews", "draft_review_marks", "draft_review_problems"],
];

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
});
