/**
 * Does the coaching stick (M6.8): which evidence is read, what the junior gets, and that
 * nobody else gets any of it. The arithmetic is tested in packages/core.
 */
import { lastFinishedMonth, type Rule } from "@groundwork/core";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { renderCoachingReport } from "../eval/coaching-report.js";
import type { Person } from "../src/auth/auth.js";
import { asPerson, asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { countUnscored, type LastingRule, readHistories } from "../src/evidence/lasting.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { playbook } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("lasting-test");
const { db } = firm.owner;
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

type Event = typeof s.evidenceEvents.$inferInsert;
type Over = Partial<Event> & { rule?: string };
const ids = new Map<string, { ruleId: string; skillId: string; ruleVersionId: string }>();
const event = (at: Date, { rule = "COMM-DIS-01", ...over }: Over = {}): Event => {
  const found = ids.get(rule);
  if (!found) throw new Error(`no ${rule}`);
  return {
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, ...found },
    ...{ kind: "first_draft", result: "correct", occurredAt: at, ...over },
  };
};
const store = (events: Event[]) => db.insert(s.evidenceEvents).values(events);
const error = { result: "error" } as const;
const coaching = (over: Over = {}) =>
  ({ kind: "coaching", result: null, outcome: "revealed", ...over }) as const;

/** Five first drafts with the problem, each coached, then this many clean ones to today. */
const learned = (clean = 12, over: Over = {}) => [
  ...[100, 99, 98, 97, 96].flatMap((days) => [
    event(daysAgo(days), { ...error, ...over }),
    event(daysAgo(days - 0.1), coaching(over)),
  ]),
  ...Array.from({ length: clean }, (_, i) => event(daysAgo(90 - i * 7), over)),
];
const lasting = async (who: Who = "junior") => {
  const res = await firm.call(who, "GET", "/me/lasting");
  expect(res.status).toBe(200);
  return ((await res.json()) as { lasting: LastingRule[] }).lasting;
};
const day = (date: Date) => date.toISOString().slice(0, 10);

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  for (const row of await db
    .select({
      key: s.rules.key,
      ruleId: s.rules.id,
      skillId: s.ruleVersions.skillId,
      ruleVersionId: s.ruleVersions.id,
    })
    .from(s.rules)
    .innerJoin(s.ruleVersions, eq(s.ruleVersions.ruleId, s.rules.id))
    .where(eq(s.rules.organizationId, firm.organizationId))) {
    const { key, ...rest } = row;
    ids.set(key, rest);
  }
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  await db
    .delete(s.evidenceEvents)
    .where(inArray(s.evidenceEvents.organizationId, [firm.organizationId]));
});

describe("GET /me/lasting", () => {
  it("names what the junior has made stick, with the evidence", async () => {
    expect(await lasting()).toEqual([]);
    await store(learned());
    expect(await lasting()).toEqual([
      {
        rule: { id: "COMM-DIS-01", title: "Draft figures carry the draft disclaimer" },
        ...{ since: day(daysAgo(95.9)), latest: day(daysAgo(13)) },
        before: { opportunities: 5, problems: 5 },
        after: { opportunities: 12, problems: 0 },
      },
    ]);
    expect(await lasting("otherJunior")).toEqual([]);
  });

  it("has at most three, the ones with the most evidence first", async () => {
    const rules = ["COMM-DIS-01", "COMM-DIS-02", "COMM-STR-01", "COMM-STR-02"];
    await store(rules.flatMap((rule, i) => learned(9 + i, { rule })));
    const all = await lasting();
    expect(all.map(({ rule }) => rule.id)).toEqual(["COMM-STR-02", "COMM-STR-01", "COMM-DIS-02"]);
  });

  it("rests on scored first drafts of real work only", async () => {
    await store(learned(12, { status: "not_scored" }));
    expect(await lasting()).toEqual([]);
    await store(learned());
    // An unsure finding and an exercise say nothing. An error that an admin took back is none.
    await store([
      event(daysAgo(5), { ...error, status: "not_scored" }),
      event(daysAgo(4), { ...error, kind: "practice" }),
      event(daysAgo(3), { status: "corrected" }),
      event(daysAgo(2), coaching({ outcome: "disputed_upheld" })),
    ]);
    expect((await lasting())[0]?.after).toEqual({ opportunities: 13, problems: 0 });
    await store([event(daysAgo(1), error)]);
    expect(await lasting()).toEqual([]);
  });

  it("starts again when the rule asks for something else, and not for a new title", async () => {
    const [old] = await db
      .select()
      .from(s.ruleVersions)
      .where(eq(s.ruleVersions.id, ids.get("COMM-DIS-01")?.ruleVersionId ?? ""));
    if (!old) throw new Error("no version");
    const addVersion = async (version: number, change: Partial<Rule>) => {
      const { id: _, ...rest } = old;
      const content = { ...old.content, ...change } as Rule;
      const [added] = await db
        .insert(s.ruleVersions)
        .values({ ...rest, version, content })
        .returning();
      return { ruleVersionId: added?.id ?? "" };
    };
    const [before, after] = [learned().slice(0, 10), learned().slice(10)];
    try {
      const renamed = await addVersion(2, { title: "A new title" });
      await store([...before, ...after.map((one) => ({ ...one, ...renamed }))]);
      expect((await lasting())[0]?.rule.title).toBe("A new title");

      const changed = await addVersion(3, { statement: "Something else is asked for." });
      await db.delete(s.evidenceEvents).where(eq(s.evidenceEvents.juniorId, firm.ids.junior));
      await store([...before, ...after.map((one) => ({ ...one, ...changed }))]);
      expect(await lasting()).toEqual([]);
    } finally {
      await db.delete(s.evidenceEvents).where(eq(s.evidenceEvents.juniorId, firm.ids.junior));
      for (const version of await db
        .select()
        .from(s.ruleVersions)
        .where(eq(s.ruleVersions.ruleId, old.ruleId))) {
        if (version.id !== old.id) {
          await db.delete(s.ruleVersions).where(eq(s.ruleVersions.id, version.id));
        }
      }
    }
  });
});

