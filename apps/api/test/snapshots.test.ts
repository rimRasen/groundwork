/**
 * Month-end numbers (M6.3): written once by a job, frozen, and changed only by an upheld
 * dispute (D-024). How a number is calculated is tested in packages/core.
 */
import { type Month, wholeMonths } from "@groundwork/core";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "../src/auth/auth.js";
import { asPerson, asSystem, type CanTransact } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { correctFirstDraft } from "../src/evidence/evidence.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("snapshots-test");
const { db } = firm.owner;
/** The middle of December: November is the last finished month. */
const NOW = new Date("2026-12-08T10:00:00Z");

type Ids = { skillId: string; ruleId: string; ruleVersionId: string };
let tone: Ids;
let sources: Ids;
let engagementId = "";
let otherOrganizationId = "";

const one = <T>(rows: T[]): T => {
  const [row] = rows;
  if (!row) throw new Error("no row");
  return row;
};

async function addSkill(key: string): Promise<Ids> {
  const { organizationId } = firm;
  const skill = { organizationId, key, area: "Area", name: key, description: "" };
  const { id: skillId } = one(await db.insert(s.skills).values(skill).returning());
  const { id: ruleId } = one(await db.insert(s.rules).values({ organizationId, key }).returning());
  const version = { organizationId, ruleId, skillId, version: 1, content: {} as never };
  const { id } = one(await db.insert(s.ruleVersions).values(version).returning());
  return { skillId, ruleId, ruleVersionId: id };
}

beforeAll(async () => {
  await firm.setUp();
  tone = await addSkill("comm.tone");
  sources = await addSkill("wp.sources");
  const { organizationId } = firm;
  const client = one(
    await db.insert(s.clients).values({ organizationId, code: "X", name: "X" }).returning(),
  );
  const engagement = { organizationId, clientId: client.id, code: "X", periodEnd: "2026-12-31" };
  engagementId = one(await db.insert(s.engagements).values(engagement).returning()).id;
  otherOrganizationId = one(
    await db.select().from(s.organizations).where(eq(s.organizations.slug, "snapshots-test-other")),
  ).id;
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  const organizations = [firm.organizationId, otherOrganizationId];
  for (const table of [s.skillSnapshots, s.readinessReports, s.evidenceEvents, s.workItems]) {
    await db.delete(table).where(inArray(table.organizationId, organizations));
  }
  await joined("junior", "2026-10-20T09:00:00Z");
  await joined("otherJunior", "2026-11-30T23:59:59Z");
});

const joined = (who: Who, at: string) =>
  db
    .update(s.members)
    .set({ createdAt: new Date(at) })
    .where(eq(s.members.userId, firm.ids[who]));

type Event = typeof s.evidenceEvents.$inferInsert;
/** First drafts of the junior in the middle of this month. */
async function add(month: Month, opportunities: number, problems = 0, over: Partial<Event> = {}) {
  const event: Event = {
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, ...tone },
    ...{ kind: "first_draft", occurredAt: new Date(`${month}-15T09:00:00Z`) },
    ...over,
  };
  const results = Array.from({ length: opportunities }, (_, i) => ({
    ...event,
    result: i < problems ? ("error" as const) : ("correct" as const),
  }));
  await db.insert(s.evidenceEvents).values(results);
}

const run = (now = NOW, month?: Month) => runSnapshots(firm.main.db, now, month);
/** The rows of a junior as text, "2026-11 comm.tone 3/20 improving". */
async function rows(who: Who = "junior", skill?: Ids) {
  const found = await db
    .select({ row: s.skillSnapshots, key: s.skills.key })
    .from(s.skillSnapshots)
    .innerJoin(s.skills, eq(s.skills.id, s.skillSnapshots.skillId))
    .where(
      and(
        eq(s.skillSnapshots.juniorId, firm.ids[who]),
        skill && eq(s.skillSnapshots.skillId, skill.skillId),
      ),
    )
    .orderBy(asc(s.skillSnapshots.month), asc(s.skills.key));
  return found.map(
    ({ row, key }) =>
      `${row.month.slice(0, 7)} ${key} ${row.problems}/${row.opportunities} ${row.trend}`,
  );
}
/** Everything, ids and dates included: nothing was written again. */
const stored = () =>
  db
    .select()
    .from(s.skillSnapshots)
    .where(eq(s.skillSnapshots.organizationId, firm.organizationId))
    .orderBy(asc(s.skillSnapshots.id));

