/**
 * Readiness reports (M7.4): what they say, who may read and change them in which state, and
 * that the database refuses the rest by itself. The raw answers are compared with a list of
 * every field, so one for a score or a recommendation fails here. How a skill gets into a
 * list is tested in packages/core.
 */
import { addMonths, lastFinishedMonth, wholeMonths } from "@groundwork/core";
import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { Person } from "../src/auth/auth.js";
import type { Database } from "../src/db/client.js";
import { asPerson, asSystem, type CanTransact, type Transaction } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import {
  createReport,
  deleteDraft,
  finalizeReport,
  setDone,
  shareReport,
} from "../src/evidence/reports.js";
import { recalculateSnapshots } from "../src/evidence/snapshots.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("readiness-reports");
const { db } = firm.owner;
const NOBODY = "00000000-0000-4000-8000-000000000000";
const TO = lastFinishedMonth(new Date());
const FROM = addMonths(TO, -4);
const PERIOD = { from: FROM, to: TO };

// --- Every field a report may have ----------------------------------------------------------

const MonthText = z.string().regex(/^\d{4}-\d{2}$/);
const Moment = z.iso.datetime().nullable();
const Name = z.strictObject({ id: z.uuid(), name: z.string() });
const Skill = z.strictObject({ id: z.string(), area: z.string(), name: z.string() });
const counts = { opportunities: z.number().int(), problems: z.number().int() };
const maybeCounts = { ...counts, problems: counts.problems.nullable() };
const Range = z.strictObject({ low: z.number(), high: z.number() }).nullable();
const Period = z.strictObject({ from: MonthText, to: MonthText, ...counts, rate: z.number() });
const numbers = { ...maybeCounts, rate: z.number().nullable(), range: Range };
const label = z.enum([
  ...(["strong", "strong_or_developing", "developing", "developing_or_needs_work"] as const),
  ...(["needs_work", "early_signal", "not_enough_evidence"] as const),
]);
/**
 * The later months with their label and likely range (D-033). A manager may have both, since
 * they follow from the numbers beside them, and without those there is no period at all.
 */
const LaterMonths = Period.extend({ range: Range, label });
const Statement = z.strictObject({
  ...{ skill: Skill, ...numbers, label, reason: z.enum(["level", "change"]) },
  hardForMany: z.boolean(),
  change: z
    .strictObject({
      label: z.enum(["improving", "slipping"]),
      ...{ before: Period.nullable(), now: LaterMonths.nullable() },
    })
    .nullable(),
});
const Report = z.strictObject({
  ...{ id: z.uuid(), junior: Name, manager: Name.nullable(), from: MonthText, to: MonthText },
  state: z.enum(["draft", "shared", "commented", "final"]),
  // Always there, in every state (D-016, D-020, D-030).
  notes: z.tuple(
    [
      z.literal("measured_before_groundworks_help"),
      z.literal("other_tools_may_have_been_used"),
      z.literal("people_decide"),
      z.literal("only_about_written_work"),
    ],
    z.literal("junior_has_not_commented"),
  ),
  skills: z.array(
    z.strictObject({
      ...{ skill: Skill, ...numbers, label, hardForMany: z.boolean() },
      trend: z.strictObject({
        label: z.enum(["improving", "slipping", "no_clear_change", "not_enough_evidence"]),
        ...{ now: Period.nullable(), before: Period.nullable() },
      }),
      months: z.array(z.strictObject({ month: MonthText, ...numbers })),
    }),
  ),
  ...{ strengths: z.array(Statement), needsSupport: z.array(Statement) },
  comments: z.array(
    z.strictObject({ section: z.enum(["skills", "strengths", "needs_support"]), text: z.string() }),
  ),
  questions: z.array(
    z.strictObject({
      ...{ id: z.uuid(), skill: Skill, from: MonthText, to: MonthText, text: z.string() },
      answer: z.strictObject({ text: z.string(), by: Name.nullable() }).nullable(),
      ...{ askedOn: z.iso.date(), holdsUntil: Moment },
    }),
  ),
  ...{ createdAt: Moment, sharedAt: Moment, doneAt: Moment, finalizedAt: Moment },
});
type Report = z.infer<typeof Report>;
const List = z.strictObject({
  reports: z.array(
    z.strictObject({
      ...{ id: z.uuid(), junior: Name, from: MonthText, to: MonthText },
      state: z.enum(["draft", "shared", "commented", "final"]),
      createdAt: z.iso.datetime(),
    }),
  ),
  // Which months, whose and when. No numbers, no text and nobody who did it (D-030).
  deletedDrafts: z.array(
    z.strictObject({
      ...{ id: z.uuid(), junior: Name, from: MonthText, to: MonthText },
      deletedAt: z.iso.datetime(),
    }),
  ),
});

// --- The firm -------------------------------------------------------------------------------

const skill: Record<string, string> = {};
/** Rows of one junior and skill, one [problems, opportunities] for each month up to `TO`. */
async function freeze(juniorId: string, key: string, all: [number, number][]) {
  await db.insert(s.skillSnapshots).values(
    all.map(([problems, opportunities], i) => ({
      ...{ organizationId: firm.organizationId, juniorId, skillId: skill[key] ?? "" },
      month: `${addMonths(TO, i + 1 - all.length)}-01`,
      ...{ problems, opportunities, trend: "no_clear_change" as const },
    })),
  );
}
/** Instead of the usual months of these skills. */
async function refreeze(all: Record<string, [number, number][]>) {
  await db.delete(s.skillSnapshots).where(inFirm(s.skillSnapshots));
  for (const [key, months] of Object.entries(all)) await freeze(firm.ids.junior, key, months);
}
const five = (one: [number, number]) => Array.from({ length: 5 }, () => one);
const inFirm = (
  table: typeof s.skillSnapshots | typeof s.readinessReports | typeof s.evidenceEvents,
) => eq(table.organizationId, firm.organizationId);

beforeAll(async () => {
  await firm.setUp();
  for (const key of ["comm.clarity", "comm.tone", "wp.sources", "wp.ticks"]) {
    const [row] = await db
      .insert(s.skills)
      .values({
        organizationId: firm.organizationId,
        key,
        area: "Area",
        name: key,
        description: "",
      })
      .returning();
    skill[key] = row?.id ?? "";
  }
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  for (const table of [s.readinessReports, s.skillSnapshots, s.evidenceEvents]) {
    await db.delete(table).where(inFirm(table));
  }
  await db.delete(s.deletedDrafts).where(eq(s.deletedDrafts.organizationId, firm.organizationId));
  await freeze(firm.ids.junior, "comm.clarity", five([0, 20]));
  await freeze(firm.ids.junior, "comm.tone", five([12, 20]));
  await freeze(firm.ids.junior, "wp.sources", five([0, 0]));
  await freeze(firm.ids.junior, "wp.ticks", [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 1],
    [2, 2],
  ]);
});

const json = async <T>(res: Response, status = 200) => {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
};
const refused = async (res: Response, status: number, code: string, details = {}) =>
  expect(await json(res, status)).toEqual({ error: { code, ...details } });

const create = (who: Who = "manager", period: object = PERIOD, id = firm.ids.junior) =>
  firm.call(who, "POST", `/team/juniors/${id}/reports`, period);
const draft = async (period: object = PERIOD, id?: string) =>
  (await json<{ id: string }>(await create("manager", period, id), 201)).id;
const share = (id: string, who: Who = "manager") => firm.call(who, "POST", `/reports/${id}/share`);
const finalize = (id: string, who: Who = "manager") =>
  firm.call(who, "POST", `/reports/${id}/finalize`);