describe("nobody else", () => {
  it.each(["manager", "otherManager", "admin", "outsider"] as const)("gets it: %s", async (who) => {
    const res = await firm.call(who, "GET", "/me/lasting");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "forbidden" } });
  });

  it("could read the evidence for it, if a role check ever failed", async () => {
    await store(learned());
    for (const who of ["manager", "admin", "otherJunior"] as const) {
      const person: Person = {
        user: { id: firm.ids[who], name: who, email: "" },
        organization: { id: firm.organizationId, name: "" },
        role: who === "otherJunior" ? "junior" : who,
      };
      expect(await asPerson(firm.main.db, person, readHistories)).toEqual([]);
    }
  });

  it("sees a trace of it in any answer to a manager", async () => {
    // The same first drafts with and without coaching: any difference would be a leak.
    const all = learned();
    await store(all.filter(({ kind }) => kind === "first_draft"));
    await runSnapshots(firm.main.db, new Date(), undefined, firm.organizationId);
    const month = lastFinishedMonth(new Date());
    const paths = [
      ...["/team/juniors", "/team/overview", `/team/juniors/${firm.ids.junior}`],
      ...[`/team/overview?month=${month}`, "/playbook/hard-for-everyone"],
      ...["/reports", `/reports?junior=${firm.ids.junior}`],
    ];
    const ask = () =>
      Promise.all(
        paths.map(async (path) => {
          const res = await firm.call("manager", "GET", path);
          expect(res.status, path).toBe(200);
          return res.text();
        }),
      );
    const without = await ask();
    expect(await lasting()).toEqual([]);
    await store(all.filter(({ kind }) => kind === "coaching"));
    expect(await lasting()).toHaveLength(1);
    const raw = await ask();
    expect(raw).toEqual(without);
    for (const text of raw) {
      expect(text).not.toMatch(/lasting|stick|stuck|since|latest|COMM-DIS-01|Draft figures/);
    }
  });
});

describe("the owner's report", () => {
  it("reads the whole firm as the system, and names nobody", async () => {
    await store([
      ...learned(),
      ...learned(3, { juniorId: firm.ids.otherJunior }),
      event(daysAgo(50), coaching({ status: "not_scored" })),
    ]);
    const report = await asSystem(firm.main.db, firm.organizationId, async (tx) =>
      renderCoachingReport({
        ...{ histories: await readHistories(tx), unscored: await countUnscored(tx) },
        now: new Date(),
      }),
    );
    // Four of the five problems came back in the next first draft, for each of the two.
    expect(report).toContain(
      "| COMM-DIS-01 | 10 | 10 | 2 | 8 of 10, 80% (54%–93%) | 8 of 10, 80% (54%–93%) |",
    );
    expect(report).toContain("1 coached problem(s) are left out");
    expect(report).not.toMatch(/junior-|lasting-test|@/);
    for (const id of Object.values(firm.ids)) expect(report).not.toContain(id);
  });
});