describe("the snapshot job", () => {
  it("writes one row per junior and skill for each finished month since they joined", async () => {
    await add("2026-10", 20, 10);
    await add("2026-11", 20, 1);
    await add("2026-12", 7, 7);
    await run();
    expect(await rows()).toEqual([
      "2026-10 comm.tone 10/20 not_enough_evidence",
      "2026-10 wp.sources 0/0 not_enough_evidence",
      "2026-11 comm.tone 1/20 improving",
      "2026-11 wp.sources 0/0 not_enough_evidence",
    ]);
    // Joined in the last second of November; managers and admins get no rows.
    expect(await rows("otherJunior")).toEqual([
      "2026-11 comm.tone 0/0 not_enough_evidence",
      "2026-11 wp.sources 0/0 not_enough_evidence",
    ]);
    expect(await stored()).toHaveLength(6);
  });

  it("writes only the month it is asked for", async () => {
    await run(NOW, "2026-10");
    expect(await rows("junior", tone)).toEqual(["2026-10 comm.tone 0/0 not_enough_evidence"]);
    expect(await rows("otherJunior")).toEqual([]);
  });

  it("refuses a month that isn't over, until its last moment in UTC", async () => {
    await expect(run(new Date("2026-11-30T23:59:59.999Z"), "2026-11")).rejects.toThrow("not over");
    await expect(run(NOW, "2027-01")).rejects.toThrow("not over");
    expect(await stored()).toEqual([]);
    await run(new Date("2026-12-01T00:00:00Z"), "2026-11");
    expect(await rows("junior", tone)).toHaveLength(1);
  });

  it.each(["2026-13", "2026-1", "November", "2026-11-01", ""])("refuses %j", async (month) => {
    await expect(run(NOW, month)).rejects.toThrow("not a month");
    expect(await stored()).toEqual([]);
  });

  it("writes no row for a month before the junior joined, also when asked", async () => {
    expect(await run(NOW, "2026-09")).toEqual({ written: 0 });
    expect(await stored()).toEqual([]);
  });

  it("starts with the evidence when that is older than the account, as in simulated history", async () => {
    await add("2026-08", 6, 1);
    await run();
    expect((await rows("junior", tone)).map((row) => row.slice(0, 21))).toEqual([
      ...["2026-08 comm.tone 1/6", "2026-09 comm.tone 0/0"],
      ...["2026-10 comm.tone 0/0", "2026-11 comm.tone 0/0"],
    ]);
  });

  it("catches up on every month it missed", async () => {
    await run();
    await add("2026-12", 5, 5);
    await add("2027-03", 6, 2);
    await run(new Date("2027-04-20T10:00:00Z"));
    expect((await rows("junior", tone)).map((row) => row.slice(0, 21))).toEqual([
      ...["2026-10 comm.tone 0/0", "2026-11 comm.tone 0/0", "2026-12 comm.tone 5/5"],
      ...["2027-01 comm.tone 0/0", "2027-02 comm.tone 0/0", "2027-03 comm.tone 2/6"],
    ]);
  });
});

describe("a month that was written", () => {
  it("never changes, whatever happens to the evidence and the playbook", async () => {
    await add("2026-10", 20, 10);
    await add("2026-11", 20, 1);
    await run();
    const before = await stored();
    expect(await run()).toEqual({ written: 0 });
    expect(await stored()).toEqual(before);

    await add("2026-11", 30, 30);
    await add("2026-11", 8, 8, sources);
    await db
      .update(s.ruleVersions)
      .set({ scored: false, skillId: sources.skillId })
      .where(eq(s.ruleVersions.id, tone.ruleVersionId));
    await run();
    await run(NOW, "2026-11");
    expect(await stored()).toEqual(before);

    await db
      .delete(s.evidenceEvents)
      .where(eq(s.evidenceEvents.organizationId, firm.organizationId));
    await run();
    expect(await stored()).toEqual(before);
    await db
      .update(s.ruleVersions)
      .set({ skillId: tone.skillId })
      .where(eq(s.ruleVersions.id, tone.ruleVersionId));
  });

  it("gets no row for a skill that was added later", async () => {
    await run();
    const before = await stored();
    const later = await addSkill("wp.later");
    try {
      await run();
      expect(await stored()).toEqual(before);
      await run(new Date("2027-01-01T04:00:00Z"));
      expect(await rows("junior", later)).toEqual(["2026-12 wp.later 0/0 not_enough_evidence"]);
    } finally {
      await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.skillId, later.skillId));
      await db.delete(s.ruleVersions).where(eq(s.ruleVersions.id, later.ruleVersionId));
      await db.delete(s.rules).where(eq(s.rules.id, later.ruleId));
      await db.delete(s.skills).where(eq(s.skills.id, later.skillId));
    }
  });

  it("is written once when several runs start at the same moment", async () => {
    await add("2026-11", 6, 2);
    const done = await Promise.all([run(), run(), run()]);
    expect(done.reduce((sum, { written }) => sum + written, 0)).toBe(6);
    expect(await stored()).toHaveLength(6);
  });
});

