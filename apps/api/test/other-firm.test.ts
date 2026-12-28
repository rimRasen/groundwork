/**
 * Nobody reaches the data of another firm, or of a colleague, through any route (M10.2).
 * Everybody signs in for real and calls with ids that exist but aren't theirs. The answer must
 * be the one for ids that nobody has, and nothing may change. The routes come from the app
 * itself: a new one fails the first test until somebody says here whom it is for.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { lastFinishedMonth, OUR_SETTINGS, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { eq, getTableColumns, getTableName, inArray, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("cross-firm-a");
const strangers = createTestFirm("cross-firm-b");
const { db } = firm.owner;
const file = (path: string) => readFileSync(new URL(`../../../data/${path}`, import.meta.url));
const playbook = parsePlaybookYaml(file("firm/playbook.yaml").toString("utf8"));

/** In everything the junior writes, so that it is found in any answer. */
const SECRET = "Zanzibar";
const LAST = lastFinishedMonth(new Date());
const PERIOD = { from: LAST, to: LAST };

const email = (body: string, client = "TWB") => ({
  to: { type: "client", client, name: "Ben Clarke" },
  ...{ subject: `${SECRET} ledger`, body, attachments: [] },
});
const FLAWED = `Dear Ben,\nPer C-2 and B-1 the ${SECRET} total is €4,200.\n\nThx,\njunior`;
const sheet = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set("file", new File([new Uint8Array(aWorkpaper)], "sheet.xlsx"));
  return form;
};
let aWorkpaper: Buffer;

// --- What the junior of the first firm has ---------------------------------------------------

const NAMES = [
  ...(["item", "sharedItem", "thread", "dispute", "missed", "example", "report", "draft"] as const),
  ...(["question", "review", "mark", "finished", "problem", "junior", "manager"] as const),
] as const;
type Ids = Record<(typeof NAMES)[number], string> & {
  /** Everyone in the firm may see these, and nobody else. */
  engagement: string;
  rule: string;
  section: string;
};
let theirs: Ids;
/** Ids that nobody has. */
const madeUp = {
  ...Object.fromEntries(NAMES.map((name) => [name, randomUUID()])),
  ...{ engagement: "NOBODY-FY26", rule: "COMM-DIS-88", section: "88.8" },
} as Ids;

async function setUpWork(): Promise<Ids> {
  const ok = async <T>(who: Who, method: string, path: string, body?: unknown) => {
    const res = await firm.call(who, method, path, body);
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };
  type Id = { id: string };
  type View = { revision: number; threads: Id[] };
  const checked = async (action: "check" | "submit") => {
    const work = { type: "email", engagement: "TWB-FY26", content: email(FLAWED) };
    const { id } = await ok<Id>("junior", "POST", "/work-items", work);
    await ok("junior", "POST", `/work-items/${id}/${action}`, {});
    await firm.background.idle();
    return { id, view: await ok<View>("junior", "GET", `/work-items/${id}/check`) };
  };
  const { id: item, view } = await checked("check");
  const [thread, disputed] = view.threads.map(({ id }) => id);
  await ok("junior", "POST", `/threads/${disputed}/dispute`, { reason: SECRET });
  const report = { rule: null, place: null, note: SECRET, revision: 1 };
  await ok("junior", "POST", `/work-items/${item}/missed-problems`, report);
  const { id: sharedItem } = await checked("submit");
  const sharing = { workItemId: sharedItem, note: SECRET };
  const { id: example } = await ok<Id>("junior", "POST", "/me/shared-examples", sharing);

  const place = { location: "email.body", span: { start: 0, end: 9 } };
  const marked = { place, reason: SECRET, certainty: "very_sure" };
  type Review = Id & { marks: Id[]; problems?: Id[] };
  const { id: finished } = await ok<Id>("junior", "POST", "/exercises/XE01/reviews");
  await ok("junior", "POST", `/draft-reviews/${finished}/finish`, { decision: "send" });
  const { id: review } = await ok<Id>("junior", "POST", "/exercises/XE01/reviews");
  const { marks } = await ok<Review>("junior", "POST", `/draft-reviews/${review}/marks`, marked);

  const organizationId = firm.organizationId;
  const skills = await db
    .select()
    .from(s.skills)
    .where(eq(s.skills.organizationId, organizationId));
  await db.insert(s.skillSnapshots).values(
    skills.map(({ id }) => ({
      ...{ organizationId, juniorId: firm.ids.junior, skillId: id, month: `${LAST}-01` },
      ...{ opportunities: 20, problems: 9, trend: "no_clear_change" as const },
    })),
  );
  const reports = `/team/juniors/${firm.ids.junior}/reports`;
  const { id: shared } = await ok<Id>("manager", "POST", reports, PERIOD);
  await ok("manager", "POST", `/reports/${shared}/share`);
  const { id: draft } = await ok<Id>("manager", "POST", reports, PERIOD);
  const ask = { skill: "comm.confidentiality", month: LAST, text: SECRET };
  const { id: question } = await ok<Id>("junior", "POST", "/me/number-questions", ask);

  const base = playbook.rules.find(({ id }) => id === "COMM-DIS-01") as Rule;
  const only = { ...base, id: "COMM-DIS-77", title: `${SECRET} rule` };
  await ok("admin", "POST", "/admin/playbook/rules", only);

  const first = async (table: typeof s.disputes | typeof s.missedProblems) =>
    (
      await db.select({ id: table.id }).from(table).where(eq(table.organizationId, organizationId))
    )[0]?.id ?? "";
  const [problem] = await db
    .select({ id: s.draftReviewProblems.id })
    .from(s.draftReviewProblems)
    .where(eq(s.draftReviewProblems.reviewId, finished));
  return {
    ...{ item, sharedItem, example, report: shared, draft, question, review, finished },
    ...{ thread: thread ?? "", mark: marks[0]?.id ?? "", problem: problem?.id ?? "" },
    ...{ dispute: await first(s.disputes), missed: await first(s.missedProblems) },
    ...{ junior: firm.ids.junior, manager: firm.ids.manager },
    ...{ engagement: "ONLY-A-FY26", rule: only.id, section: "77.7" },
  };
}

