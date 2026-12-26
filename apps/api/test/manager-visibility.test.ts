/**
 * What managers get, and that juniors see exactly the same (M7.1, D-013). The raw answers
 * are compared with a list of every field they may have: a field that is added later fails
 * here until somebody decides that a manager may see it.
 */
import { readFileSync } from "node:fs";
import {
  addMonths,
  lastFinishedMonth,
  type Month,
  parsePlaybookYaml,
  SheetLayoutSchema,
  WorkpaperContentSchema,
} from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import type { Person } from "../src/auth/auth.js";
import { asPerson, asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { rulesHardForEveryone } from "../src/evidence/progress.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("manager-visibility");
const { db } = firm.owner;
const read = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");

const LAST = lastFinishedMonth(new Date());
const BEFORE = addMonths(LAST, -1);
const THIS_MONTH = addMonths(LAST, 1);
const NOTE = "I like how short this one is.";
const REASON = "This reference belongs in the email.";
const FIRST_DRAFT = "Dear Ben,\nPer C-2 and B-1 the total is €4,200.\n\nThx,\njunior";
const SUBMITTED = "Dear Ben,\nPer C-2 the total is €4,300.\n\nThx,\njunior";
const NOBODY = "00000000-0000-4000-8000-000000000000";

// --- The fields a manager may get. Nothing else, at any depth ------------------------------

const Name = z.strictObject({ id: z.uuid(), name: z.string() });
const MonthText = z.string().regex(/^\d{4}-\d{2}$/);
const Count = z.number().int();
const Range = z.strictObject({ low: z.number(), high: z.number() }).nullable();
const Period = z
  .strictObject({
    ...{ from: MonthText, to: MonthText },
    ...{ opportunities: Count, problems: Count, rate: z.number() },
  })
  .nullable();
/** Below 5 checks a number of problems is close to a single mistake, so it isn't sent. */
const isTold = (one: { opportunities: number; problems: number | null }) =>
  (one.problems === null) === one.opportunities < 5;
const Skill = z.strictObject({
  skill: z.strictObject({ id: z.string(), area: z.string(), name: z.string() }),
  ...{
    opportunities: Count,
    problems: Count.nullable(),
    rate: z.number().nullable(),
    range: Range,
  },
  label: z.enum([
    ...(["strong", "strong_or_developing", "developing", "developing_or_needs_work"] as const),
    ...(["needs_work", "early_signal", "not_enough_evidence"] as const),
  ]),
  trend: z.strictObject({
    label: z.enum(["improving", "slipping", "no_clear_change", "not_enough_evidence"]),
    ...{ now: Period, before: Period },
  }),
  months: z.array(
    z
      .strictObject({
        ...{ month: MonthText, opportunities: Count, problems: Count.nullable() },
        ...{ rate: z.number().nullable(), range: Range },
      })
      .refine(isTold),
  ),
});
const Team = z.strictObject({ juniors: z.array(Name) });
const Overview = z.strictObject({
  ...{ month: MonthText, months: z.array(MonthText), summary: z.null() },
  juniors: z.array(Name.extend({ skills: z.array(Skill.refine(isTold)) })),
});
const ManagerView = z.strictObject({
  ...{ junior: Name, month: MonthText, months: z.array(MonthText) },
  skills: z.array(Skill.refine(isTold)),
  sharedExamples: z.array(
    z.strictObject({
      ...{
        id: z.uuid(),
        type: z.enum(["email", "workpaper"]),
        title: z.string(),
        note: z.string(),
      },
      // Compared word for word with what was submitted.
      content: z.unknown(),
    }),
  ),
  /** Workpapers in another layout (M17.5): the sheet and where its parts are, never what the
   * junior was asked about it or answered. */
  sharedSheets: z
    .array(
      z.strictObject({
        ...{ id: z.uuid(), type: z.literal("workpaper"), title: z.string(), note: z.string() },
        sheet: WorkpaperContentSchema.omit({ layout: true }).extend({
          layout: SheetLayoutSchema.omit({ answers: true, unused: true }),
        }),
      }),
    )
    .optional(),
  questions: z.array(
    z.strictObject({
      ...{ id: z.uuid(), skill: Skill.shape.skill, from: MonthText, to: MonthText },
      ...{ text: z.string(), answer: z.strictObject({ text: z.string(), by: Name }).nullable() },
    }),
  ),
});
const Months = z.strictObject({ months: z.array(MonthText), hasChecks: z.boolean() });
const Hard = z.strictObject({
  month: MonthText,
  rules: z.array(
    z.strictObject({ id: z.string(), title: z.string(), skill: z.string(), juniors: Count }),
  ),
});

// --- The firm ------------------------------------------------------------------------------

type Ids = { skillId: string; ruleId: string; ruleVersionId: string };
const rule = {} as Record<"COMM-CONF-03" | "COMM-DIS-01" | "COMM-TONE-01", Ids>;
let foreignJunior = "";
/** The junior's submitted email, after a check, short on time, a dispute and a change. */
let emailId = "";
let exampleId = "";

type Event = typeof s.evidenceEvents.$inferInsert;
async function add(month: Month, count: number, problems: number, over: Partial<Event> = {}) {
  const event = {
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, ...rule["COMM-CONF-03"] },
    ...{ kind: "first_draft" as const, occurredAt: new Date(`${month}-15T09:00:00Z`), ...over },
  };
  await db.insert(s.evidenceEvents).values(
    Array.from({ length: count }, (_, i) => ({
      ...event,
      result: i < problems ? ("error" as const) : ("correct" as const),
    })),
  );
}