describe("several organizations", () => {
  it("each get their own rows, also when another one fails", async () => {
    const outsider = firm.ids.outsider;
    const isOutsider = eq(s.members.userId, outsider);
    await db
      .update(s.members)
      .set({ role: "junior", createdAt: new Date("2026-11-02T09:00:00Z") })
      .where(isOutsider);
    const skill = { key: "comm.tone", area: "Area", name: "Tone", description: "" };
    const { id } = one(
      await db
        .insert(s.skills)
        .values({ organizationId: otherOrganizationId, ...skill })
        .returning(),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await run(NOW, "2026-11");
      expect(await rows("outsider")).toEqual(["2026-11 comm.tone 0/0 not_enough_evidence"]);
      expect(await stored()).toHaveLength(4);

      // A number the database refuses, for one junior only.
      await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.skillId, id));
      await db
        .delete(s.skillSnapshots)
        .where(eq(s.skillSnapshots.organizationId, firm.organizationId));
      await firm.owner.sql`alter table skill_snapshots add constraint no_junior
        check (junior_id <> ${firm.owner.sql.unsafe(`'${firm.ids.junior}'`)}) not valid`;
      await expect(run(NOW, "2026-11")).rejects.toThrow("snapshots failed for 1 junior");
      expect(await rows()).toEqual([]);
      expect(await rows("otherJunior")).toHaveLength(2);
      expect(await rows("outsider")).toHaveLength(1);
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
      await firm.owner.sql`alter table skill_snapshots drop constraint if exists no_junior`;
      await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.skillId, id));
      await db.delete(s.skills).where(eq(s.skills.id, id));
      await db.update(s.members).set({ role: "admin" }).where(isOutsider);
    }
  });
});

/** An error in this month's evidence, with the upheld dispute about it. */
async function disputed(month: Month, over: Partial<Event> = {}) {
  const owner = { organizationId: firm.organizationId, juniorId: firm.ids.junior };
  const item = one(
    await db
      .insert(s.workItems)
      .values({ ...owner, engagementId, type: "email" })
      .returning(),
  );
  const revision = one(
    await db
      .insert(s.workItemRevisions)
      .values({ ...owner, workItemId: item.id, number: 1, content: {} })
      .returning(),
  );
  const check = one(
    await db
      .insert(s.checks)
      .values({ ...owner, revisionId: revision.id, trigger: "check" })
      .returning(),
  );
  const { ruleVersionId } = { ...tone, ...over };
  const finding = one(
    await db
      .insert(s.findings)
      .values({ ...owner, checkId: check.id, ruleVersionId, kind: "problem", location: "email" })
      .returning(),
  );
  await add(month, 1, 1, { workItemId: item.id, checkId: check.id, ...over });
  const dispute = { ...owner, findingId: finding.id, status: "upheld" as const };
  return one(await db.insert(s.disputes).values(dispute).returning()).id;
}
const correct = (disputeId: string) =>
  asSystem(firm.main.db, firm.organizationId, (tx) => correctFirstDraft(tx, disputeId));
const addReport = (from: Month, to: Month, state: "commented" | "final", who: Who = "junior") =>
  db.insert(s.readinessReports).values({
    ...{ organizationId: firm.organizationId, juniorId: firm.ids[who], state, content: {} },
    periodStart: `${from}-01`,
    periodEnd: wholeMonths(to).to,
  });