const COMMENTS = [{ section: "needs_support", text: "I had few chances in October." }];
const comment = (id: string, comments: object[] = COMMENTS, who: Who = "junior") =>
  firm.call(who, "PUT", `/reports/${id}/comments`, { comments });
const done = (id: string, isDone = true, who: Who = "junior") =>
  firm.call(who, "PUT", `/reports/${id}/done`, { done: isDone });
const remove = (id: string, who: Who = "manager") => firm.call(who, "DELETE", `/reports/${id}`);
const open = (id: string, who: Who = "manager") => firm.call(who, "GET", `/reports/${id}`);
const read = async (id: string, who: Who = "manager") => json<Report>(await open(id, who));

type State = Report["state"];
/** A report that got to this state through the API. */
async function reportIn(state: State) {
  const id = await draft();
  if (state !== "draft") await json(await share(id));
  if (state === "commented" || state === "final") await json(await comment(id));
  if (state === "final") {
    await json(await done(id));
    await json(await finalize(id));
  }
  return id;
}
/** As if it had been shared this long ago. */
const sharedAgo = (id: string, ago: string) =>
  db
    .update(s.readinessReports)
    .set({ sharedAt: sql`now() - ${ago}::interval` })
    .where(eq(s.readinessReports.id, id));
const stored = async (id: string) =>
  (await db.select().from(s.readinessReports).where(eq(s.readinessReports.id, id)))[0];
const STATES: State[] = ["draft", "shared", "commented", "final"];

const roles = { junior: "junior", otherJunior: "junior", admin: "admin" } as Record<string, s.Role>;
const personOf = (who: Who): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role: roles[who] ?? "manager",
});

/**
 * The second starts while the first is done but not stored, and has time to go wrong. Answers
 * with what the second said, or its error's code.
 */