const json = async <T>(res: Response, status = 200) => {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
};
const email = (body: string, subject = "Ledger") => ({
  ...{ to: { type: "client", client: "TWB", name: "Ben Clarke" }, subject, body },
  attachments: ["ledger.xlsx"],
});
const newEmail = async (body: string, subject?: string) => {
  const item = { type: "email", engagement: "TWB-FY26", content: email(body, subject) };
  const { id } = await json<{ id: string }>(
    await firm.call("junior", "POST", "/work-items", item),
    201,
  );
  return id;
};
const share = (workItemId: string, note = NOTE, who: Who = "junior") =>
  firm.call(who, "POST", "/me/shared-examples", { workItemId, note });

/** Everything a manager must never learn about happens to this email. */
async function coachedAndSubmitted() {
  const id = await newEmail(FIRST_DRAFT);
  type View = { threads: { id: string }[] };
  await firm.call("junior", "POST", `/work-items/${id}/check`);
  await firm.background.idle();
  const { threads } = await json<View>(await firm.call("junior", "GET", `/work-items/${id}/check`));
  expect(threads.length).toBeGreaterThan(1);
  const [hurried, disputed] = threads.map((thread) => thread.id);
  await json(await firm.call("junior", "POST", `/threads/${hurried}/short-on-time`));
  await json(await firm.call("junior", "POST", `/threads/${disputed}/dispute`, { reason: REASON }));
  const { updatedAt } = await json<{ updatedAt: string }>(
    await firm.call("junior", "GET", `/work-items/${id}`),
  );
  const change = { content: email(SUBMITTED), updatedAt };
  await json(await firm.call("junior", "PUT", `/work-items/${id}`, change));
  await json(await firm.call("junior", "POST", `/work-items/${id}/submit`));
  await firm.background.idle();
  return id;
}