beforeAll(async () => {
  aWorkpaper = file("labelled/workpapers/W01.xlsx");
  for (const one of [firm, strangers]) {
    await one.setUp();
    await loadPlaybook(db, one.organizationId, playbook, {
      CCS: file("firm/client-communication-standard.md").toString("utf8"),
    });
    const isFirst = one === firm;
    await loadRegister(db, one.organizationId, {
      clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
      engagements: ["TWB-FY26", ...(isFirst ? ["ONLY-A-FY26"] : [])].map((code) => ({
        ...{ client: "TWB", code, period_end: "2026-12-31", workpapers: {} },
      })),
      staff: {},
    });
  }
  const [document] = await db
    .select()
    .from(s.playbookDocuments)
    .where(eq(s.playbookDocuments.organizationId, firm.organizationId));
  await db.insert(s.playbookSections).values({
    ...{ organizationId: firm.organizationId, documentId: document?.id ?? "" },
    ...{ section: "77.7", title: SECRET, text: SECRET },
  });
  theirs = await setUpWork();
  for (const [name, id] of Object.entries(theirs)) if (!id) throw new Error(`no ${name}`);
}, 60_000);
/** Each test calls most of the routes, one after the other. */
vi.setConfig({ testTimeout: 60_000 });
afterAll(async () => {
  await firm.tearDown();
  await strangers.tearDown();
});

// --- Every route, called with somebody else's ids ----------------------------------------------

type Role = "junior" | "manager" | "admin";
type Call = {
  /** Who may call it at all. Someone else with this role does. */
  by: Role;
  path: string;
  body?: unknown;
  status: number;
  /** The whole firm may use what is named here, so only another firm is refused. */
  firmWide?: true;
};
/** Holds nobody's data, or is about signing in (people.test.ts, own-password.test.ts). */
const OPEN = [
  ...["GET /health", "POST /auth/sign-in/email", "POST /auth/sign-out", "POST /me/password"],
];

