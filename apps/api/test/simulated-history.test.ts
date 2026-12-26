/**
 * The simulated history (M6.6) goes through the real services into the database. A short one:
 * two juniors, two months. That the whole one says the truth: simulation/estimates.test.ts.
 */
import { readFileSync } from "node:fs";
import { followUps, horizons, type RuleHistory, summarize } from "@groundwork/core";
import { and, eq, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHistory, emailOf, plannedCoaching, removeHistory } from "../simulation/history.js";
import { PROFILES, type Profile } from "../simulation/profiles.js";
import { asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { readHistories } from "../src/evidence/lasting.js";
import { myProgress } from "../src/evidence/progress.js";
import { parseRegister } from "../src/firm/register.js";
import { playbook } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";
import { createTestFirm } from "./firm.js";

/** Another firm, which must stay as it is. */
const firm = createTestFirm("history-test");
const { db } = firm.owner;
const NOW = new Date("2026-12-08T10:00:00Z");
const profiles = PROFILES.filter(({ key }) => key === "fast" || key === "hard-rule").map(
  (profile, i): Profile => ({ ...profile, months: 2 - i }),
);
const register = readFileSync(new URL("../../../data/firm/register.yaml", import.meta.url), "utf8");
const create = (juniors: Profile[]) =>
  createHistory({
    ...{ ownerUrl: testDatabaseOwnerUrl, appUrl: testDatabaseUrl, now: NOW },
    ...{ profiles: juniors, playbook },
    ...{ password: "simulated-history-test", standards: {}, register: parseRegister(register) },
  });
let history: Awaited<ReturnType<typeof create>>;

/** Everything about the first drafts, without ids. */
const firstDrafts = (organizationId: string) =>
  db
    .select({
      day: sql<string>`to_char(${s.evidenceEvents.occurredAt} at time zone 'UTC', 'YYYY-MM-DD HH24:MI')`,
      email: s.users.email,
      rule: s.rules.key,
      result: s.evidenceEvents.result,
      status: s.evidenceEvents.status,
    })
    .from(s.evidenceEvents)
    .innerJoin(s.rules, eq(s.rules.id, s.evidenceEvents.ruleId))
    .innerJoin(s.users, eq(s.users.id, s.evidenceEvents.juniorId))
    .where(
      and(
        eq(s.evidenceEvents.organizationId, organizationId),
        eq(s.evidenceEvents.kind, "first_draft"),
      ),
    )
    .orderBy(sql`1`, s.users.email, s.rules.key);
const ofFirm = <T extends { organizationId: string }>(rows: T[]) =>
  rows.filter((row) => row.organizationId === history.organizationId);

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  history = await create(profiles);
}, 60_000);
afterAll(async () => {
  await removeHistory(testDatabaseOwnerUrl);
  await firm.tearDown();
});