beforeAll(async () => {
  await firm.setUp();
  const { organizationId } = firm;
  await loadPlaybook(db, organizationId, parsePlaybookYaml(read("playbook.yaml")));
  await loadRegister(db, organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
  for (const version of await db
    .select({
      key: s.rules.key,
      skillId: s.ruleVersions.skillId,
      ruleId: s.rules.id,
      ruleVersionId: s.ruleVersions.id,
    })
    .from(s.ruleVersions)
    .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
    .where(eq(s.rules.organizationId, organizationId))) {
    const { key, ...ids } = version;
    rule[key as keyof typeof rule] = ids;
  }
  const [other] = await db
    .select()
    .from(s.organizations)
    .where(eq(s.organizations.slug, "manager-visibility-other"));
  const foreign = { name: "foreign", email: "foreign@manager-visibility.test" };
  foreignJunior = (await db.insert(s.users).values(foreign).returning())[0]?.id ?? "";
  await db
    .insert(s.members)
    .values({ organizationId: other?.id ?? "", userId: foreignJunior, role: "junior" });

  await add(BEFORE, 20, 10);
  await add(LAST, 20, 3);
  await add(BEFORE, 3, 2, rule["COMM-TONE-01"]);
  await add(LAST, 1, 1, rule["COMM-TONE-01"]);
  await add(LAST, 9, 9, { kind: "practice" });
  await add(LAST, 9, 9, { status: "not_scored" });
  await runSnapshots(firm.main.db, new Date());
  emailId = await coachedAndSubmitted();
  exampleId = (await json<{ id: string }>(await share(emailId), 201)).id;
  // One with an answer and one without, so that every answer is compared with both.
  const ask = async (month: Month) =>
    json<{ id: string }>(
      await firm.call("junior", "POST", "/me/number-questions", {
        ...{ skill: "comm.confidentiality", month, text: "Which checks were these?" },
      }),
      201,
    );
  const { id } = await ask(LAST);
  const reply = { text: "Let us look at them together." };
  await json(await firm.call("manager", "PUT", `/number-questions/${id}/answer`, reply));
  await ask(BEFORE);
});
afterAll(() => firm.tearDown());

const viewPath = (id = firm.ids.junior) => `/team/juniors/${id}`;
const viewOf = async (who: "manager" | "junior", month?: Month) => {
  const path = who === "manager" ? viewPath() : "/me/manager-view";
  return json<z.infer<typeof ManagerView>>(
    await firm.call(who, "GET", month ? `${path}?month=${month}` : path),
  );
};
const personOf = (
  who: "junior" | "manager" | "otherManager" | "admin" | "otherJunior",
): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role: who === "otherManager" ? "manager" : who === "otherJunior" ? "junior" : who,
});

describe("every answer to a manager", () => {
  const answers = async () => ({
    juniors: [Team, "/team/juniors"] as const,
    overview: [Overview, "/team/overview"] as const,
    earlier: [Overview, `/team/overview?month=${BEFORE}`] as const,
    junior: [ManagerView, viewPath()] as const,
    months: [Months, `${viewPath()}/months`] as const,
    hard: [Hard, "/playbook/hard-for-everyone"] as const,
  });

  it("has only the listed fields, and there is something in them", async () => {
    for (const [name, [shape, path]] of Object.entries(await answers())) {
      const said = shape.safeParse(await json(await firm.call("manager", "GET", path)));
      expect(said.error?.issues ?? [], name).toEqual([]);
    }
    const view = await viewOf("manager");
    expect(view.skills.length).toBeGreaterThan(5);
    expect(view.sharedExamples).toHaveLength(1);
    expect(view.questions.map((one) => one.answer?.by.name)).toEqual(["manager", undefined]);
    expect(view.skills.find((one) => one.trend.before)).toBeDefined();
  });

  it("covers every route under /team", () => {
    const routes = new Set(firm.app.routes.map((r) => r.path).filter((p) => p.startsWith("/team")));
    // A new report answers only its id; reports have their own list of fields
    // (readiness-reports.test.ts). The newest there is the label and likely range of the later
    // months of a change (D-033): a manager may have them, because they follow from the number
    // of problems beside them, and are left out together with it. One of a missed problem answers only that it was sent
    // (missed-problems.test.ts).
    expect([...routes].sort()).toEqual([
      ...["/team/juniors", "/team/juniors/:id", "/team/juniors/:id/months"],
      ...["/team/juniors/:id/reports", "/team/overview"],
      "/team/shared-examples/:id/missed-problems",
    ]);
  });

  it("has no day, no moment and none of the coaching in its raw text", async () => {
    for (const [name, [, path]] of Object.entries(await answers())) {
      const raw = await (await firm.call("manager", "GET", path)).text();
      expect(raw, name).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      for (const word of [
        ...[REASON, "4,200", "B-1", emailId, "outcome", "short_on_time", "dispute", "thread"],
        ...[
          "finding",
          "revision",
          "practice",
          "coaching",
          "fixedYourself",
          "submitted",
          "aiAssisted",
        ],
      ]) {
        expect(raw, `${name}: ${word}`).not.toContain(word);
      }
    }
  });

  it("doesn't change when the junior works, is coached or adds late evidence", async () => {
    const paths = Object.values(await answers()).map(([, path]) => path);
    const ask = () =>
      Promise.all(paths.map(async (path) => (await firm.call("manager", "GET", path)).text()));
    const before = await ask();
    await coachedAndSubmitted();
    await add(LAST, 7, 7);
    await add(THIS_MONTH, 7, 7);
    expect(await ask()).toEqual(before);
  });
});

