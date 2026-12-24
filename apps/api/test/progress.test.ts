/**
 * From evidence events to a junior's numbers (M6.2). The arithmetic is tested in
 * packages/core; this is about which events are read, and who gets the answer.
 */
import { lastDays, wholeMonths } from "@groundwork/core";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Person } from "../src/auth/auth.js";
import { asPerson, asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { estimateSkills, myProgress, rulesHardForEveryone } from "../src/evidence/progress.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("progress-test");
const { db } = firm.owner;
const NOW = new Date("2026-12-08T10:00:00Z");
const DISCLAIMERS = { id: "comm.disclaimers", area: "Communication", name: "Disclaimers" };
const TONE = { id: "comm.tone", area: "Communication", name: "Tone" };

type Ids = { skillId: string; ruleId: string; ruleVersionId: string };
/** By rule: two for the first skill, one for the second. */
const rules = {} as Record<"DIS-01" | "DIS-02" | "TONE-01", Ids>;
let otherOrganizationId = "";

async function addSkill({ id: key, ...skill }: typeof TONE, keys: (keyof typeof rules)[]) {
  const { organizationId } = firm;
  const first = <T>(rows: T[]) => rows[0] as T;
  const description = "";
  const { id: skillId } = first(
    await db
      .insert(s.skills)
      .values({ organizationId, key, description, ...skill })
      .returning(),
  );
  for (const rule of keys) {
    const { id: ruleId } = first(
      await db.insert(s.rules).values({ organizationId, key: rule }).returning(),
    );
    const version = { organizationId, ruleId, skillId, version: 1, content: {} as never };
    const { id: ruleVersionId } = first(
      await db.insert(s.ruleVersions).values(version).returning(),
    );
    rules[rule] = { skillId, ruleId, ruleVersionId };
  }
}

beforeAll(async () => {
  await firm.setUp();
  await addSkill(TONE, ["TONE-01"]);
  await addSkill(DISCLAIMERS, ["DIS-01", "DIS-02"]);
  const [other] = await db
    .select()
    .from(s.organizations)
    .where(eq(s.organizations.slug, "progress-test-other"));
  otherOrganizationId = other?.id ?? "";
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  await db
    .delete(s.evidenceEvents)
    .where(inArray(s.evidenceEvents.organizationId, [firm.organizationId, otherOrganizationId]));
});

type Event = typeof s.evidenceEvents.$inferInsert;
type Over = Partial<Event> & { rule?: keyof typeof rules };
/** This many equal events. By default first drafts without a problem, for the junior. */
async function add(count: number, at: string, { rule = "DIS-01", ...over }: Over = {}) {
  const event: Event = {
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, ...rules[rule] },
    ...{ kind: "first_draft", result: "correct", occurredAt: new Date(at) },
    ...over,
  };
  await db.insert(s.evidenceEvents).values(Array<Event>(count).fill(event));
}
const error = { result: "error" } as const;
const coached = (outcome: NonNullable<Event["outcome"]>, over: Over = {}) =>
  ({ kind: "coaching", result: null, outcome, ...over }) as const;

const personOf = (who: Who, role: Person["role"]): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role,
});
const progress = (now = NOW) => myProgress(firm.main.db, personOf("junior", "junior"), now);
const first = async (now = NOW) => (await progress(now)).skills[0];

/** The worked example: October 10 of 20, November 3 of 20 from two rules. */
async function workedExample() {
  await add(10, "2026-10-15T09:00:00Z", error);
  await add(10, "2026-10-15T09:00:00Z");
  await add(2, "2026-11-10T09:00:00Z", error);
  await add(6, "2026-11-10T09:00:00Z");
  await add(1, "2026-11-20T09:00:00Z", { rule: "DIS-02", ...error });
  await add(11, "2026-11-20T09:00:00Z", { rule: "DIS-02" });
  for (const outcome of ["fixed_after_question", "fixed_after_pointer", "short_on_time"] as const) {
    await add(1, "2026-11-20T10:00:00Z", coached(outcome));
  }
}

