/** The text of someone's work is gone after the retention period; the evidence stays (M3.8). */
import { eq, getTableName, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "../src/db/client.js";
import { asPerson, asSystem } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { runRetention } from "../src/work/retention.js";
import {
  as,
  dispute,
  inRollback,
  ownerDb,
  type Seeded,
  seed,
  type Tx,
  tablesContaining,
} from "./db/fixture.js";
import { testDatabaseUrl } from "./env.js";

afterAll(() => ownerDb.close());

const NOW = new Date("2030-06-30T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * DAY - extraMs);
const later = (days: number) => new Date(NOW.getTime() + days * DAY);
const PHRASE = "purple elephant ledger";

/** Runs the job as the app role, the way the API does. */
const run = (tx: Tx, now = NOW) => as(tx, {}, () => runRetention(tx, now));

/** Puts the phrase in every column that can hold work text. */
async function writePhrase(tx: Tx) {
  for (const { table, name } of s.WORK_TEXT_COLUMNS) {
    const column = sql.identifier(name);
    await tx.execute(sql`update ${table} set ${column} =
      (case when pg_typeof(${column}) = 'jsonb'::regtype
        then to_jsonb(${PHRASE}::text)::text else ${PHRASE}::text end)::${sql.raw(
          ["content", "marks"].includes(name) ? "jsonb" : "text",
        )}`);
  }
}
/** Sets every date on the item and what hangs on it. */
async function touchedAt(tx: Tx, date: Date) {
  await tx.update(s.workItems).set({ createdAt: date, updatedAt: date });
  for (const table of [
    s.workItemRevisions,
    s.selfReviews,
    s.checks,
    s.mentorThreads,
    s.mentorMessages,
    s.disputes,
  ]) {
    await tx.update(table).set({ createdAt: date });
  }
}
const setItem = (tx: Tx, f: Seeded, values: Partial<typeof s.workItems.$inferInsert>) =>
  tx.update(s.workItems).set(values).where(eq(s.workItems.id, f.workItem.id));
const readItem = async (tx: Tx, f: Seeded) => {
  const [item] = await tx.select().from(s.workItems).where(eq(s.workItems.id, f.workItem.id));
  if (!item) throw new Error("the item is gone");
  return item;
};
const closed = (closedAt: Date) => ({ status: "closed" as const, closedAt });
const dump = async (tx: Tx) => {
  const rows: Record<string, unknown> = {};
  for (const table of [...new Set(s.WORK_TEXT_COLUMNS.map((c) => c.table)), s.workItems]) {
    rows[getTableName(table)] = await tx.execute(
      sql`select t::text, xmin::text, ctid::text from ${table} t order by 1`,
    );
  }
  return rows;
};

describe("an item closed more than 90 days ago", () => {
  it("leaves its words in no column of any table", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await writePhrase(tx);
      await setItem(tx, f, closed(daysAgo(91)));
      expect(await tablesContaining(tx, PHRASE)).toEqual(
        s.WORK_TEXT_COLUMNS.map((c) => `public.${getTableName(c.table)}`).sort(),
      );
      expect(await run(tx)).toEqual({ closed: 0, cleared: 1 });
      expect(await tablesContaining(tx, PHRASE)).toEqual([]);
      expect((await readItem(tx, f)).textClearedAt).toEqual(NOW);
    }));

  it("keeps the evidence, opportunities, rules and outcomes", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await setItem(tx, f, closed(daysAgo(91)));
      const kept = [
        s.evidenceEvents,
        s.opportunities,
        s.checks,
        s.mentorThreads,
        s.skillSnapshots,
        s.readinessReports,
        s.ruleVersions,
      ];
      const read = async () => {
        const rows = [];
        for (const table of kept) rows.push(await tx.select().from(table));
        return rows;
      };
      const before = await read();
      await run(tx);
      expect(await read()).toEqual(before);
      const [finding] = await tx.select().from(s.findings);
      expect(finding).toEqual({ ...f.finding, quote: null });
      const [disputed] = await tx.select().from(s.disputes);
      expect(disputed).toMatchObject({ findingId: f.finding.id, status: "open", reason: null });
    }));

  it("keeps a report of a missed problem without its note, and the fictional example", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await setItem(tx, f, closed(daysAgo(91)));
      await run(tx);
      expect(await tx.select().from(s.missedProblems)).toEqual([{ ...f.missed, note: null }]);
      expect(await tx.select().from(s.checkerExamples)).toEqual([f.checkerExample]);
    }));

  it("is no longer a shared example, while others stay", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const examples = () => tx.select().from(s.sharedExamples);
      await setItem(tx, f, closed(daysAgo(90)));
      await run(tx);
      expect(await examples()).toHaveLength(1);
      await setItem(tx, f, closed(daysAgo(91)));
      await run(tx);
      expect(await examples()).toEqual([]);
    }));

  it("shows an admin the disputed finding without its words", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await setItem(tx, f, closed(daysAgo(91)));
      await run(tx);
      await as(tx, { userId: f.people.admin, organizationId: f.org.id }, async () => {
        expect(await tx.select().from(s.findings)).toMatchObject([{ quote: null }]);
        expect(await tx.select().from(s.workItemRevisions)).toMatchObject([{ content: null }]);
        expect(await tx.select().from(s.disputes)).toMatchObject([{ reason: null }]);
      });
    }));

  it("is not changed by a second run, except for words added since", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await setItem(tx, f, closed(daysAgo(91)));
      await run(tx);
      const after = await dump(tx);
      expect(await run(tx, later(1))).toEqual({ closed: 0, cleared: 0 });
      expect(await dump(tx)).toEqual(after);

      await tx.update(s.mentorMessages).set({ body: PHRASE });
      await run(tx, later(2));
      expect(await tablesContaining(tx, PHRASE)).toEqual([]);
      expect((await readItem(tx, f)).textClearedAt).toEqual(NOW);
    }));
});