describe("a month", () => {
  it("has the frozen numbers, and the trend with its periods", async () => {
    const { month, months, skills } = await viewOf("manager");
    expect([month, months]).toEqual([LAST, [LAST, BEFORE]]);
    const skill = skills.find((one) => one.skill.id === "comm.confidentiality");
    expect(skill).toMatchObject({
      ...{ opportunities: 20, problems: 3, rate: 0.15, label: "early_signal" },
      trend: {
        label: "improving",
        now: { from: LAST, to: LAST, opportunities: 20, problems: 3 },
        before: { from: BEFORE, to: BEFORE, opportunities: 20, problems: 10 },
      },
    });
    expect(skill?.months.map((one) => one.opportunities)).toEqual([0, 0, 0, 0, 20, 20]);
  });

  it("says how many checks there were, but not how many had a problem, below 5", async () => {
    const hidden = { problems: null, rate: null, range: null };
    for (const [month, checks] of [
      [LAST, [3, 1]],
      [BEFORE, [0, 3]],
    ] as const) {
      const answer = await firm.call("manager", "GET", `/team/overview?month=${month}`);
      const team = await json<z.infer<typeof Overview>>(answer);
      const { skills } = await viewOf("manager", month);
      for (const all of [skills, team.juniors.find((one) => one.name === "junior")?.skills]) {
        const skill = all?.find((one) => one.skill.id === "comm.tone");
        expect(skill).toMatchObject({ opportunities: checks[1], ...hidden });
        expect(skill?.months.slice(-2)).toMatchObject(
          checks.map((opportunities) => ({ opportunities, ...hidden })),
        );
      }
    }
    // The junior's own page keeps them.
    const own = await json<{ skills: { skill: { id: string }; months: object[] }[] }>(
      await firm.call("junior", "GET", "/me/progress"),
    );
    const mine = own.skills.find((one) => one.skill.id === "comm.tone");
    expect(mine?.months.slice(-2)).toMatchObject([
      { opportunities: 3, problems: 2 },
      { opportunities: 1, problems: 1 },
    ]);
  });

  it("can be an earlier one, which knows nothing of later ones", async () => {
    const { skills } = await viewOf("manager", BEFORE);
    const skill = skills.find((one) => one.skill.id === "comm.confidentiality");
    expect(skill).toMatchObject({ opportunities: 20, problems: 10, label: "needs_work" });
    expect(skill?.trend).toMatchObject({ label: "not_enough_evidence", before: null });
    expect(skill?.months.at(-1)?.month).toBe(BEFORE);
  });

  it("has no skills when nothing was frozen for it", async () => {
    const view = await viewOf("manager", "2020-01");
    expect(view).toMatchObject({ month: "2020-01", months: [LAST, BEFORE], skills: [] });
  });

  it("keeps the frozen name of a trend, without periods that contradict it", async () => {
    const skillId = rule["COMM-CONF-03"].skillId;
    const setTrend = (trend: "slipping" | "improving") =>
      db.execute(sql`update skill_snapshots set trend = ${trend}::trend
        where junior_id = ${firm.ids.junior} and skill_id = ${skillId}
          and month = ${`${LAST}-01`}::date`);
    await setTrend("slipping");
    try {
      const { skills } = await viewOf("manager");
      expect(skills.find((one) => one.skill.id === "comm.confidentiality")?.trend).toEqual({
        ...{ label: "slipping", now: null, before: null },
      });
    } finally {
      await setTrend("improving");
    }
  });

  it.each([
    ["this one", THIS_MONTH],
    ["a day", `${LAST}-01`],
    ["not a month", "2026-13"],
    ["year zero", "0000-01"],
    ["two", `${LAST}&month=${BEFORE}`],
    ["empty", ""],
  ])("can't be %s", async (_name, month) => {
    const calls: [Who, string][] = [
      ["manager", "/team/overview"],
      ["manager", viewPath()],
      ["junior", "/me/manager-view"],
      ["manager", "/playbook/hard-for-everyone"],
    ];
    for (const [who, path] of calls) {
      const res = await firm.call(who, "GET", `${path}?month=${month}`);
      expect(await json(res, 422), path).toEqual({
        error: { code: "invalid_input", fields: ["month"] },
      });
    }
  });

  it("that isn't over is left out, even if a row for it exists", async () => {
    const early = {
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior },
      ...{ skillId: rule["COMM-CONF-03"].skillId, month: `${THIS_MONTH}-01` },
      ...{ opportunities: 1, problems: 1, trend: "not_enough_evidence" as const },
    };
    const [row] = await db.insert(s.skillSnapshots).values(early).returning();
    try {
      expect((await viewOf("manager")).months).toEqual([LAST, BEFORE]);
    } finally {
      await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.id, row?.id ?? ""));
    }
  });
});