/** Calls that name somebody else's things. */
const naming = (x: Ids): Record<string, Call[]> => {
  const junior = (path: string, body?: unknown, status = 404): Call[] => [
    { by: "junior", path, body, status },
  ];
  const manager = (path: string, body?: unknown, status = 404): Call[] => [
    { by: "manager", path, body, status },
  ];
  const admin = (path: string, body?: unknown, status = 404): Call[] => [
    { by: "admin", path, body, status },
  ];
  const wide = (calls: Call[]): Call[] => calls.map((call) => ({ ...call, firmWide: true }));
  const item = `/work-items/${x.item}`;
  const review = `/draft-reviews/${x.review}`;
  const work = (engagement: string) => ({ type: "email", engagement, content: email("Hi") });
  const about = { reason: "Hm?", certainty: "not_sure" };
  const place = { location: "email.body", span: { start: 0, end: 9 } };
  const report = { rule: null, place: null, note: "Hm?" };
  const rejected = { decision: "rejected" };
  const example = {
    ...{ rule: "WP-REF-03", cells: "", references: "", initials: "" },
  };
  return {
    "GET /me/views": junior(`/me/views?report=${x.report}`),
    "POST /me/number-questions": junior("/me/number-questions", {
      ...{ skill: "comm.confidentiality", reportId: x.report, text: "Why?" },
    }),
    "POST /me/shared-examples": junior("/me/shared-examples", {
      workItemId: x.sharedItem,
      note: "",
    }),
    "DELETE /me/shared-examples/:id": junior(`/me/shared-examples/${x.example}`),
    "GET /team/juniors/:id": manager(`/team/juniors/${x.junior}`),
    "GET /team/juniors/:id/months": manager(`/team/juniors/${x.junior}/months`),
    "POST /team/juniors/:id/reports": manager(`/team/juniors/${x.junior}/reports`, PERIOD),
    "PUT /number-questions/:id/answer": manager(`/number-questions/${x.question}/answer`, {
      text: "Because.",
    }),
    "GET /reports": manager(`/reports?junior=${x.junior}`, undefined, 200),
    "GET /reports/:id": [
      ...[...junior(`/reports/${x.report}`), ...manager(`/reports/${x.report}`)],
      ...[...junior(`/reports/${x.draft}`), ...manager(`/reports/${x.draft}`)],
    ],
    "POST /reports/:id/share": manager(`/reports/${x.draft}/share`),
    "PUT /reports/:id/comments": junior(`/reports/${x.report}/comments`, { comments: [] }),
    "POST /reports/:id/finalize": manager(`/reports/${x.report}/finalize`),
    "PUT /reports/:id/done": junior(`/reports/${x.report}/done`, { done: true }),
    "DELETE /reports/:id": manager(`/reports/${x.draft}`),
    "GET /playbook/rules/:id": wide(junior(`/playbook/rules/${x.rule}`)),
    "GET /playbook/sections/:document/:section": wide(
      junior(`/playbook/sections/CCS/${x.section}`),
    ),
    "PUT /admin/playbook/rules/:id": admin(`/admin/playbook/rules/${x.rule}`, {
      ...{ version: 1, rule: { ...playbook.rules[0], id: x.rule } },
    }),
    "PUT /admin/playbook/rules/:id/enabled": admin(`/admin/playbook/rules/${x.rule}/enabled`, {
      ...{ enabled: false, version: 1 },
    }),
    "DELETE /admin/users/:id": admin(`/admin/users/${x.junior}`),
    "PUT /admin/users/:id/password": admin(`/admin/users/${x.junior}/password`, {
      password: "correct-horse-battery",
    }),
    "POST /admin/assignments": admin(
      "/admin/assignments",
      { managerId: x.manager, juniorId: x.junior },
      422,
    ),
    // Ending what isn't there is no error.
    "DELETE /admin/assignments/:managerId/:juniorId": admin(
      `/admin/assignments/${x.manager}/${x.junior}`,
      ...([undefined, 200] as const),
    ),
    "GET /admin/disputes": admin(`/admin/disputes?after=${x.dispute}`, undefined, 200),
    "PUT /admin/disputes/:id": admin(`/admin/disputes/${x.dispute}`, rejected),
    "GET /admin/missed-problems": admin(`/admin/missed-problems?after=${x.missed}`, undefined, 200),
    "PUT /admin/missed-problems/:id": admin(`/admin/missed-problems/${x.missed}`, rejected),
    "PUT /admin/missed-problems/:id/workpaper": admin(
      `/admin/missed-problems/${x.missed}/workpaper`,
      sheet(example),
    ),
    "POST /team/shared-examples/:id/missed-problems": manager(
      `/team/shared-examples/${x.example}/missed-problems`,
      report,
    ),
    "GET /work-items/:id/missed-problems": junior(`${item}/missed-problems`),
    "POST /work-items/:id/missed-problems": junior(`${item}/missed-problems`, {
      ...report,
      revision: 1,
    }),
    "POST /work-items": wide(junior("/work-items", work(x.engagement), 422)),
    "POST /work-items/workpaper": wide(
      junior("/work-items/workpaper", sheet({ engagement: x.engagement }), 422),
    ),
    "PUT /work-items/:id/workpaper": junior(`${item}/workpaper`, sheet()),
    "GET /work-items/:id": junior(item),
    "DELETE /work-items/:id": junior(item),
    "PUT /work-items/:id": junior(item, {
      content: email("Hi"),
      updatedAt: new Date().toISOString(),
    }),
    "POST /work-items/:id/check": junior(`${item}/check`, {}),
    "POST /work-items/:id/show-everything": junior(`${item}/show-everything`),
    "GET /work-items/:id/check": junior(`${item}/check`),
    "POST /work-items/:id/submit": junior(`${item}/submit`, {}),
    "PUT /threads/:id/level": junior(`/threads/${x.thread}/level`, { level: 1 }),
    "POST /threads/:id/messages": junior(`/threads/${x.thread}/messages`, { text: "Hm?" }),
    "POST /threads/:id/fine-as-it-is": junior(`/threads/${x.thread}/fine-as-it-is`),
    "POST /threads/:id/short-on-time": junior(`/threads/${x.thread}/short-on-time`),
    "POST /threads/:id/dispute": junior(`/threads/${x.thread}/dispute`, {}),
    "POST /draft-reviews/:id/marks": junior(`${review}/marks`, { place, ...about }),
    "PUT /draft-reviews/:id/marks/:markId": junior(`${review}/marks/${x.mark}`, about),
    "DELETE /draft-reviews/:id/marks/:markId": junior(`${review}/marks/${x.mark}`),
    "POST /draft-reviews/:id/finish": junior(`${review}/finish`, { decision: "send" }),
    "PUT /draft-reviews/:id/problems/:problemId/level": junior(
      `/draft-reviews/${x.finished}/problems/${x.problem}/level`,
      { level: 1 },
    ),
  };
};