describe("the 90-day limit", () => {
  it.each([
    ["exactly 90 days ago", daysAgo(90), false],
    ["a millisecond longer ago", daysAgo(90, 1), true],
    ["yesterday", daysAgo(1), false],
  ])("for text of an item closed %s", (_name, closedAt, cleared) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await writePhrase(tx);
      // Old in every other way: only the closing date counts.
      await touchedAt(tx, daysAgo(400));
      await setItem(tx, f, closed(closedAt));
      expect(await run(tx)).toEqual({ closed: 0, cleared: cleared ? 1 : 0 });
      expect(await tablesContaining(tx, PHRASE)).toHaveLength(
        cleared ? 0 : s.WORK_TEXT_COLUMNS.length,
      );
    }),
  );

  it.each([
    ["draft", "exactly 90 days ago", daysAgo(90), false],
    ["draft", "a millisecond longer ago", daysAgo(90, 1), true],
    ["submitted", "exactly 90 days ago", daysAgo(90), false],
    ["submitted", "a millisecond longer ago", daysAgo(90, 1), true],
  ] as const)("for closing a %s item last touched %s", (status, _name, date, closes) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await touchedAt(tx, date);
      await setItem(tx, f, { status });
      expect(await run(tx)).toEqual({ closed: closes ? 1 : 0, cleared: 0 });
      expect(await readItem(tx, f)).toMatchObject(
        closes ? { status: "closed", closedAt: NOW } : { status, closedAt: null },
      );
    }),
  );
});