describe("what my manager sees", () => {
  it.each([undefined, BEFORE, "2020-01"])("is the same text, byte by byte (%s)", async (month) => {
    const ask = month ? `?month=${month}` : "";
    const manager = await firm.call("manager", "GET", `${viewPath()}${ask}`);
    const junior = await firm.call("junior", "GET", `/me/manager-view${ask}`);
    expect([manager.status, junior.status]).toEqual([200, 200]);
    const seen = Buffer.from(await junior.arrayBuffer());
    expect(seen.equals(Buffer.from(await manager.arrayBuffer()))).toBe(true);
    expect(seen.toString()).toContain(NOTE);
  });

  it("has the same skills as the team overview", async () => {
    const overview = await json<z.infer<typeof Overview>>(
      await firm.call("manager", "GET", "/team/overview"),
    );
    const { junior, skills, months } = await viewOf("junior");
    expect(overview.juniors).toEqual([{ ...junior, skills }]);
    expect(overview.months).toEqual(months);
  });

  it("is for the junior: others have none, and another junior gets their own", async () => {
    for (const who of ["manager", "admin", "outsider"] as const) {
      const res = await firm.call(who, "GET", "/me/manager-view");
      expect(await json(res, 403)).toEqual({ error: { code: "forbidden" } });
    }
    const res = await firm.call("otherJunior", "GET", "/me/manager-view");
    expect(await json(res)).toEqual({
      junior: { id: firm.ids.otherJunior, name: "otherJunior" },
      ...{ month: LAST, months: [], skills: [], sharedExamples: [], questions: [] },
    });
  });
});