describe("the simulated history", () => {
  it("has exactly the first drafts that were planned, and counts all but the unscored rules", async () => {
    const stored = await firstDrafts(history.organizationId);
    for (const { person, items } of history.juniors) {
      const summary = (all: { rule: string; broken: boolean }[]) =>
        all.map(({ rule, broken }) => `${rule} ${broken}`).sort();
      const own = (status: string) =>
        stored
          .filter((one) => one.email === person.user.email && one.status === status)
          .map((one) => ({ ...one, broken: one.result === "error" }));
      const planned = items.flatMap((item) => item.opportunities);
      const unscored = items.flatMap((item) => item.unscored);
      expect(summary(own("counted"))).toEqual(summary(planned));
      expect(unscored.some(({ broken }) => broken)).toBe(true);
      expect(summary(own("not_scored"))).toEqual(summary(unscored));
    }
    const statuses = new Set(stored.map(({ status }) => status));
    expect(statuses).toEqual(new Set(["counted", "not_scored"]));
  });

  it("happened in the finished months, every step in its order", async () => {
    const first = Date.parse("2026-10-01T00:00:00Z");
    const end = Date.parse("2026-12-01T00:00:00Z");
    const within = (...times: (Date | null)[]) => {
      const all = times.map((time) => time?.getTime() ?? Number.NaN);
      expect(all[0]).toBeGreaterThanOrEqual(first);
      expect(all.at(-1)).toBeLessThan(end);
      expect(all).toEqual([...all].sort((a, b) => a - b));
    };
    const items = ofFirm(await db.select().from(s.workItems));
    expect(items.length).toBeGreaterThan(60);
    for (const item of items) {
      expect(item.status).toBe("submitted");
      within(item.createdAt, item.submittedAt, item.updatedAt);
    }
    for (const one of ofFirm(await db.select().from(s.checks))) {
      expect(one.status).toBe("done");
      within(one.createdAt, one.startedAt, one.finishedAt);
    }
    for (const one of ofFirm(await db.select().from(s.mentorThreads))) {
      within(one.createdAt, one.closedAt);
    }
    const people = ofFirm(await db.select().from(s.members));
    for (const { createdAt } of people) within(createdAt);
  });

  it("has every way a conversation can end, and what juniors typed", async () => {
    const threads = ofFirm(await db.select().from(s.mentorThreads));
    expect(threads.every(({ state }) => state === "closed")).toBe(true);
    const outcomes = new Set(threads.map(({ outcome }) => outcome));
    for (const one of ["fixed_after_flag", "fixed_after_question", "fixed_after_pointer"]) {
      expect(outcomes).toContain(one);
    }
    expect(outcomes).toContain("revealed");
    const typed = ofFirm(await db.select().from(s.mentorMessages)).filter(
      ({ author }) => author === "junior",
    );
    expect(typed.length).toBeGreaterThan(0);
  });

  /** So what simulation/forgetting.test.ts says about the plan is true for the database. */
  it("gives the same follow-ups after coaching as the plan", async () => {
    const summaryOf = (histories: RuleHistory[]) =>
      horizons.map((horizon) =>
        summarize(
          histories.flatMap((one) => followUps(one, NOW)),
          horizon,
        ),
      );
    const stored = await asSystem(firm.main.db, history.organizationId, readHistories);
    for (const [i, { person, items }] of history.juniors.entries()) {
      const own = stored.filter(({ juniorId }) => juniorId === person.user.id);
      // In the same order, or the last digits of the sums differ.
      const planned = plannedCoaching(profiles[i] as Profile, items, NOW).sort((a, b) =>
        a.rule < b.rule ? -1 : 1,
      );
      expect(summaryOf(own)).toEqual(summaryOf(planned));
      expect(summaryOf(own)[0]?.answered).toBeGreaterThan(5);
    }
  });

  it("has month-end numbers from each junior's first month on, equal to the page's", async () => {
    const rows = ofFirm(await db.select().from(s.skillSnapshots));
    const [fast, hardRule] = history.juniors;
    const monthsOf = (id: string | undefined) => [
      ...new Set(rows.filter((row) => row.juniorId === id).map((row) => row.month)),
    ];
    expect(monthsOf(fast?.person.user.id).sort()).toEqual(["2026-10-01", "2026-11-01"]);
    expect(monthsOf(hardRule?.person.user.id)).toEqual(["2026-11-01"]);
    if (!fast) throw new Error("no fast learner");
    const page = await myProgress(firm.main.db, fast.person, NOW);
    const frozen = rows.filter((row) => row.juniorId === fast.person.user.id);
    const total = (all: { problems: number }[]) => all.reduce((sum, one) => sum + one.problems, 0);
    expect(total(page.skills)).toBe(total(frozen));
  });

  it("says that it is simulated", async () => {
    const [organization] = await db
      .select()
      .from(s.organizations)
      .where(eq(s.organizations.id, history.organizationId));
    expect(organization?.name).toMatch(/simulated/i);
    const people = await db
      .select()
      .from(s.users)
      .where(like(s.users.email, "%@simulated.example"));
    expect(people).toHaveLength(profiles.length + 2);
    for (const { name } of people) expect(name).toMatch(/\(simulated\)$/);
  });

  it("leaves other firms alone: no scored rule, no numbers, and the real time", async () => {
    const versions = await db
      .select()
      .from(s.ruleVersions)
      .where(eq(s.ruleVersions.organizationId, firm.organizationId));
    expect(versions.length).toBe(playbook.rules.length);
    expect(versions.some(({ scored }) => scored)).toBe(false);
    const numbers = await db
      .select()
      .from(s.skillSnapshots)
      .where(eq(s.skillSnapshots.organizationId, firm.organizationId));
    expect(numbers).toEqual([]);
    const [clock] = await db.execute<{ schemas: number; off: number }>(
      sql`select (select count(*)::int from pg_namespace where nspname = 'simulated_clock') as schemas,
        abs(extract(epoch from now()) - ${Date.now() / 1000}::float8)::float8 as off`,
    );
    expect(clock?.schemas).toBe(0);
    expect(clock?.off).toBeLessThan(60);
  });

  it("refuses to delete a firm that somebody else has joined", async () => {
    const stranger = firm.ids.otherJunior;
    const move = (organizationId: string) =>
      db.update(s.members).set({ organizationId }).where(eq(s.members.userId, stranger));
    await move(history.organizationId);
    try {
      await expect(removeHistory(testDatabaseOwnerUrl)).rejects.toThrow("nothing was deleted");
      expect(await firstDrafts(history.organizationId)).not.toEqual([]);
    } finally {
      await move(firm.organizationId);
    }
  });

  it("is the same when it is made again, and gone when it is removed", async () => {
    // Without the first junior, which is faster: nobody's work depends on somebody else's.
    const [, second] = profiles as [Profile, Profile];
    const before = await firstDrafts(history.organizationId);
    history = await create([second]);
    expect(await firstDrafts(history.organizationId)).toEqual(
      before.filter(({ email }) => email === emailOf(second)),
    );
    expect(await removeHistory(testDatabaseOwnerUrl)).toBe(true);
    expect(await removeHistory(testDatabaseOwnerUrl)).toBe(false);
    const left = await db
      .select()
      .from(s.users)
      .where(eq(s.users.email, emailOf(profiles[0] as Profile)));
    expect(left).toEqual([]);
    expect(ofFirm(await db.select().from(s.evidenceEvents))).toEqual([]);
    const others = await db
      .select()
      .from(s.users)
      .where(like(s.users.email, "%@history-test.test"));
    expect(others).toHaveLength(6);
  }, 60_000);
});