/** Calls that name nothing: the answer is about the caller, or their firm. */
const own = (): Record<string, Omit<Call, "status">[]> => {
  const by = (path: string, ...roles: Role[]) => roles.map((by) => ({ by, path }));
  const [first] = playbook.rules;
  return {
    "GET /me": by("/me", "junior", "manager", "admin"),
    "GET /me/password-resets": by("/me/password-resets", "junior", "manager", "admin"),
    "GET /me/progress": by("/me/progress", "junior"),
    "GET /me/lasting": by("/me/lasting", "junior"),
    "GET /me/judgment": by("/me/judgment", "junior"),
    "GET /me/less-help": by("/me/less-help", "junior"),
    "GET /me/manager-view": by("/me/manager-view", "junior"),
    "GET /me/views": by("/me/views", "junior"),
    "GET /me/waiting": by("/me/waiting", "junior", "manager"),
    "GET /me/shared-examples": by("/me/shared-examples", "junior"),
    "GET /team/juniors": by("/team/juniors", "manager"),
    "GET /team/overview": by("/team/overview", "manager"),
    "GET /reports": by("/reports", "junior", "manager"),
    "GET /work-items": by("/work-items", "junior"),
    "GET /exercises": by("/exercises", "junior"),
    "GET /exercises/:id": by("/exercises/XE01", "junior"),
    "POST /exercises/:id/reviews": by("/exercises/XE01/reviews", "junior").map((call) => ({
      ...{ ...call, method: "POST" },
    })),
    "GET /playbook/hard-for-everyone": by("/playbook/hard-for-everyone", "junior", "admin"),
    ...wideOnly({
      "GET /engagements": by("/engagements", "junior", "manager", "admin"),
      "GET /playbook": by("/playbook", "junior", "manager", "admin"),
      "GET /admin/users": by("/admin/users", "admin"),
      "GET /admin/disputes": by("/admin/disputes", "admin"),
      "GET /admin/missed-problems": by("/admin/missed-problems", "admin"),
      "GET /admin/rules/health": by("/admin/rules/health", "admin"),
      "GET /admin/sheet-words": by("/admin/sheet-words", "admin"),
      "PUT /admin/sheet-words": by("/admin/sheet-words", "admin").map((call) => ({
        ...{ ...call, body: { settings: OUR_SETTINGS, changedAt: null } },
      })),
      "POST /admin/users": by("/admin/users", "admin").map((call) => ({
        ...{ ...call, body: { name: "New", email: "new@cross-firm-b.test", role: "junior" } },
      })),
      "POST /admin/playbook/rules": by("/admin/playbook/rules", "admin").map((call) => ({
        ...{ ...call, body: { ...first, id: "COMM-DIS-66" } },
      })),
    }),
  };
};
const wideOnly = (calls: Record<string, Omit<Call, "status">[]>) =>
  Object.fromEntries(
    Object.entries(calls).map(([route, list]) => [
      route,
      list.map((call) => ({ ...call, firmWide: true as const })),
    ]),
  );