type Step = (on: Database) => Promise<unknown>;
async function atOnce(first?: Step, second?: Step) {
  let other: Promise<unknown> | undefined;
  await firm.main.db.transaction(async (tx) => {
    await first?.(tx as unknown as Database);
    other = second?.(firm.main.db).catch((error: { code: string }) => error.code);
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  return other;
}

// --- What it says ---------------------------------------------------------------------------

describe("a report", () => {
  it.each(STATES)("as %s has only the listed fields and always its notes", async (state) => {
    const res = await open(await reportIn(state));
    const raw = await res.text();
    expect(Report.safeParse(JSON.parse(raw)).error?.issues ?? []).toEqual([]);
    expect(raw).not.toMatch(/score|recommend|hire|reject|extend|overall|unaided/i);
    const list = await json(await firm.call("manager", "GET", "/reports"));
    expect(List.safeParse(list).error?.issues ?? []).toEqual([]);
  });

  it("has no column for a score or a recommendation", () => {
    expect(Object.keys(getTableColumns(s.readinessReports)).sort()).toEqual([
      ...["comments", "content", "createdAt", "doneAt", "finalizedAt", "id", "juniorComment"],
      ...[
        "juniorId",
        "managerId",
        "organizationId",
        "periodEnd",
        "periodStart",
        "sharedAt",
        "state",
      ],
    ]);
  });

  it("adds up the months of the period, with the counts behind each statement", async () => {
    const { skills, strengths, needsSupport, ...rest } = await read(await draft());
    expect(rest).toMatchObject({
      ...PERIOD,
      junior: { name: "junior" },
      manager: { name: "manager" },
    });
    expect(strengths).toMatchObject([
      { skill: { id: "comm.clarity" }, opportunities: 100, problems: 0, label: "strong" },
    ]);
    expect(needsSupport).toMatchObject([
      { skill: { id: "comm.tone" }, opportunities: 100, problems: 60, rate: 0.6 },
    ]);
    expect(skills.map((one) => one.skill.id)).toEqual(Object.keys(skill));
    expect(skills[1]?.months.map((one) => one.month)).toEqual(
      [4, 3, 2, 1, 0].map((back) => addMonths(TO, -back)),
    );
  });

  it("says when there is too little evidence, and makes no statement of it", async () => {
    const { skills, strengths, needsSupport } = await read(await draft());
    const thin = { problems: null, rate: null, range: null, label: "not_enough_evidence" };
    expect(skills[2]).toMatchObject({ skill: { id: "wp.sources" }, opportunities: 0, ...thin });
    expect(skills[3]).toMatchObject({ skill: { id: "wp.ticks" }, opportunities: 3, ...thin });
    const named = [...strengths, ...needsSupport].map((one) => one.skill.id);
    expect(named).toEqual(["comm.clarity", "comm.tone"]);
  });

  it("knows nothing of the months around the period", async () => {
    const period = { from: addMonths(TO, -3), to: addMonths(TO, -1) };
    const { skills } = await read(await draft(period));
    expect(skills[1]).toMatchObject({ opportunities: 60, problems: 36 });
    expect(skills[1]?.months).toHaveLength(3);
    expect(skills[3]).toMatchObject({ opportunities: 1, problems: null });
  });
});

// --- Numbers that rest on few checks --------------------------------------------------------

describe("a month with fewer than 5 checks", () => {
  const HIDDEN = { problems: null, rate: null, range: null };
  const upTo = async (back: number, from = FROM) =>
    (await read(await draft({ from, to: addMonths(TO, -back) }))).skills[0];

  it("has no number of problems, and the total doesn't give it away", async () => {
    await refreeze({
      "comm.clarity": [
        [4, 20],
        [5, 20],
        [2, 20],
        [2, 3],
        [1, 20],
      ],
    });
    const whole = await upTo(0);
    expect(whole?.months.map((one) => one.problems)).toEqual([4, 5, 2, null, 1]);
    expect(whole).toMatchObject({ opportunities: 83, ...HIDDEN });
    // What it means is still said, and a period without that month has its numbers.
    expect(whole?.label).toBe("developing");
    expect(await upTo(2)).toMatchObject({ opportunities: 60, problems: 11 });
  });

  it("counts in a total with others, which no other report cuts through", async () => {
    await refreeze({ "comm.clarity": five([1, 3]) });
    const totals = [];
    for (const back of [4, 3, 2, 1, 0]) totals.push((await upTo(back))?.problems);
    expect(totals).toEqual([null, 2, null, 4, null]);
    expect((await upTo(1, addMonths(FROM, 1)))?.problems).toBeNull();
    expect((await upTo(1, addMonths(FROM, 2)))?.problems).toBe(2);
  });

  it("leaves out the halves of a change, and keeps what they say", async () => {
    await refreeze({
      "comm.clarity": [
        [10, 20],
        [9, 20],
        [1, 1],
        [1, 20],
        [1, 20],
      ],
    });
    const { strengths } = await read(await draft());
    expect(strengths).toMatchObject([
      { ...HIDDEN, reason: "change", change: { label: "improving", before: null } },
    ]);
    // The other half is made of whole months, and says nothing about the first.
    expect(strengths[0]?.change?.now).toMatchObject({ problems: 2, opportunities: 40 });
  });

  it("leaves out the periods of a trend, on the manager's page and in the report", async () => {
    await refreeze({
      "comm.clarity": [
        [9, 20],
        [9, 20],
        [9, 20],
        [1, 20],
        [1, 20],
        [1, 4],
      ],
    });
    await db.update(s.skillSnapshots).set({ trend: "improving" }).where(inFirm(s.skillSnapshots));
    type View = Pick<Report, "skills">;
    const page = async (who: Who, path: string) => json<View>(await firm.call(who, "GET", path));
    const views = [
      await page("manager", `/team/juniors/${firm.ids.junior}`),
      await page("junior", "/me/manager-view"),
      await read(await draft()),
    ];
    for (const { skills } of views) {
      expect(skills[0]?.trend).toMatchObject({
        ...{ label: "improving", now: null, before: { problems: 27, opportunities: 60 } },
      });
    }
  });

  it("has none in a final report from before either, whose stored numbers stay", async () => {
    await refreeze({ "comm.clarity": [...five([5, 20]).slice(1), [1, 1]] });
    await db.delete(s.readinessReports).where(inFirm(s.readinessReports));
    const id = await draft({ from: addMonths(TO, -3), to: TO });
    await json(await share(id));
    await json(await done(id));
    await json(await finalize(id));
    const row = await stored(id);
    expect(row?.content).toMatchObject({ skills: [{ opportunities: 61, problems: 16 }] });
    for (const who of ["manager", "junior"] as const) {
      const { skills } = await read(id, who);
      expect(skills[0]).toMatchObject({ opportunities: 61, ...HIDDEN });
      expect(skills[0]?.months.map((one) => one.problems)).toEqual([5, 5, 5, null]);
    }
    expect(await stored(id)).toEqual(row);
  });
});

// --- The later months of a change (D-033) ----------------------------------------------------

describe("a statement that rests on a change", () => {
  const months = (back: number, to = back) => ({
    ...{ from: addMonths(TO, -back), to: addMonths(TO, -to) },
  });
  const CHANGED: Record<string, [number, number][]> = {
    "comm.clarity": [
      [6, 14],
      [6, 13],
      [6, 13],
      [3, 20],
      [3, 20],
    ],
    "comm.tone": [
      [1, 20],
      [1, 20],
      [0, 20],
      [4, 10],
      [4, 10],
    ],
    "wp.sources": five([0, 20]),
  };
  const LATER = {
    strengths: { ...months(1, 0), problems: 6, opportunities: 40, label: "strong_or_developing" },
    support: { ...months(1, 0), problems: 8, opportunities: 20, label: "developing_or_needs_work" },
  };

  it("has the later months with their own label, for the manager and the junior", async () => {
    await refreeze(CHANGED);
    const id = await draft();
    await json(await share(id));
    const report = await read(id);
    expect(report.strengths).toMatchObject([
      {
        ...{ skill: { id: "comm.clarity" }, reason: "change", problems: 24, opportunities: 80 },
        label: "developing_or_needs_work",
        change: { label: "improving", before: { problems: 18, opportunities: 40 } },
      },
      // Nothing changed here, so there is nothing to add.
      { skill: { id: "wp.sources" }, reason: "level", change: null },
    ]);
    expect(report.strengths[0]?.change?.now).toMatchObject(LATER.strengths);
    expect(report.needsSupport).toMatchObject([
      {
        ...{ skill: { id: "comm.tone" }, reason: "change", problems: 10, opportunities: 80 },
        label: "strong_or_developing",
        change: { label: "slipping", before: { problems: 2, opportunities: 60 } },
      },
    ]);
    expect(report.needsSupport[0]?.change?.now).toMatchObject(LATER.support);
    expect(await read(id, "junior")).toEqual(report);
  });

  it("has them in a final report too, whose stored content has no such label", async () => {
    await refreeze(CHANGED);
    const id = await draft();
    await json(await share(id));
    await json(await done(id));
    await json(await finalize(id));
    const row = await stored(id);
    const { strengths } = (row?.content ?? {}) as Partial<Report>;
    // Exactly what reports from before this change have stored.
    expect(Object.keys(strengths?.[0]?.change?.now ?? {}).sort()).toEqual([
      ...["from", "opportunities", "problems", "rate", "to"],
    ]);
    for (const who of ["manager", "junior"] as const) {
      const report = await read(id, who);
      expect(Report.safeParse(report).error?.issues ?? []).toEqual([]);
      expect(report.strengths[0]?.change?.now).toMatchObject(LATER.strengths);
      expect(report.needsSupport[0]?.change?.now).toMatchObject(LATER.support);
    }
    expect(await stored(id)).toEqual(row);
  });

  it("doesn't label later months whose number isn't told", async () => {
    await refreeze({
      "comm.clarity": [
        [10, 20],
        [9, 20],
        [9, 20],
        [1, 20],
        [0, 3],
      ],
    });
    const { strengths } = await read(await draft());
    expect(strengths).toMatchObject([
      { reason: "change", problems: null, change: { before: { problems: 28 }, now: null } },
    ]);
  });
});

// Hand-made months until the simulated juniors of M6.6 exist.
describe("the report of each profile", () => {
  const profiles: [string, Record<string, [number, number][]>, string[], string[]][] = [
    [
      "a fast learner",
      {
        "comm.clarity": [
          [10, 20],
          [7, 20],
          [3, 20],
          [1, 20],
          [0, 20],
        ],
        "comm.tone": [
          [12, 20],
          [8, 20],
          [4, 20],
          [1, 20],
          [1, 20],
        ],
        "wp.sources": five([1, 20]),
        "wp.ticks": five([0, 3]),
      },
      ["comm.clarity", "comm.tone", "wp.sources"],
      [],
    ],
    [
      "slow but steady",
      {
        "comm.clarity": [
          [6, 20],
          [5, 20],
          [5, 20],
          [4, 20],
          [4, 20],
        ],
        "comm.tone": [
          [5, 20],
          [5, 20],
          [4, 20],
          [4, 20],
          [3, 20],
        ],
        "wp.sources": five([1, 20]),
      },
      ["wp.sources"],
      [],
    ],
    [
      "one that plateaus on one skill",
      {
        "comm.clarity": [
          [9, 20],
          [6, 20],
          [3, 20],
          [1, 20],
          [1, 20],
        ],
        "comm.tone": five([9, 20]),
        "wp.sources": five([1, 20]),
      },
      ["comm.clarity", "wp.sources"],
      ["comm.tone"],
    ],
    [
      "one who struggles with a rule everyone fails",
      { "comm.clarity": five([1, 20]), "comm.tone": five([3, 20]), "wp.ticks": five([6, 8]) },
      ["comm.clarity"],
      ["wp.ticks"],
    ],
  ];
  it.each(profiles)("%s matches it", async (_name, months, strong, weak) => {
    await db.delete(s.skillSnapshots).where(inFirm(s.skillSnapshots));
    for (const [key, all] of Object.entries(months)) await freeze(firm.ids.junior, key, all);
    const { strengths, needsSupport } = await read(await draft());
    expect(strengths.map((one) => one.skill.id)).toEqual(strong);
    expect(needsSupport.map((one) => one.skill.id)).toEqual(weak);
  });
});

// --- Making one -----------------------------------------------------------------------------

describe("creating a report", () => {
  it.each([
    ["a month that isn't over", { from: FROM, to: addMonths(TO, 1) }, ["to"]],
    ["a month before there were any", { from: addMonths(TO, -5), to: TO }, ["from"]],
    ["both", { from: "2020-01", to: "2020-02" }, ["from", "to"]],
    ["backwards", { from: TO, to: FROM }, ["to"]],
    ["days", { from: `${FROM}-01`, to: TO }, ["from"]],
    ["nothing", {}, ["from", "to"]],
  ])("refuses %s", async (_name, period, fields) => {
    await refused(await create("manager", period), 422, "invalid_input", { fields });
  });

  it("refuses a last month that isn't frozen yet, so none is left out quietly", async () => {
    await db
      .delete(s.skillSnapshots)
      .where(and(inFirm(s.skillSnapshots), eq(s.skillSnapshots.month, `${TO}-01`)));
    await refused(await create(), 422, "invalid_input", { fields: ["to"] });
  });

  it("is for the junior's own managers", async () => {
    for (const who of ["junior", "admin"] as const)
      await refused(await create(who), 403, "forbidden");
    await refused(await create("otherManager"), 404, "junior_not_found");
    for (const id of [firm.ids.otherJunior, firm.ids.admin, NOBODY, "nope"]) {
      await refused(await create("manager", PERIOD, id), 404, "junior_not_found");
    }
  });

  it("makes one draft when it is pressed several times at once", async () => {
    const ids = await Promise.all([draft(), draft(), draft()]);
    expect(new Set(ids).size).toBe(1);
    // Other months, or the same after this one was shared, are another report.
    expect(await draft({ from: TO, to: TO })).not.toBe(ids[0]);
    await json(await share(ids[0] ?? ""));
    expect(await draft()).not.toBe(ids[0]);
  });
});

// --- The steps ------------------------------------------------------------------------------

describe("the steps through the API", () => {
  it("go from draft to final with a comment, which both of them read", async () => {
    const id = await draft();
    expect(await read(id)).toMatchObject({ state: "draft", sharedAt: null, finalizedAt: null });
    expect(await json(await share(id))).toEqual({ state: "shared" });
    expect(await json(await comment(id))).toEqual({ state: "commented" });
    expect(await json(await done(id))).toEqual({ done: true });
    expect(await json(await finalize(id))).toEqual({ state: "final" });
    const report = await read(id);
    expect(report).toMatchObject({ state: "final", comments: COMMENTS });
    expect(report.notes).not.toContain("junior_has_not_commented");
    expect([report.sharedAt, report.doneAt, report.finalizedAt]).not.toContain(null);
  });

  it.each([
    ["draft", ["shared", "waiting_for_junior", "report_not_found", "report_not_found", "deleted"]],
    [
      "shared",
      ["report_not_a_draft", "waiting_for_junior", "commented", "done", "report_not_a_draft"],
    ],
    // A comment alone doesn't make it possible to finalize (D-030).
    [
      "commented",
      ["report_not_a_draft", "waiting_for_junior", "commented", "done", "report_not_a_draft"],
    ],
    [
      "final",
      ["report_not_a_draft", "report_final", "report_final", "report_final", "report_not_a_draft"],
    ],
  ] as [State, string[]][])(
    "answer share, finalize, comment, done and delete as %s",
    async (state, expected) => {
      const said: string[] = [];
      for (const step of [share, finalize, comment, done, remove]) {
        const res = await step(await reportIn(state));
        const answer = (await res.json()) as { state?: string; error?: { code: string } };
        said.push(answer.state ?? answer.error?.code ?? Object.keys(answer)[0] ?? "");
        await db.delete(s.readinessReports).where(inFirm(s.readinessReports));
      }
      expect(said).toEqual(expected);
    },
  );

  it("wait for the junior or 7 days, and then say that there was no comment", async () => {
    const id = await reportIn("shared");
    await sharedAgo(id, "6 days 23 hours 59 minutes");
    await refused(await finalize(id), 409, "waiting_for_junior");
    await sharedAgo(id, "7 days");
    // Still open for the junior until somebody makes it final.
    expect((await read(id, "junior")).notes).toContain("junior_has_not_commented");
    await json(await finalize(id));
    const report = await read(id);
    expect(report).toMatchObject({ state: "final", comments: [] });
    expect(report.notes).toContain("junior_has_not_commented");
    await refused(await comment(id), 409, "report_final");
  });

  it("go back to 'shared' when the junior takes every comment back", async () => {
    const id = await reportIn("commented");
    expect(await json(await comment(id, []))).toEqual({ state: "shared" });
    await refused(await finalize(id), 409, "waiting_for_junior");
    expect((await read(id)).notes).toContain("junior_has_not_commented");
  });

  it("don't take a comment for the end: 7 days, or the junior says that they are done", async () => {
    const id = await reportIn("commented");
    await refused(await finalize(id), 409, "waiting_for_junior");
    await sharedAgo(id, "6 days 23 hours 59 minutes");
    await refused(await finalize(id), 409, "waiting_for_junior");
    await sharedAgo(id, "7 days");
    await json(await finalize(id));
    expect(await read(id)).toMatchObject({ comments: COMMENTS, doneAt: null });
  });

  it("let the junior be done without a comment, which the report still says", async () => {
    const id = await reportIn("shared");
    await json(await done(id));
    await json(await finalize(id));
    expect((await read(id, "junior")).notes).toContain("junior_has_not_commented");
  });

  it("let the junior take it back until it is final", async () => {
    const id = await reportIn("commented");
    await json(await done(id));
    const { doneAt } = await read(id);
    // Both see it. Saying it again, or another comment, changes nothing.
    expect(doneAt).not.toBeNull();
    expect((await read(id, "junior")).doneAt).toBe(doneAt);
    await json(await done(id));
    await json(await comment(id));
    expect((await read(id)).doneAt).toBe(doneAt);
    expect(await json(await done(id, false))).toEqual({ done: false });
    expect((await read(id)).doneAt).toBeNull();
    await refused(await finalize(id), 409, "waiting_for_junior");
    await json(await done(id));
    await json(await finalize(id));
    await refused(await done(id, false), 409, "report_final");
  });

  it.each(["taking it back first", "the report first"])(
    "are safe when the junior takes it back at the same moment: %s",
    async (order) => {
      const id = await reportIn("commented");
      await json(await done(id));
      const steps = [
        (on: Database) => setDone(on, personOf("junior"), id, { done: false }),
        (on: Database) => finalizeReport(on, personOf("manager"), id),
      ];
      const isBackFirst = order === "taking it back first";
      const [first, second] = isBackFirst ? steps : steps.reverse();
      expect(await atOnce(first, second)).toBe(isBackFirst ? "waiting_for_junior" : "report_final");
      expect((await read(id)).state).toBe(isBackFirst ? "commented" : "final");
    },
  );

  it.each([
    ["no text", [{ section: "skills", text: "  " }]],
    ["too much text", [{ section: "skills", text: "x".repeat(2_001) }]],
    ["another section", [{ section: "score", text: "x" }]],
    ["one section twice", [COMMENTS[0], COMMENTS[0]]],
    ["a character the database can't store", [{ section: "skills", text: "a\u0000b" }]],
  ] as [string, object[]][])("refuse a comment with %s", async (_name, comments) => {
    const res = await comment(await reportIn("shared"), comments);
    expect(await json(res, 422)).toMatchObject({ error: { code: "invalid_input" } });
  });

  it("happen once when pressed several times at once", async () => {
    const statuses = async (step: (id: string) => Promise<Response>, id: string) =>
      (await Promise.all([step(id), step(id), step(id)])).map((res) => res.status).sort();
    const id = await draft();
    expect(await statuses(share, id)).toEqual([200, 409, 409]);
    await json(await comment(id));
    await json(await done(id));
    expect(await statuses(finalize, id)).toEqual([200, 409, 409]);
  });
});

// --- Deleting a draft (D-030) ---------------------------------------------------------------

/** What this person reads of deleted drafts. */
const traces = async (who: Who, query = "") =>
  (await json<z.infer<typeof List>>(await firm.call(who, "GET", `/reports${query}`))).deletedDrafts;

describe("deleting a draft", () => {
  it("leaves one line that both can read, without a number or a word of it", async () => {
    const id = await draft({ from: FROM, to: addMonths(TO, -1) });
    await read(id);
    expect(await json(await remove(id))).toEqual({ deleted: true });
    await refused(await open(id), 404, "report_not_found");
    await refused(await remove(id), 404, "report_not_found");
    const list = await json(await firm.call("junior", "GET", "/reports"));
    expect(List.safeParse(list).error?.issues ?? []).toEqual([]);
    expect(list).toMatchObject({
      reports: [],
      deletedDrafts: [{ junior: { name: "junior" }, from: FROM, to: addMonths(TO, -1) }],
    });
    expect(await traces("manager")).toEqual(await traces("junior"));
    const about = (junior: string) => traces("manager", `?junior=${junior}`);
    expect(await about(firm.ids.junior)).toHaveLength(1);
    expect(await about(firm.ids.otherJunior)).toEqual([]);
    for (const who of ["otherManager", "otherJunior"] as const)
      expect(await traces(who)).toEqual([]);
  });

  it("leaves a line each time, so trying several periods can be seen", async () => {
    for (const from of [FROM, TO, FROM]) await json(await remove(await draft({ from, to: TO })));
    expect((await traces("junior")).map((one) => one.from)).toEqual([FROM, TO, FROM]);
  });

  it("is for the manager who wrote it", async () => {
    const id = await draft();
    for (const who of ["junior", "admin"] as const)
      await refused(await remove(id, who), 403, "forbidden");
    await refused(await remove(id, "otherManager"), 404, "report_not_found");
    const both = { managerId: firm.ids.otherManager, juniorId: firm.ids.junior };
    await firm.call("admin", "POST", "/admin/assignments", both);
    try {
      await refused(await remove(id, "otherManager"), 403, "not_your_draft");
    } finally {
      const path = `/admin/assignments/${both.managerId}/${both.juniorId}`;
      await firm.call("admin", "DELETE", path);
    }
    for (const missing of [NOBODY, "nope"]) {
      await refused(await remove(missing), 404, "report_not_found");
    }
    expect((await read(id)).state).toBe("draft");
    expect(await traces("junior")).toEqual([]);
  });

  it.each(["sharing first", "deleting first"])("at the same moment as %s", async (order) => {
    const id = await draft();
    const steps = [
      (on: Database) => shareReport(on, personOf("manager"), id),
      (on: Database) => deleteDraft(on, personOf("manager"), id),
    ];
    const isSharedFirst = order === "sharing first";
    const [first, second] = isSharedFirst ? steps : steps.reverse();
    // Sharing finds the draft before it waits, so it hears that it isn't a draft any more.
    expect(await atOnce(first, second)).toBe("report_not_a_draft");
    expect(await traces("junior")).toHaveLength(isSharedFirst ? 0 : 1);
    expect((await open(id, "junior")).status).toBe(isSharedFirst ? 200 : 404);
  });

  it("at the same moment as making it again never answers with the deleted one", async () => {
    const id = await draft();
    const again = await atOnce(
      (on) => deleteDraft(on, personOf("manager"), id),
      (on) => createReport(on, personOf("manager"), firm.ids.junior, PERIOD),
    );
    expect(again).not.toMatchObject({ id });
    expect((await read((again as { id: string }).id)).state).toBe("draft");
  });
});

// --- Who reads it ---------------------------------------------------------------------------

describe("reading", () => {
  const listed = async (who: Who, junior?: string) => {
    const path = junior === undefined ? "/reports" : `/reports?junior=${junior}`;
    return (await json<z.infer<typeof List>>(await firm.call(who, "GET", path))).reports;
  };

  it.each(["shared", "commented", "final"] as const)(
    "gives both the same text, byte by byte, as %s",
    async (state) => {
      const id = await reportIn(state);
      const [manager, junior] = [await open(id), await open(id, "junior")];
      expect([manager.status, junior.status]).toEqual([200, 200]);
      expect(await junior.text()).toBe(await manager.text());
      expect(await listed("junior")).toEqual(await listed("manager"));
    },
  );

  it("a draft is for managers: for the junior it doesn't exist", async () => {
    const id = await reportIn("draft");
    await refused(await open(id, "junior"), 404, "report_not_found");
    await refused(await comment(id), 404, "report_not_found");
    await refused(await done(id), 404, "report_not_found");
    expect(await listed("junior")).toEqual([]);
    expect(await listed("manager", firm.ids.junior)).toHaveLength(1);
    for (const other of [firm.ids.otherJunior, NOBODY, "nope"]) {
      expect(await listed("manager", other)).toEqual([]);
    }
  });

  it("answers everyone else as if it didn't exist", async () => {
    const id = await reportIn("shared");
    for (const who of ["otherManager", "otherJunior"] as const) {
      await refused(await open(id, who), 404, "report_not_found");
      expect(await listed(who)).toEqual([]);
    }
    for (const missing of [NOBODY, "nope"]) {
      await refused(await done(missing), 404, "report_not_found");
      await refused(await open(missing), 404, "report_not_found");
      await refused(await share(missing), 404, "report_not_found");
      await refused(await finalize(missing), 404, "report_not_found");
      await refused(await comment(missing), 404, "report_not_found");
    }
    await refused(await share(id, "otherManager"), 404, "report_not_found");
    await refused(await finalize(id, "otherManager"), 404, "report_not_found");
    await refused(await comment(id, COMMENTS, "otherJunior"), 404, "report_not_found");
    for (const who of ["admin", "outsider"] as const) {
      await refused(await open(id, who), 403, "forbidden");
    }
    await refused(await share(id, "junior"), 403, "forbidden");
    await refused(await finalize(id, "junior"), 403, "forbidden");
    await refused(await comment(id, COMMENTS, "manager"), 403, "forbidden");
    // Nobody but the junior says that the junior is done.
    await refused(await done(id, true, "manager"), 403, "forbidden");
    await refused(await done(id, true, "otherJunior"), 404, "report_not_found");
  });

  it("goes with the assignment: a new manager carries on, the old one is out at once", async () => {
    const id = await reportIn("commented");
    const both = (who: Who) => ({ managerId: firm.ids[who], juniorId: firm.ids.junior });
    await firm.call("admin", "POST", "/admin/assignments", both("otherManager"));
    try {
      // Two managers: the same report.
      expect(await (await open(id, "otherManager")).text()).toBe(await (await open(id)).text());
      const { managerId, juniorId } = both("manager");
      await firm.call("admin", "DELETE", `/admin/assignments/${managerId}/${juniorId}`);
      await refused(await open(id), 404, "report_not_found");
      await refused(await finalize(id), 404, "report_not_found");
      await json(await comment(id));
      await json(await done(id));
      await json(await finalize(id, "otherManager"));
      // It still says who made it.
      expect((await read(id, "junior")).manager).toMatchObject({ name: "manager" });
    } finally {
      await firm.call("admin", "POST", "/admin/assignments", both("manager"));
      const { managerId, juniorId } = both("otherManager");
      await firm.call("admin", "DELETE", `/admin/assignments/${managerId}/${juniorId}`);
    }
  });
});

// --- The database by itself -----------------------------------------------------------------

describe("asking the database directly", () => {
  type Change = Partial<typeof s.readinessReports.$inferInsert> | Record<string, unknown>;
  /** What an update does: "changed", "nothing" when no row can be reached, or "refused". */
  const change = async (who: Who, id: string, set: Change) => {
    try {
      const rows = await asPerson(firm.main.db, personOf(who), (tx) =>
        tx.update(s.readinessReports).set(set).where(eq(s.readinessReports.id, id)).returning(),
      );
      return rows.length === 1 ? "changed" : "nothing";
    } catch (error) {
      const { code } = (error as { cause: { code: string } }).cause;
      // raise exception, or row-level security.
      expect(["P0001", "42501"]).toContain(code);
      return "refused";
    }
  };
  const content = { skills: [], strengths: [], needsSupport: [] };
  const NOW = sql`now()`;

  it.each(STATES)("a manager can only take the next step from %s", async (state) => {
    const id = await reportIn(state);
    const before = await stored(id);
    const wrong: Change[] = [
      ...[{ comments: [] }, { comments: COMMENTS.concat(COMMENTS) }, { juniorComment: "x" }],
      ...[{ content }, { sharedAt: new Date(0) }, { finalizedAt: new Date(0) }],
      ...[{ periodStart: "2020-01-01" }, { managerId: null }, { createdAt: new Date(0) }],
      ...[{ juniorId: firm.ids.otherJunior }, { state: "draft" }, { state: "commented" }],
      // Without numbers, or with more than the step.
      ...[{ state: "final" }, { state: "final", content, comments: [] }],
      { state: "shared", sharedAt: new Date(0), content },
      // Not without the junior or 7 days, commented or not, and not in their place (D-030).
      ...[{ state: "final", content }, { doneAt: NOW }, { state: "final", content, doneAt: NOW }],
      { state: "shared", doneAt: NOW },
    ];
    if (state !== "draft") wrong.push({ state: "shared" });
    for (const set of wrong) {
      expect(await change("manager", id, set), JSON.stringify(set)).not.toBe("changed");
    }
    expect(await stored(id)).toEqual(before);
    if (state !== "shared" && state !== "commented") return;
    // And once the junior is done, or the 7 days are over.
    await json(await done(id));
    expect(await change("manager", id, { doneAt: null })).toBe("refused");
    expect(await change("manager", id, { state: "final", content })).toBe("changed");
    const other = await reportIn(state);
    await sharedAgo(other, "7 days");
    expect(await change("manager", other, { state: "final", content })).toBe("changed");
  });

  it("sets the moments itself, whatever is sent", async () => {
    const id = await reportIn("draft");
    const old = new Date(0);
    expect(await change("manager", id, { state: "shared", sharedAt: old })).toBe("changed");
    expect(Date.now() - ((await stored(id))?.sharedAt?.getTime() ?? 0)).toBeLessThan(60_000);
    // Backdated or put off, "I'm done" would decide which questions count.
    expect(await change("junior", id, { doneAt: old })).toBe("changed");
    const first = (await stored(id))?.doneAt;
    expect(Date.now() - (first?.getTime() ?? 0)).toBeLessThan(60_000);
    expect(await change("junior", id, { doneAt: new Date("2099-01-01") })).toBe("changed");
    expect((await stored(id))?.doneAt).toEqual(first);
  });

  it.each(STATES)("a junior can only comment, and not on %s unless it is open", async (state) => {
    const id = await reportIn(state);
    const before = await stored(id);
    const wrong: Change[] = [
      ...[{ content }, { state: "final", content }, { state: "draft" }, { state: "final" }],
      ...[{ sharedAt: new Date(0) }, { managerId: null }, { juniorComment: "x" }],
      ...[
        { comments: [], state: "commented" },
        { comments: COMMENTS, state: "shared" },
      ],
      { comments: {}, state: "commented" },
    ];
    for (const set of wrong) {
      expect(await change("junior", id, set), JSON.stringify(set)).not.toBe("changed");
    }
    expect(await stored(id)).toEqual(before);
    const isOpen = state === "shared" || state === "commented";
    const said = await change("junior", id, { comments: COMMENTS, state: "commented" });
    expect(said).toBe(isOpen ? "changed" : "nothing");
    expect(await change("junior", id, { doneAt: NOW })).toBe(isOpen ? "changed" : "nothing");
    expect(await change("junior", id, { doneAt: null })).toBe(isOpen ? "changed" : "nothing");
  });

  it.each(["shared", "commented", "final"] as const)(
    "nobody else changes it, and nobody at all deletes it as %s",
    async (state) => {
      const id = await reportIn(state);
      for (const who of ["otherManager", "otherJunior", "admin", "outsider"] as const) {
        expect(await change(who, id, { state: "commented", comments: COMMENTS }), who).toBe(
          "nothing",
        );
      }
      for (const who of ["manager", "junior", "otherManager", "admin"] as const) {
        const gone = await asPerson(firm.main.db, personOf(who), (tx) =>
          tx.delete(s.readinessReports).returning(),
        );
        expect(gone, who).toEqual([]);
      }
    },
  );

  it("a draft is deleted by the manager who wrote it only, and always leaves its trace", async () => {
    const id = await reportIn("draft");
    const tryIt = (who: Who) =>
      asPerson(firm.main.db, personOf(who), (tx) => tx.delete(s.readinessReports).returning());
    for (const who of ["junior", "otherManager", "admin", "outsider"] as const) {
      expect(await tryIt(who), who).toEqual([]);
    }
    await db.update(s.readinessReports).set({ managerId: firm.ids.otherManager });
    expect(await tryIt("manager")).toEqual([]);
    await db.update(s.readinessReports).set({ managerId: firm.ids.manager });
    expect(await traces("junior")).toEqual([]);
    expect(await tryIt("manager")).toMatchObject([{ id }]);
    expect(await traces("junior")).toMatchObject([PERIOD]);
    // Nobody makes one up, changes one or takes one away.
    const made = {
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, deletedAt: NOW },
      ...{ periodStart: `${FROM}-01`, periodEnd: `${FROM}-01` },
    };
    for (const who of ["manager", "junior", "admin"] as const) {
      for (const step of [
        (tx: Transaction) => tx.insert(s.deletedDrafts).values(made),
        (tx: Transaction) => tx.update(s.deletedDrafts).set({ deletedAt: NOW }),
        (tx: Transaction) => tx.delete(s.deletedDrafts),
        (tx: Transaction) => tx.execute(sql`truncate deleted_drafts`),
      ]) {
        await expect(asPerson(firm.main.db, personOf(who), step)).rejects.toMatchObject({
          cause: { message: expect.stringContaining("permission denied") },
        });
      }
    }
    expect(await traces("manager")).toHaveLength(1);
  });

  it("nobody adds one that didn't start as their own empty draft", async () => {
    const good = {
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, content: {} },
      ...{ managerId: firm.ids.manager, periodStart: `${FROM}-01`, periodEnd: wholeMonths(TO).to },
    };
    const add = (who: Who, over: Change = {}) =>
      asPerson(firm.main.db, personOf(who), (tx) =>
        tx.insert(s.readinessReports).values({ ...good, ...over }),
      );
    const wrong: [Who, Change][] = [
      ["manager", { state: "final" }],
      ["manager", { state: "shared" }],
      ["manager", { content }],
      ["manager", { comments: COMMENTS }],
      ["manager", { juniorComment: "x" }],
      ["manager", { sharedAt: new Date(0) }],
      ["manager", { doneAt: new Date(0) }],
      ["manager", { managerId: firm.ids.otherManager }],
      ["manager", { juniorId: firm.ids.otherJunior }],
      ["otherManager", { managerId: firm.ids.otherManager }],
      ["junior", { managerId: firm.ids.junior }],
      ["admin", { managerId: firm.ids.admin }],
    ];
    for (const [who, over] of wrong) {
      await expect(add(who, over), JSON.stringify([who, over])).rejects.toMatchObject({
        cause: { message: expect.stringContaining("row-level security") },
      });
    }
    await add("manager");
  });

  it("not even the owner of the tables changes a final one", async () => {
    const id = await reportIn("final");
    for (const set of [{ state: "commented" }, { content: {} }, { comments: [] }] as Change[]) {
      const changed = db.update(s.readinessReports).set(set).where(eq(s.readinessReports.id, id));
      await expect(changed).rejects.toMatchObject({
        cause: { message: expect.stringContaining("final report") },
      });
    }
  });

  it("a job reads final ones only, and changes none", async () => {
    const seen = (organizationId: string) =>
      asSystem(firm.main.db, organizationId, async (tx) => {
        await tx.delete(s.readinessReports);
        await tx.update(s.readinessReports).set({ comments: [] });
        return (await tx.select().from(s.readinessReports)).map((one) => one.state);
      });
    await reportIn("commented");
    expect(await seen(firm.organizationId)).toEqual([]);
    await reportIn("final");
    expect(await seen(firm.organizationId)).toEqual(["final"]);
    expect(await seen(NOBODY)).toEqual([]);
  });

  it("the lock is for the junior's managers only", async () => {
    const lock = (who: Who, junior: string) =>
      asPerson(firm.main.db, personOf(who), async (tx) => {
        const [row] = await tx.execute<{ yes: boolean }>(
          sql`select app_lock_junior(${junior}::uuid) as yes`,
        );
        return row?.yes;
      });
    expect(await lock("manager", firm.ids.junior)).toBe(true);
    expect(await lock("manager", firm.ids.otherJunior)).toBe(false);
    for (const who of ["otherManager", "junior", "admin", "outsider"] as const) {
      expect(await lock(who, firm.ids.junior), who).toBe(false);
    }
  });
});