describe("an upheld dispute", () => {
  /** November was clearly worse than October, but one of its problems wasn't one. */
  async function november() {
    await add("2026-10", 6, 0);
    await add("2026-11", 5, 1);
    const id = await disputed("2026-11");
    await run();
    expect((await rows("junior", tone))[1]).toContain("2026-11 comm.tone 2/6");
    return id;
  }

  it("corrects the snapshot of its month, once, and no other junior, skill or month", async () => {
    const id = await november();
    const before = await stored();
    expect(await correct(id)).toBe(true);
    const after = await stored();
    const changed = after.filter((row, i) => JSON.stringify(row) !== JSON.stringify(before[i]));
    expect(changed).toMatchObject([
      { month: "2026-11-01", skillId: tone.skillId, opportunities: 6, problems: 1 },
    ]);
    expect(await correct(id)).toBe(true);
    await run();
    expect(await stored()).toEqual(after);
  });

  it("leaves a month that a final report uses as it was", async () => {
    const id = await november();
    await addReport("2026-10", "2026-12", "final");
    const before = await stored();
    expect(await correct(id)).toBe(true);
    expect(await stored()).toEqual(before);
    // The event itself is corrected: the junior's live numbers follow it.
    const events = await db
      .select()
      .from(s.evidenceEvents)
      .where(eq(s.evidenceEvents.status, "corrected"));
    expect(events).toHaveLength(1);
  });

  it("isn't held back by a report that isn't final, about other months or someone else", async () => {
    const id = await november();
    await addReport("2026-11", "2026-11", "commented");
    await addReport("2026-10", "2026-10", "final");
    await addReport("2026-12", "2026-12", "final");
    await addReport("2026-11", "2026-11", "final", "otherJunior");
    await correct(id);
    expect((await rows("junior", tone))[1]).toContain("2026-11 comm.tone 1/6");
  });

  it("changes nothing when the month has no snapshot yet; the job then uses the correction", async () => {
    await add("2026-11", 5, 1);
    await correct(await disputed("2026-11"));
    expect(await stored()).toEqual([]);
    await run();
    expect((await rows("junior", tone))[1]).toContain("2026-11 comm.tone 1/6");
  });

  it("about an event that isn't scored leaves the snapshot alone", async () => {
    await add("2026-11", 6, 2);
    const id = await disputed("2026-11", { status: "not_scored" });
    await run();
    const before = await stored();
    // Without the check for this, the late evidence would come in here.
    await add("2026-11", 6, 2);
    expect(await correct(id)).toBe(true);
    expect(await stored()).toEqual(before);
  });

  it.each([
    ["the job has read the old number", "job"],
    ["it isn't stored yet when the job starts", "dispute"],
  ])("isn't lost when %s", async (_name, isFirst) => {
    await add("2026-11", 5, 1);
    const id = await disputed("2026-11");
    const steps = [
      (tx: CanTransact) => runSnapshots(tx, NOW),
      (tx: CanTransact) =>
        asSystem(tx, firm.organizationId, (inner) => correctFirstDraft(inner, id)),
    ];
    const [first, second] = isFirst === "job" ? steps : steps.reverse();
    let other: Promise<unknown> | undefined;
    await firm.main.db.transaction(async (tx) => {
      await first?.(tx);
      // Starts while the first is done but not stored, and has time to go wrong.
      other = second?.(firm.main.db);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await other;
    expect((await rows("junior", tone))[1]).toContain("2026-11 comm.tone 1/6");
  });
});

describe("the trend of later months after an upheld dispute", () => {
  /** 9 disputed problems of 20 in October, then a month without any. */
  async function october() {
    await add("2026-10", 11, 0);
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push(await disputed("2026-10"));
    await add("2026-11", 20, 0);
    await run();
    expect(await rows("junior", tone)).toEqual([
      "2026-10 comm.tone 9/20 not_enough_evidence",
      "2026-11 comm.tone 0/20 improving",
    ]);
    return ids;
  }
  const correctAll = async (ids: string[]) => {
    for (const id of ids) await correct(id);
  };

  it("follows the corrected month it compares with, and their counts stay", async () => {
    const ids = await october();
    await add("2026-11", 5, 5);
    await correctAll(ids);
    expect(await rows("junior", tone)).toEqual([
      "2026-10 comm.tone 0/20 not_enough_evidence",
      expect.stringMatching(/^2026-11 comm\.tone 0\/20 (?!improving)/),
    ]);
  });

  it("stays when a final report uses the later month", async () => {
    const ids = await october();
    await addReport("2026-11", "2026-11", "final");
    await correctAll(ids);
    expect(await rows("junior", tone)).toEqual([
      "2026-10 comm.tone 0/20 not_enough_evidence",
      "2026-11 comm.tone 0/20 improving",
    ]);
  });

  it("stays when the disputed month itself stays", async () => {
    const ids = await october();
    await addReport("2026-10", "2026-10", "final");
    const before = await stored();
    await correctAll(ids);
    expect(await stored()).toEqual(before);
  });

  it("follows over the longer periods, and stays where the month isn't compared", async () => {
    await joined("junior", "2026-01-05T09:00:00Z");
    // March to May against June to August: 9 of 11 problems against none, all disputed.
    await add("2026-01", 1);
    await add("2026-03", 2);
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push(await disputed("2026-03"));
    await add("2026-08", 11);
    await run();
    const before = await rows("junior", tone);
    const at = (all: string[], month: Month) => all.find((row) => row.startsWith(month));
    expect(at(before, "2026-08")).toBe("2026-08 comm.tone 0/11 improving");
    await add("2026-10", 30, 30);
    await correctAll(ids);
    const after = await rows("junior", tone);
    expect(at(after, "2026-03")).toContain("0/11");
    expect(at(after, "2026-08")).toBe("2026-08 comm.tone 0/11 no_clear_change");
    // September compares April to June; from there on March plays no part.
    for (const month of ["2026-09", "2026-10", "2026-11"]) {
      expect(at(after, month)).toBe(at(before, month));
    }
  });

  it("follows a month that was looked at, though the periods shown are later ones", async () => {
    // Three months say "improving" and October to November says "slipping", so nothing is
    // clear. Without the disputed problems of June only the slip is left, and its periods
    // don't include June.
    await joined("junior", "2026-06-01T09:00:00Z");
    await add("2026-06", 11, 5);
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push(await disputed("2026-06"));
    await add("2026-07", 20, 10);
    await add("2026-08", 20, 10);
    await add("2026-09", 20, 4);
    await add("2026-10", 20, 2);
    await add("2026-11", 20, 13);
    await run();
    expect((await rows("junior", tone)).at(-1)).toBe("2026-11 comm.tone 13/20 no_clear_change");
    await correctAll(ids);
    expect((await rows("junior", tone)).at(-1)).toBe("2026-11 comm.tone 13/20 slipping");
  });
});

describe("who can read and write snapshots", () => {
  const personOf = (who: Who, role: Person["role"], organizationId = firm.organizationId) => ({
    user: { id: firm.ids[who], name: who, email: "" },
    organization: { id: organizationId, name: "" },
    role,
  });
  const readers = () =>
    [
      ["junior", personOf("junior", "junior")],
      ["otherJunior", personOf("otherJunior", "junior")],
      ["manager", personOf("manager", "manager")],
      ["otherManager", personOf("otherManager", "manager")],
      ["admin", personOf("admin", "admin")],
      ["outsider", personOf("outsider", "admin")],
      ["outsider at home", personOf("outsider", "admin", otherOrganizationId)],
    ] as const;
  const read = async () => {
    const seen: Record<string, string[]> = {};
    for (const [name, person] of readers()) {
      const found = await asPerson(firm.main.db, person, (tx) =>
        tx.selectDistinct({ id: s.skillSnapshots.juniorId }).from(s.skillSnapshots),
      );
      seen[name] = found.map(({ id }) => id);
    }
    return seen;
  };

  it("is the junior and their manager of today", async () => {
    await run(NOW, "2026-11");
    const { junior, otherJunior, manager, otherManager } = firm.ids;
    const nobody = { admin: [], outsider: [], "outsider at home": [] };
    expect(await read()).toEqual({
      ...{ junior: [junior], otherJunior: [otherJunior], manager: [junior], otherManager: [] },
      ...nobody,
    });

    const assignment = eq(s.managerAssignments.juniorId, junior);
    await db.update(s.managerAssignments).set({ managerId: otherManager }).where(assignment);
    try {
      expect(await read()).toEqual({
        ...{ junior: [junior], otherJunior: [otherJunior], manager: [], otherManager: [junior] },
        ...nobody,
      });
    } finally {
      await db.update(s.managerAssignments).set({ managerId: manager }).where(assignment);
    }
  });

  it("is nobody but the system for writing", async () => {
    await run(NOW, "2026-11");
    const before = await stored();
    const { organizationId } = firm;
    const row = {
      ...{ organizationId, juniorId: firm.ids.junior, skillId: tone.skillId },
      ...{ month: "2026-10-01", opportunities: 5, problems: 0, trend: "improving" as const },
    };
    for (const [name, person] of readers()) {
      const changed = await asPerson(firm.main.db, person, async (tx) => [
        ...(await tx.update(s.skillSnapshots).set({ problems: 0, opportunities: 9 }).returning()),
        ...(await tx.delete(s.skillSnapshots).returning()),
      ]);
      expect(changed, name).toEqual([]);
      const added = asPerson(firm.main.db, person, (tx) => tx.insert(s.skillSnapshots).values(row));
      await expect(added, name).rejects.toMatchObject({
        cause: { message: expect.stringContaining("row-level security") },
      });
    }
    expect(await stored()).toEqual(before);
  });
});