describe("a junior's progress", () => {
  it("is the worked example's, and lists a skill without evidence too", async () => {
    await workedExample();
    const { window, skills, coaching } = await progress();
    expect(window).toEqual({ from: "2026-09-10", to: "2026-12-08" });
    expect(coaching).toEqual({ fixedYourself: 2, closed: 3 });
    expect(skills.map(({ skill }) => skill)).toEqual([DISCLAIMERS, TONE]);
    expect(skills[0]).toMatchObject({
      ...{ opportunities: 40, problems: 13, rate: 13 / 40 },
      trend: {
        label: "improving",
        now: { from: "2026-11", to: "2026-11", opportunities: 20, problems: 3, rate: 0.15 },
        before: { from: "2026-10", to: "2026-10", opportunities: 20, problems: 10, rate: 0.5 },
      },
    });
    expect(skills[0]?.months.map(({ month }) => month)).toEqual([
      ...["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    ]);
    expect(skills[1]).toMatchObject({
      ...{ opportunities: 0, problems: 0, rate: null, range: null, label: "not_enough_evidence" },
      trend: { label: "not_enough_evidence", now: null, before: null },
    });
  });

  it("is the same for a month, read by a job", async () => {
    await workedExample();
    const november = await asSystem(firm.main.db, firm.organizationId, (tx) =>
      estimateSkills(tx, firm.ids.junior, wholeMonths("2026-11"), "2026-11"),
    );
    const live = await first();
    expect(november[0]).toMatchObject({ opportunities: 20, problems: 3, label: "early_signal" });
    expect(november[0]?.trend).toEqual(live?.trend);
    expect(november[0]?.months).toEqual(live?.months);
  });

  it("counts the first and the last moment of the 90 days, in UTC", async () => {
    await add(1, "2026-09-09T23:59:59.999Z", error);
    await add(1, "2026-09-10T00:00:00.000Z");
    await add(1, "2026-12-08T23:59:59.999Z");
    await add(1, "2026-12-09T00:00:00.000Z", error);
    for (const at of ["2026-09-09T23:59:59.999Z", "2026-12-09T00:00:00Z"]) {
      await add(1, at, coached("revealed"));
    }
    for (const at of ["2026-09-10T00:00:00Z", "2026-12-08T23:59:59.999Z"]) {
      await add(1, at, coached("fixed_after_flag"));
    }
    const { skills, coaching } = await progress();
    expect(skills[0]).toMatchObject({ opportunities: 2, problems: 0 });
    expect(coaching).toEqual({ fixedYourself: 2, closed: 2 });
  });

  it("puts an event at the turn of the month in the right one", async () => {
    await add(1, "2026-10-31T23:59:59.999Z");
    await add(2, "2026-11-01T00:00:00.000Z");
    await add(4, "2026-11-30T23:59:59.999Z");
    await add(8, "2026-12-01T00:00:00.000Z");
    const months = (await first())?.months.map((m) => m.opportunities);
    expect(months).toEqual([0, 0, 0, 0, 1, 6]);
  });

  it("leaves this month out of the trend until it is over", async () => {
    await add(20, "2026-11-10T09:00:00Z");
    await add(20, "2026-12-01T09:00:00Z", error);
    const trendAt = async (now: string) => (await first(new Date(now)))?.trend;
    expect(await trendAt("2026-12-31T23:59:59.999Z")).toMatchObject({
      label: "not_enough_evidence",
      now: { from: "2026-11" },
    });
    expect(await trendAt("2027-01-01T00:00:00Z")).toMatchObject({
      label: "slipping",
      now: { from: "2026-12" },
    });
  });

  it("uses the junior's first evidence for any skill as the start of their history", async () => {
    await add(5, "2026-08-10T09:00:00Z", error);
    await add(5, "2026-11-10T09:00:00Z");
    // Neither unscored work nor practice is evidence for a rate.
    await add(1, "2026-06-10T09:00:00Z", { rule: "TONE-01", status: "not_scored" });
    await add(1, "2026-06-10T09:00:00Z", { rule: "TONE-01", kind: "practice" });
    expect((await first())?.trend).toMatchObject({ label: "not_enough_evidence" });
    await add(1, "2026-06-10T09:00:00Z", { rule: "TONE-01" });
    expect((await first())?.trend).toMatchObject({
      label: "improving",
      now: { from: "2026-09", to: "2026-11", opportunities: 5 },
      before: { from: "2026-06", to: "2026-08", opportunities: 5 },
    });
  });

  it("isn't changed by events that don't count, or that are someone else's", async () => {
    await workedExample();
    const before = await progress();
    for (const at of ["2026-05-10T09:00:00Z", "2026-10-15T09:00:00Z", "2026-11-10T09:00:00Z"]) {
      for (const over of [
        { status: "not_scored" },
        { juniorId: firm.ids.otherJunior },
        { organizationId: otherOrganizationId },
      ] as const) {
        await add(7, at, { ...error, ...over });
        await add(7, at, over);
        await add(7, at, coached("revealed", over));
      }
      await add(7, at, { ...error, kind: "practice" });
    }
    expect(await progress()).toEqual(before);
  });

  it("counts a corrected event, as correct", async () => {
    await add(1, "2026-11-10T09:00:00Z", error);
    await add(4, "2026-11-10T09:00:00Z");
    await add(1, "2026-11-10T09:00:00Z", { status: "corrected" });
    // The third worked example, after the dispute.
    expect(await first()).toMatchObject({
      ...{ opportunities: 6, problems: 1, rate: 1 / 6, label: "early_signal" },
    });
  });
});

describe("the other worked examples", () => {
  const at = "2026-12-03T09:00:00Z";
  const notScored = { rule: "DIS-02", status: "not_scored" } as const;

  it("2: a workpaper of 10 lines counts once", async () => {
    await add(1, at, { ...error, linesTotal: 10, linesFailed: 2 });
    await add(5, at, { linesTotal: 10, linesFailed: 0 });
    expect(await first()).toMatchObject({ opportunities: 6, problems: 1 });
  });

  it("5: an uncertain question is left out", async () => {
    await add(8, at, { rule: "DIS-02" });
    await add(1, at, { rule: "DIS-02", ...error });
    await add(1, at, { ...notScored, ...error });
    expect(await first()).toMatchObject({ opportunities: 9, problems: 1 });
  });

  it("5: with one rule not scored, the skill rests on the other", async () => {
    await add(8, at, notScored);
    await add(2, at, { ...notScored, ...error });
    await add(5, at, { rule: "DIS-01" });
    expect(await first()).toMatchObject({ opportunities: 5, problems: 0 });
  });
});

describe("GET /me/progress", () => {
  it("answers the junior with the last 90 days until today", async () => {
    const now = new Date();
    await add(4, now.toISOString());
    await add(1, now.toISOString(), error);
    const res = await firm.call("junior", "GET", "/me/progress");
    expect(res.status).toBe(200);
    const said = (await res.json()) as Awaited<ReturnType<typeof progress>>;
    expect(said).toEqual(await progress(now));
    expect(said.window).toEqual(lastDays(now, 90));
    expect(said.skills[0]).toMatchObject({ skill: DISCLAIMERS, opportunities: 5, rate: 0.2 });
  });

  it("answers another junior with their own numbers", async () => {
    await add(5, new Date().toISOString(), error);
    const res = await firm.call("otherJunior", "GET", "/me/progress");
    const said = (await res.json()) as Awaited<ReturnType<typeof progress>>;
    expect(said.skills.map((one) => one.opportunities)).toEqual([0, 0]);
  });

  it.each([
    ["manager", 403, "forbidden"],
    ["otherManager", 403, "forbidden"],
    ["admin", 403, "forbidden"],
    ["outsider", 403, "forbidden"],
  ] as const)("answers %s with nothing", async (who, status, code) => {
    const res = await firm.call(who, "GET", "/me/progress");
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: { code } });
  });

  it("needs a session", async () => {
    const res = await firm.app.request("/me/progress");
    expect(res.status).toBe(401);
  });

  it("would show a manager zeros, if the role check ever failed", async () => {
    await add(5, "2026-11-10T09:00:00Z", error);
    const skills = await asPerson(firm.main.db, personOf("manager", "manager"), (tx) =>
      estimateSkills(tx, firm.ids.junior, lastDays(NOW, 90), "2026-11"),
    );
    expect(skills.map((one) => one.opportunities)).toEqual([0, 0]);
  });
});

describe("rules that are hard for everyone", () => {
  const window = lastDays(NOW, 90);
  const hard = () =>
    asSystem(firm.main.db, firm.organizationId, (tx) => rulesHardForEveryone(tx, window));
  let third = "";

  beforeAll(async () => {
    const person = { name: "third", email: "third@progress-test.test" };
    const [user] = await db.insert(s.users).values(person).returning();
    third = user?.id ?? "";
    const { organizationId } = firm;
    await db.insert(s.members).values({ organizationId, userId: third, role: "junior" });
  });

  it("names the rule and how many juniors had enough checks, and nobody", async () => {
    const at = "2026-11-10T09:00:00Z";
    for (const juniorId of [firm.ids.junior, firm.ids.otherJunior]) {
      await add(2, at, { juniorId, ...error });
      await add(1, at, { juniorId });
    }
    // Only two juniors so far.
    expect(await hard()).toEqual([]);
    await add(3, at, { juniorId: third });
    // None of these count: unscored, before the window, another organization, practice.
    await add(5, at, { juniorId: third, rule: "TONE-01", status: "not_scored", ...error });
    for (const juniorId of [firm.ids.junior, firm.ids.otherJunior, third]) {
      const over = { juniorId, rule: "DIS-02", ...error } as const;
      await add(2, at, over);
      await add(1, "2026-09-09T23:59:59.999Z", over);
      await add(1, "2026-12-09T00:00:00.000Z", over);
      await add(3, at, { ...over, organizationId: otherOrganizationId });
      await add(3, at, { ...over, kind: "practice" });
      await add(3, at, { ...over, status: "not_scored" });
    }
    expect(await hard()).toEqual([{ id: "DIS-01", juniors: 3 }]);
  });

  it("isn't readable as a person, not even as the admin", async () => {
    const at = "2026-11-10T09:00:00Z";
    for (const juniorId of [firm.ids.junior, firm.ids.otherJunior, third]) {
      await add(3, at, { juniorId, ...error });
    }
    expect(await hard()).toEqual([{ id: "DIS-01", juniors: 3 }]);
    for (const who of ["junior", "manager", "admin"] as const) {
      const seen = await asPerson(firm.main.db, personOf(who, who), (tx) =>
        rulesHardForEveryone(tx, window),
      );
      expect(seen, who).toEqual([]);
    }
  });
});