describe("a junior who isn't this manager's", () => {
  const answer = async (who: Who, id: string) => {
    const res = await firm.call(who, "GET", viewPath(id));
    return [res.status, Object.fromEntries(res.headers), await res.text()];
  };

  it("gives the same answer as one who doesn't exist", async () => {
    const missing = await answer("manager", NOBODY);
    expect([missing[0], missing[2]]).toEqual([404, '{"error":{"code":"junior_not_found"}}']);
    const others = [firm.ids.otherJunior, foreignJunior, firm.ids.manager, firm.ids.admin, "nope"];
    for (const id of others) expect(await answer("manager", id), id).toEqual(missing);
    expect(await answer("otherManager", firm.ids.junior)).toEqual(missing);
    const team = await firm.call("otherManager", "GET", "/team/overview");
    expect(await json(team)).toEqual({ month: LAST, months: [], juniors: [], summary: null });
  });

  it("is what they become when the assignment ends, at once", async () => {
    const both = { managerId: firm.ids.manager, juniorId: firm.ids.junior };
    const path = `/admin/assignments/${both.managerId}/${both.juniorId}`;
    await json(await firm.call("admin", "DELETE", path));
    try {
      expect(await answer("manager", firm.ids.junior)).toEqual(await answer("manager", NOBODY));
      const team = await firm.call("manager", "GET", "/team/overview");
      expect(await json(team)).toMatchObject({ months: [], juniors: [] });
      // The junior still sees what a manager would get.
      expect((await viewOf("junior")).sharedExamples).toHaveLength(1);
    } finally {
      await firm.call("admin", "POST", "/admin/assignments", both);
    }
    expect((await answer("manager", firm.ids.junior))[0]).toBe(200);
  });

  it.each(["junior", "admin", "outsider"] as const)("the %s can't call it at all", async (who) => {
    for (const path of [viewPath(), viewPath(NOBODY), "/team/overview"]) {
      const res = await firm.call(who, "GET", path);
      expect(await json(res, 403)).toEqual({ error: { code: "forbidden" } });
    }
  });
});

describe("a shared example", () => {
  const list = async (who: Who = "junior") =>
    (
      await json<{ examples: Record<string, unknown>[] }>(
        await firm.call(who, "GET", "/me/shared-examples"),
      )
    ).examples;

  it("is the submitted version and the note, and nothing around it", async () => {
    const { sharedExamples } = await viewOf("manager");
    expect(sharedExamples).toEqual([
      { id: exampleId, type: "email", title: "Ledger", note: NOTE, content: email(SUBMITTED) },
    ]);
  });

  it("is in the junior's own list with its date", async () => {
    expect(await list()).toEqual([
      {
        ...{ id: exampleId, workItemId: emailId, type: "email", title: "Ledger", note: NOTE },
        reports: 0,
        sharedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      },
    ]);
    expect(await list("otherJunior")).toEqual([]);
  });

  it("can't be a draft, somebody else's work, work without text, or shared twice", async () => {
    const draft = await newEmail("Not finished");
    await firm.call("junior", "POST", `/work-items/${draft}/check`);
    await firm.background.idle();
    const refused = async (res: Response, status: number, code: string) =>
      expect(await json(res, status)).toEqual({ error: { code } });
    await refused(await share(draft), 409, "not_submitted");
    await refused(await share(emailId), 409, "already_shared");
    await refused(await share(emailId, NOTE, "otherJunior"), 404, "work_item_not_found");
    await refused(await share(NOBODY), 404, "work_item_not_found");
    await refused(await share("nope"), 404, "work_item_not_found");
    await refused(await share(emailId, NOTE, "manager"), 403, "forbidden");
    const long = await share(emailId, "x".repeat(1_001));
    expect(await json(long, 422)).toEqual({ error: { code: "invalid_input", fields: ["note"] } });

    const old = await newEmail("Old", "Old");
    const day = new Date("2025-01-01T00:00:00Z");
    await db
      .update(s.workItems)
      .set({ status: "closed", submittedAt: day, closedAt: day, textClearedAt: day })
      .where(eq(s.workItems.id, old));
    await refused(await share(old), 409, "text_cleared");
    expect(await list()).toHaveLength(1);
  });

  it("is gone for the manager once it is no longer shared, and only the junior decides", async () => {
    const id = await newEmail("Second", "Second");
    await json(await firm.call("junior", "POST", `/work-items/${id}/submit`));
    await firm.background.idle();
    const second = await json<{ id: string }>(await share(id, ""), 201);
    const titles = async () => (await viewOf("manager")).sharedExamples.map((one) => one.title);
    expect(await titles()).toEqual(["Second", "Ledger"]);

    const unshare = (who: Who, example = second.id) =>
      firm.call(who, "DELETE", `/me/shared-examples/${example}`);
    expect((await unshare("manager")).status).toBe(403);
    for (const res of [await unshare("otherJunior"), await unshare("junior", "nope")]) {
      expect(await json(res, 404)).toEqual({ error: { code: "example_not_found" } });
    }
    expect(await titles()).toHaveLength(2);
    expect(await json(await unshare("junior"))).toEqual({ deleted: true });
    expect(await titles()).toEqual(["Ledger"]);
    expect((await unshare("junior")).status).toBe(404);
  });
});