describe("an item nobody touches", () => {
  it("isn't kept any longer by a report, which can come from a manager", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await touchedAt(tx, daysAgo(400));
      await tx.update(s.missedProblems).set({ createdAt: daysAgo(10), decidedAt: daysAgo(5) });
      expect(await run(tx)).toEqual({ closed: 1, cleared: 0 });
      expect((await readItem(tx, f)).status).toBe("closed");
    }));

  it("is closed first and loses its text 90 days later", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await touchedAt(tx, daysAgo(400));
      await writePhrase(tx);
      expect(await run(tx)).toEqual({ closed: 1, cleared: 0 });
      expect(await tablesContaining(tx, PHRASE)).toHaveLength(s.WORK_TEXT_COLUMNS.length);
      expect(await run(tx, later(90))).toEqual({ closed: 0, cleared: 0 });
      expect(await run(tx, later(91))).toEqual({ closed: 0, cleared: 1 });
      expect(await tablesContaining(tx, PHRASE)).toEqual([]);
    }));

  const recent = daysAgo(10);
  it.each([
    ["a new revision", (tx: Tx) => tx.update(s.workItemRevisions).set({ createdAt: recent })],
    ["a self-review", (tx: Tx) => tx.update(s.selfReviews).set({ createdAt: recent })],
    ["a check", (tx: Tx) => tx.update(s.checks).set({ createdAt: recent })],
    ["a finished check", (tx: Tx) => tx.update(s.checks).set({ finishedAt: recent })],
    ["a new thread", (tx: Tx) => tx.update(s.mentorThreads).set({ createdAt: recent })],
    ["a coaching message", (tx: Tx) => tx.update(s.mentorMessages).set({ createdAt: recent })],
    ["a dispute", (tx: Tx) => tx.update(s.disputes).set({ createdAt: recent })],
    ["a decision", (tx: Tx) => tx.update(s.disputes).set({ decidedAt: recent })],
  ])("is not one with %s", (_name, touch) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      await touchedAt(tx, daysAgo(400));
      await touch(tx);
      expect(await run(tx)).toEqual({ closed: 0, cleared: 0 });
      expect((await readItem(tx, f)).status).toBe("draft");
    }),
  );
});

describe("several organizations", () => {
  it("are all handled, each item by its own dates", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await setItem(tx, f, closed(daysAgo(10)));
      const organizationId = f.otherOrg.id;
      const [client] = await tx
        .insert(s.clients)
        .values({ organizationId, code: "X", name: "X" })
        .returning();
      const [engagement] = await tx
        .insert(s.engagements)
        .values({ organizationId, clientId: client?.id ?? "", code: "X", periodEnd: "2026-12-31" })
        .returning();
      const owner = { organizationId, juniorId: f.people.outsider };
      const [other] = await tx
        .insert(s.workItems)
        .values({
          ...owner,
          engagementId: engagement?.id ?? "",
          type: "email",
          ...closed(daysAgo(91)),
        })
        .returning();
      await tx
        .insert(s.workItemRevisions)
        .values({ ...owner, workItemId: other?.id ?? "", number: 1, content: { body: PHRASE } });

      expect(await run(tx)).toEqual({ closed: 0, cleared: 1 });
      expect(await tablesContaining(tx, PHRASE)).toEqual([]);
      expect(await tablesContaining(tx, "secret draft")).toEqual(["public.work_item_revisions"]);
    }));
});

describe("the job's access", () => {
  it("covers one organization at a time, and with none only the list of organizations", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const rows = (organizationId: string | null) =>
        as(tx, {}, () => asSystem(tx, organizationId, (job) => job.select().from(s.workItems)));
      expect(await rows(f.org.id)).toHaveLength(1);
      expect(await rows(f.otherOrg.id)).toEqual([]);
      expect(await rows(null)).toEqual([]);
    }));

  it("doesn't stay on the connection for the next person's request", async () => {
    const one = createDatabase(testDatabaseUrl, { maxConnections: 1 });
    try {
      const isSystem = sql`select app_is_system() as system`;
      const id = "00000000-0000-4000-8000-000000000000";
      const nobody = {
        user: { id, name: "", email: "" },
        organization: { id, name: "" },
        role: "admin" as const,
      };
      expect(await asSystem(one.db, id, (tx) => tx.execute(isSystem))).toMatchObject([
        { system: true },
      ]);
      expect(await asPerson(one.db, nobody, (tx) => tx.execute(isSystem))).toMatchObject([
        { system: false },
      ]);
    } finally {
      await one.close();
    }
  });

  it("is not open to a signed-in person: they can't close or clear someone else's work", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      for (const who of ["otherJunior", "manager", "admin", "outsider"] as const) {
        await as(tx, { userId: f.people[who], organizationId: f.org.id }, async () => {
          expect(
            await tx.update(s.workItemRevisions).set({ content: null }).returning(),
            who,
          ).toEqual([]);
          expect(await tx.update(s.workItems).set({ status: "closed" }).returning(), who).toEqual(
            [],
          );
        });
      }
    }));
});