// --- An upheld dispute ----------------------------------------------------------------------

describe("a month that is corrected after an upheld dispute", () => {
  /** In place of one problem in the last month's tone: 5 checks, 5 problems, one of them wrong. */
  let correct: (on: CanTransact) => Promise<void>;
  let versions: string[] = [];
  beforeEach(async () => {
    const { organizationId } = firm;
    const skillId = skill["comm.tone"] ?? "";
    const juniorId = firm.ids.junior;
    const [rule] = await db
      .insert(s.rules)
      .values({ organizationId, key: `RULE-${versions.length}` })
      .returning();
    const [version] = await db
      .insert(s.ruleVersions)
      .values({ organizationId, ruleId: rule?.id ?? "", skillId, version: 1, content: {} as never })
      .returning();
    versions = [...versions, version?.id ?? ""];
    const occurredAt = new Date(`${TO}-15T09:00:00Z`);
    const event = {
      ...{ organizationId, juniorId, skillId, ruleId: rule?.id ?? "", occurredAt },
      ...{ ruleVersionId: version?.id ?? "", kind: "first_draft" as const },
    };
    const events = await db
      .insert(s.evidenceEvents)
      .values(Array.from({ length: 5 }, () => ({ ...event, result: "error" as const })))
      .returning();
    await db
      .update(s.skillSnapshots)
      .set({ opportunities: 5, problems: 5 })
      .where(and(eq(s.skillSnapshots.month, `${TO}-01`), eq(s.skillSnapshots.skillId, skillId)));
    correct = (on) =>
      asSystem(on, organizationId, async (tx) => {
        await tx
          .update(s.evidenceEvents)
          .set({ result: "correct", status: "corrected" })
          .where(eq(s.evidenceEvents.id, events[0]?.id ?? ""));
        await recalculateSnapshots(tx, { juniorId, skillId, occurredAt });
      });
  });
  const lastMonth = async (id: string) => {
    const tone = (await read(id)).skills.find((one) => one.skill.id === "comm.tone");
    return [tone?.problems, tone?.months.at(-1)?.problems];
  };
  const snapshot = async () => {
    const [row] = await db
      .select()
      .from(s.skillSnapshots)
      .where(
        and(
          eq(s.skillSnapshots.month, `${TO}-01`),
          eq(s.skillSnapshots.skillId, skill["comm.tone"] ?? ""),
        ),
      );
    return row?.problems;
  };

  it.each(["draft", "shared", "commented"] as const)(
    "is corrected in a report that is %s, for both at once",
    async (state) => {
      const id = await reportIn(state);
      expect(await lastMonth(id)).toEqual([53, 5]);
      await correct(firm.main.db);
      expect(await lastMonth(id)).toEqual([52, 4]);
      expect((await read(id)).state).toBe(state);
    },
  );

  it("stays as it was in a final report, and so does the month", async () => {
    const id = await reportIn("final");
    const before = await (await open(id)).text();
    await correct(firm.main.db);
    expect(await (await open(id)).text()).toBe(before);
    expect(await snapshot()).toBe(5);
    // Not even when the month is changed by hand: a final report has its own numbers.
    await db.update(s.skillSnapshots).set({ problems: 0 }).where(inFirm(s.skillSnapshots));
    expect(await (await open(id)).text()).toBe(before);
  });

  it.each([
    ["the report first", 5],
    ["the dispute first", 4],
  ])(
    "at the same moment as finalizing, %s: both end with the same number",
    async (_name, expected) => {
      const id = await reportIn("commented");
      await json(await done(id));
      const steps = [
        (on: CanTransact) => finalizeReport(on as Database, personOf("manager"), id),
        (on: CanTransact) => correct(on),
      ];
      const [first, second] = expected === 5 ? steps : steps.reverse();
      let other: Promise<unknown> | undefined;
      await firm.main.db.transaction(async (tx: Transaction) => {
        await first?.(tx);
        // Starts while the first is done but not stored, and has time to go wrong.
        other = second?.(firm.main.db);
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      await other;
      expect(await snapshot()).toBe(expected);
      expect(await lastMonth(id)).toEqual([48 + expected, expected]);
      expect((await read(id)).state).toBe("final");
    },
  );
});

// --- A rule that most juniors find hard (D-029) ---------------------------------------------

describe("a skill in which most juniors find a rule hard", () => {
  const HARD = "HARD-RULE-01";
  const others: string[] = [];
  let version: { ruleId: string; ruleVersionId: string; skillId: string };

  beforeAll(async () => {
    const { organizationId } = firm;
    for (let i = 0; i < 5; i++) {
      const user = { name: `Colleague ${i}`, email: `colleague${i}@readiness-reports.test` };
      const [added] = await db.insert(s.users).values(user).returning();
      others.push(added?.id ?? "");
      const member = { organizationId, userId: added?.id ?? "", role: "junior" as const };
      await db.insert(s.members).values(member);
    }
    const skillId = skill["comm.tone"] ?? "";
    const [rule] = await db.insert(s.rules).values({ organizationId, key: HARD }).returning();
    const ruleId = rule?.id ?? "";
    // The part of a rule that is read here.
    const content = { title: "Hard", skill: "comm.tone" } as never;
    const [added] = await db
      .insert(s.ruleVersions)
      .values({ organizationId, ruleId, skillId, version: 1, content })
      .returning();
    version = { ruleId, skillId, ruleVersionId: added?.id ?? "" };
  });
  afterAll(() => db.delete(s.users).where(inArray(s.users.id, others)));

  /** First drafts of one junior on the 15th of a month: this many checks and problems. */
  const drafts = (juniorId: string, checks: number, problems: number, month = TO) =>
    db.insert(s.evidenceEvents).values(
      Array.from({ length: checks }, (_, i) => ({
        ...{ organizationId: firm.organizationId, juniorId, ...version },
        ...{ kind: "first_draft" as const, occurredAt: new Date(`${month}-15T09:00:00Z`) },
        result: i < problems ? ("error" as const) : ("correct" as const),
      })),
    );
  /** The report's junior is the last of so many who all break the rule every time. */
  const hardFor = async (juniors: number, month = TO) => {
    for (const id of [firm.ids.junior, ...others].slice(0, juniors)) await drafts(id, 3, 3, month);
  };
  /** The skills with the note, in each part of the report. */
  const noted = ({ skills, strengths, needsSupport }: Report) =>
    [skills, strengths, needsSupport].map((part) =>
      part.filter((one) => one.hardForMany).map((one) => one.skill.id),
    );
  const NOWHERE = [[], [], []];
  const withoutNote = ({ skills, strengths, needsSupport }: Report) =>
    [skills, strengths, needsSupport].map((part) =>
      part.map(({ hardForMany: _, ...rest }) => rest),
    );

  it("says so from 5 juniors on, not with 4", async () => {
    const id = await draft();
    await hardFor(4);
    expect(noted(await read(id))).toEqual(NOWHERE);
    await drafts(others[3] ?? "", 3, 3);
    expect(noted(await read(id))).toEqual([["comm.tone"], [], ["comm.tone"]]);
  });

  it("says it wherever the skill is, and never moves a skill", async () => {
    const id = await draft();
    const lists: [string, [number, number], string[][]][] = [
      ["a strength", [0, 20], [["comm.tone"], ["comm.tone"], []]],
      ["in no list", [4, 20], [["comm.tone"], [], []]],
      ["too little evidence", [0, 0], [["comm.tone"], [], []]],
    ];
    for (const [name, [problems, opportunities], expected] of lists) {
      await db.delete(s.evidenceEvents).where(inFirm(s.evidenceEvents));
      await db
        .update(s.skillSnapshots)
        .set({ problems, opportunities })
        .where(eq(s.skillSnapshots.skillId, version.skillId));
      const before = await read(id);
      expect(noted(before), name).toEqual(NOWHERE);
      await hardFor(5);
      const after = await read(id);
      expect(noted(after), name).toEqual(expected);
      expect(withoutNote(after), name).toEqual(withoutNote(before));
    }
  });

  it("is about the 90 days up to the end of the period's last month", async () => {
    await hardFor(5);
    const earlier = await draft({ from: FROM, to: addMonths(TO, -1) });
    expect(noted(await read(earlier))).toEqual(NOWHERE);
    await db.delete(s.evidenceEvents).where(inFirm(s.evidenceEvents));
    await hardFor(5, addMonths(TO, -4));
    expect(noted(await read(await draft()))).toEqual(NOWHERE);
    expect(noted(await read(await draft({ from: FROM, to: FROM })))[0]).toEqual(["comm.tone"]);
  });

  it.each(["shared", "commented", "final"] as const)(
    "is the same for the junior and the manager, byte by byte, as %s",
    async (state) => {
      await hardFor(5);
      const id = await reportIn(state);
      const text = await (await open(id)).text();
      expect(noted(JSON.parse(text))[0]).toEqual(["comm.tone"]);
      expect(await (await open(id, "junior")).text()).toBe(text);
    },
  );

  it("is live until the report is final, and then stays", async () => {
    await hardFor(5);
    const id = await reportIn("commented");
    const colleague = eq(s.evidenceEvents.juniorId, others[3] ?? "");
    await db.delete(s.evidenceEvents).where(colleague);
    expect(noted(await read(id))).toEqual(NOWHERE);
    await drafts(others[3] ?? "", 3, 3);
    await json(await done(id));
    await json(await finalize(id));
    const text = await (await open(id)).text();
    expect(noted(JSON.parse(text))[0]).toEqual(["comm.tone"]);
    await db.delete(s.evidenceEvents).where(inFirm(s.evidenceEvents));
    expect(await (await open(id)).text()).toBe(text);

    // One made final without it doesn't get it later.
    await db.delete(s.readinessReports).where(inFirm(s.readinessReports));
    const without = await reportIn("final");
    await hardFor(5);
    expect(noted(await read(without))).toEqual(NOWHERE);
  });

  it("isn't claimed by a final report from before there was such a note", async () => {
    await hardFor(5);
    const id = await reportIn("final");
    const { id: _id, ...row } = (await stored(id)) as typeof s.readinessReports.$inferSelect;
    const content = JSON.parse(JSON.stringify(row.content), (key, value) =>
      key === "hardForMany" ? undefined : value,
    );
    expect(JSON.stringify(content)).not.toContain("hardForMany");
    const [old] = await db
      .insert(s.readinessReports)
      .values({ ...row, content })
      .returning();
    for (const who of ["manager", "junior"] as const) {
      const report = await read(old?.id ?? "", who);
      expect(Report.safeParse(report).error?.issues ?? []).toEqual([]);
      expect(noted(report)).toEqual(NOWHERE);
      expect(withoutNote(report)).toEqual(withoutNote(await read(id, who)));
    }
  });

  it("tells nothing about the other juniors, or which rule it is", async () => {
    await hardFor(5);
    const id = await reportIn("shared");
    const text = await (await open(id, "junior")).text();
    for (const hidden of [HARD, version.ruleId, "Colleague", ...others]) {
      expect(text).not.toContain(hidden);
    }
    // One more junior, one who does well, or one with fewer problems: not a letter changes.
    await drafts(others[4] ?? "", 9, 0);
    expect(await (await open(id, "junior")).text()).toBe(text);
    await drafts(others[0] ?? "", 9, 0);
    expect(await (await open(id, "junior")).text()).toBe(text);
  });
});

// --- Deleted accounts -----------------------------------------------------------------------

describe("a deleted account", () => {
  const added: string[] = [];
  const person = async (name: string, role: s.Role) => {
    const user = { name, email: `${name}@readiness-reports.test` };
    const [row] = await db.insert(s.users).values(user).returning();
    const userId = row?.id ?? "";
    await db.insert(s.members).values({ organizationId: firm.organizationId, userId, role });
    added.push(userId);
    return userId;
  };
  afterAll(() => db.delete(s.users).where(inArray(s.users.id, added)));

  it("of a manager leaves the report, also a final one, without their name", async () => {
    const id = await reportIn("final");
    const managerId = await person("leaver", "manager");
    // Made final by somebody who then leaves.
    const { id: _id, ...row } = (await stored(id)) as typeof s.readinessReports.$inferSelect;
    const [theirs] = await db
      .insert(s.readinessReports)
      .values({ ...row, managerId })
      .returning();
    await json(await firm.call("admin", "DELETE", `/admin/users/${managerId}`));
    const report = await read(theirs?.id ?? "", "junior");
    expect(report).toEqual({ ...(await read(id, "junior")), id: theirs?.id, manager: null });
  });

  it("of the junior takes their reports with it, also final ones", async () => {
    const juniorId = await person("goner", "junior");
    const managerId = firm.ids.manager;
    await firm.call("admin", "POST", "/admin/assignments", { managerId, juniorId });
    await freeze(juniorId, "comm.tone", five([1, 20]));
    await json(await remove(await draft(PERIOD, juniorId)));
    // One that is still a draft goes without a trace of its own.
    await draft({ from: TO, to: TO }, juniorId);
    const id = await draft(PERIOD, juniorId);
    await json(await share(id));
    await sharedAgo(id, "8 days");
    await json(await finalize(id));
    await json(await firm.call("admin", "DELETE", `/admin/users/${juniorId}`));
    expect(await stored(id)).toBeUndefined();
    expect(await db.select().from(s.deletedDrafts)).toEqual([]);
    await refused(await open(id), 404, "report_not_found");
  });
});