describe("asking the database directly", () => {
  /** What the database hands this person, whatever the API would have done. */
  const asked = (who: Parameters<typeof personOf>[0], junior = firm.ids.junior) =>
    asPerson(firm.main.db, personOf(who), async (tx) => ({
      table: (await tx.select().from(s.sharedExamples)).length,
      snapshots: (await tx.select().from(s.skillSnapshots)).length > 0,
      examples: [...(await tx.execute(sql`select * from app_shared_examples(${junior}::uuid)`))],
    }));

  it("gives a manager the shared version, but not the table, the work or its dates", async () => {
    const { table, snapshots, examples } = await asked("manager");
    expect([table, snapshots]).toEqual([0, true]);
    expect(examples).toEqual([
      { id: exampleId, type: "email", title: "Ledger", note: NOTE, content: email(SUBMITTED) },
    ]);
    expect(await asked("junior")).toMatchObject({ table: 1, snapshots: true, examples });
  });

  it("gives nobody else anything", async () => {
    for (const who of ["otherManager", "admin", "otherJunior"] as const) {
      expect(await asked(who), who).toEqual({ table: 0, snapshots: false, examples: [] });
    }
    expect((await asked("manager", firm.ids.otherJunior)).examples).toEqual([]);
    // Claiming another organization, or being no one.
    for (const [user, organization] of [
      [firm.ids.outsider, firm.organizationId],
      ["", firm.organizationId],
      [firm.ids.manager, NOBODY],
    ]) {
      const rows = await firm.main.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${user}, true),
          set_config('app.organization_id', ${organization}, true)`);
        return tx.execute(sql`select * from app_shared_examples(${firm.ids.junior}::uuid)`);
      });
      expect([...rows]).toEqual([]);
    }
  });

  it("shows no draft and nobody else's work, even if such a row was written", async () => {
    const draft = await newEmail("Secret draft");
    const mine = { organizationId: firm.organizationId, note: "x" };
    await db
      .insert(s.sharedExamples)
      .values([{ ...mine, juniorId: firm.ids.junior, workItemId: draft }]);
    expect((await asked("manager")).examples).toHaveLength(1);
    await db.delete(s.sharedExamples).where(eq(s.sharedExamples.workItemId, draft));

    const other = { managerId: firm.ids.otherManager, juniorId: firm.ids.otherJunior };
    await firm.call("admin", "POST", "/admin/assignments", other);
    await db
      .update(s.sharedExamples)
      .set({ juniorId: firm.ids.otherJunior })
      .where(eq(s.sharedExamples.id, exampleId));
    expect((await asked("otherManager", firm.ids.otherJunior)).examples).toEqual([]);
    await db
      .update(s.sharedExamples)
      .set({ juniorId: firm.ids.junior })
      .where(eq(s.sharedExamples.id, exampleId));
  });
});

describe("GET /playbook/hard-for-everyone", () => {
  const juniors: string[] = [];
  const hard = async (month?: Month, who: Who = "manager") =>
    json<z.infer<typeof Hard>>(
      await firm.call(who, "GET", `/playbook/hard-for-everyone${month ? `?month=${month}` : ""}`),
    );
  const DIS = "COMM-DIS-01";

  beforeAll(async () => {
    const { organizationId } = firm;
    for (let i = 0; i < 6; i++) {
      const user = { name: `extra ${i}`, email: `extra${i}@manager-visibility.test` };
      const [added] = await db.insert(s.users).values(user).returning();
      juniors.push(added?.id ?? "");
      const member = { organizationId, userId: added?.id ?? "", role: "junior" as const };
      await db.insert(s.members).values(member);
    }
  });
  const drafts = (junior: number, count: number, problems: number, over: Partial<Event> = {}) =>
    add(LAST, count, problems, { juniorId: juniors[junior] ?? "", ...rule[DIS], ...over });

  it("says nothing about 4 juniors, and names the rule and a count for 5", async () => {
    for (const junior of [0, 1, 2]) await drafts(junior, 3, 3);
    await drafts(3, 3, 0);
    // Too few checks, and events that count nowhere, don't make a fifth junior.
    await drafts(4, 2, 2);
    await drafts(4, 5, 5, { kind: "practice" });
    await drafts(4, 5, 5, { status: "not_scored" });
    await drafts(4, 5, 5, { occurredAt: new Date(`${THIS_MONTH}-01T00:00:00Z`) });
    expect((await hard()).rules).toEqual([]);

    await drafts(4, 1, 0);
    const [content] = await db
      .select({ rule: s.ruleVersions.content })
      .from(s.ruleVersions)
      .where(eq(s.ruleVersions.id, rule[DIS].ruleVersionId));
    const { title, skill } = content?.rule ?? {};
    expect(await hard()).toEqual({ month: LAST, rules: [{ id: DIS, title, skill, juniors: 5 }] });
  });

  it("answers everyone in the firm the same, and nobody outside it", async () => {
    const said = await hard();
    for (const who of ["junior", "admin"] as const)
      expect(await hard(undefined, who)).toEqual(said);
    expect((await hard(undefined, "outsider")).rules).toEqual([]);
    expect((await firm.app.request("/playbook/hard-for-everyone")).status).toBe(401);
  });

  it("needs half of them to have a problem more than half of the time", async () => {
    // Four of five have a problem; then one of the four only half of the time, and so on.
    await drafts(5, 3, 0);
    expect((await hard()).rules).toMatchObject([{ juniors: 6 }]);
    // The fourth now has 3 problems in 6, exactly half: 3 of 6 juniors are left, still half.
    await drafts(4, 3, 1);
    expect((await hard()).rules).toMatchObject([{ juniors: 6 }]);
    await drafts(2, 3, 0);
    expect((await hard()).rules).toEqual([]);
  });

  it("counts like the calculation in packages/core, for the same 90 days", async () => {
    await drafts(2, 1, 1);
    await add(BEFORE, 3, 3, { juniorId: juniors[0] ?? "", ...rule[DIS] });
    const from = new Date(Date.parse(`${THIS_MONTH}-01T00:00:00Z`) - 90 * 86_400_000);
    // The first moment of the window counts, the one before doesn't.
    await drafts(4, 2, 2, { occurredAt: from });
    await drafts(1, 9, 0, { occurredAt: new Date(from.getTime() - 1) });
    const day = (moment: number) => new Date(moment).toISOString().slice(0, 10);
    const to = day(Date.parse(`${THIS_MONTH}-01T00:00:00Z`) - 1);
    const expected = await asSystem(firm.main.db, firm.organizationId, (tx) =>
      rulesHardForEveryone(tx, { from: day(from.getTime()), to }),
    );
    expect(expected).toEqual([{ id: DIS, juniors: 6 }]);
    expect((await hard()).rules.map(({ id, juniors }) => ({ id, juniors }))).toEqual(expected);
  });

  it("is refused for a month that isn't over by the database too", async () => {
    const ask = (month: string) =>
      asPerson(firm.main.db, personOf("manager"), async (tx) => [
        ...(await tx.execute(sql`select * from app_hard_for_everyone(${month}::date)`)),
      ]);
    expect(await ask(`${LAST}-01`)).toHaveLength(1);
    // Any day of a month means the whole month, so days can't be compared with each other.
    expect(await ask(`${LAST}-20`)).toEqual(await ask(`${LAST}-01`));
    expect(await ask(`${THIS_MONTH}-01`)).toEqual([]);
  });
});