/** Every row of the first firm. */
async function everyRow() {
  const all: Record<string, string[]> = {};
  const tables = Object.values<unknown>(s).filter((table): table is PgTable => is(table, PgTable));
  for (const table of tables) {
    const { organizationId } = getTableColumns(table) as Record<string, typeof s.members.userId>;
    const rows = organizationId
      ? await db.select().from(table).where(eq(organizationId, firm.organizationId))
      : table === s.users
        ? await db
            .select()
            .from(s.users)
            .where(inArray(s.users.id, Object.values(firm.ids)))
        : [];
    all[getTableName(table)] = rows.map((row) => JSON.stringify(row)).sort();
  }
  return all;
}

const OTHERS = [
  { name: "another firm", from: strangers, colleague: false },
  { name: "a colleague in the same role", from: firm, colleague: true },
];
const WHO = { junior: "otherJunior", manager: "otherManager", admin: "admin" } as const;

describe("somebody else's data", () => {
  it("is tested for every route the app has", () => {
    const routes = new Set(firm.app.routes.map((r) => `${r.method} ${r.path}`));
    routes.delete("ALL /*");
    const listed = new Set([...OPEN, ...Object.keys(naming(theirs)), ...Object.keys(own())]);
    expect([...listed].sort()).toEqual([...routes].sort());
  });

  it("is really there: its owners get what the others are refused", async () => {
    const reads = Object.entries(naming(theirs)).filter(([route]) => route.startsWith("GET"));
    for (const [route, calls] of reads) {
      for (const { by, path } of calls) {
        // The draft of a report is for the manager only.
        if (by === "junior" && path === `/reports/${theirs.draft}`) continue;
        const res = await firm.call(by, "GET", path);
        expect(res.status, `${route} → ${by} ${path}`).toBe(200);
      }
    }
  });

  it.each(OTHERS)(
    "is refused to $name like something that doesn't exist, and unchanged",
    async ({ from, colleague }) => {
      const before = await everyRow();
      expect(before.work_items).toHaveLength(2);
      const invented = naming(madeUp);
      for (const [route, calls] of Object.entries(naming(theirs))) {
        for (const [i, { by, path, body, status, firmWide }] of calls.entries()) {
          if (colleague && (firmWide || by === "admin")) continue;
          const method = route.split(" ")[0] as string;
          const label = `${route} → ${by} ${path}`;
          const res = await from.call(WHO[by], method, path, body);
          const text = await res.text();
          expect(`${res.status} ${text}`, label).toMatch(new RegExp(`^${status} `));
          const same = invented[route]?.[i];
          const other = await from.call(WHO[by], method, same?.path ?? "", same?.body);
          expect([other.status, await other.text()], label).toEqual([res.status, text]);
        }
      }
      expect(await everyRow()).toEqual(before);
    },
  );

  it.each(OTHERS)(
    "is in no answer that $name gets about their own",
    async ({ from, colleague }) => {
      const isPublic = ["engagement", "rule", "section"];
      const hidden = [
        SECRET,
        ...Object.entries(theirs).flatMap(([name, id]) => (isPublic.includes(name) ? [] : [id])),
        ...(colleague
          ? []
          : [firm.organizationId, ...Object.values(firm.ids), "ONLY-A-FY26", "COMM-DIS-77"]),
      ];
      for (const [route, calls] of Object.entries(own())) {
        for (const { by, path, body, firmWide } of calls) {
          if (colleague && (firmWide || by === "admin")) continue;
          const password = { password: "correct-horse-battery" };
          const sent = path === "/admin/users" && body ? { ...body, ...password } : body;
          const res = await from.call(WHO[by], route.split(" ")[0] as string, path, sent);
          const text = await res.text();
          expect(res.ok, `${route}: ${res.status} ${text}`).toBe(true);
          expect(
            hidden.filter((words) => text.includes(words)),
            route,
          ).toEqual([]);
        }
      }
    },
  );
});
