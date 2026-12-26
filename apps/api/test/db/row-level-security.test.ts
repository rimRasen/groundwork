/** Who can read and write what, proven against PostgreSQL itself as the app role (D-013). */
import { OUR_SETTINGS } from "@groundwork/core";
import { eq, getTableColumns, getTableName, is, sql } from "drizzle-orm";
import { type PgColumn, PgTable } from "drizzle-orm/pg-core";
import { afterAll, describe, expect, it } from "vitest";
import * as s from "../../src/db/schema.js";
import {
  as,
  dispute,
  inRollback,
  ownerDb,
  refused,
  type Seeded,
  seed,
  type Tx,
} from "./fixture.js";

afterAll(() => ownerDb.close());

const count = async (tx: Tx, table: PgTable) => (await tx.select().from(table)).length;
const DRAFT_REVIEWS: PgTable[] = [s.draftReviews, s.draftReviewMarks, s.draftReviewProblems];
const JUNIOR_ONLY: PgTable[] = [
  ...DRAFT_REVIEWS,
  s.workItems,
  s.workItemRevisions,
  s.selfReviews,
  s.lessHelp,
  s.checks,
  s.opportunities,
  s.findings,
  s.mentorThreads,
  s.mentorMessages,
  s.evidenceEvents,
  s.disputes,
  s.sharedExamples,
  s.missedProblems,
];
const SHARED_WITH_MANAGER: PgTable[] = [
  ...[s.skillSnapshots, s.readinessReports, s.numberQuestions, s.deletedDrafts],
];

const visible = async (tx: Tx, f: Seeded, userId: string, tables: PgTable[]) => {
  const seen: Record<string, number> = {};
  await as(tx, { userId, organizationId: f.org.id }, async () => {
    for (const table of tables) seen[getTableName(table)] = await count(tx, table);
  });
  return seen;
};
const expectAll = (seen: Record<string, number>, visibleRows: boolean) => {
  for (const [table, rows] of Object.entries(seen)) {
    if (visibleRows) expect(rows, table).toBeGreaterThan(0);
    else expect(rows, table).toBe(0);
  }
};

describe("every table", () => {
  it("has row-level security, and an organization unless it is one or belongs to a person", async () => {
    const rows = await ownerDb.sql<{ name: string; rls: boolean; org: boolean }[]>`
      select c.relname as name, c.relrowsecurity as rls,
        exists (select 1 from pg_attribute a where a.attrelid = c.oid
          and a.attname = 'organization_id' and a.attnotnull) as org
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`;
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => !r.rls).map((r) => r.name)).toEqual([]);
    expect(
      rows
        .filter((r) => !r.org)
        .map((r) => r.name)
        .sort(),
    ).toEqual(["accounts", "organizations", "sessions", "users", "verifications"]);
  });
});

describe("a junior's own work", () => {
  it("is visible to the junior", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      expectAll(
        await visible(tx, f, f.people.junior, [
          ...[...JUNIOR_ONLY, s.skillSnapshots, s.viewLog, s.numberQuestions, s.deletedDrafts],
        ]),
        true,
      );
    }));

  it.each(["manager", "otherManager", "otherJunior"] as const)("is invisible to the %s", (who) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      expectAll(await visible(tx, f, f.people[who], JUNIOR_ONLY), false);
    }),
  );

  it("is invisible to an admin, except reports and what a dispute asks them to look at", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      expectAll(await visible(tx, f, f.people.admin, [s.missedProblems]), true);
      const hidden = JUNIOR_ONLY.filter((table) => table !== s.missedProblems);
      expectAll(await visible(tx, f, f.people.admin, hidden), false);
      await dispute(tx, f);
      const disputed: PgTable[] = [s.disputes, s.findings, s.workItemRevisions];
      expectAll(await visible(tx, f, f.people.admin, disputed), true);
      expectAll(
        await visible(
          tx,
          f,
          f.people.admin,
          hidden.filter((t) => !disputed.includes(t)),
        ),
        false,
      );
    }));
});

describe("the functions about disputes", () => {
  type Asked = { finding: boolean; revision: boolean; work: number; rules: number };
  /** What this person learns from them about the junior's disputed finding. */
  const ask = async (
    tx: Tx,
    f: Seeded & { disputeId: string },
    userId: string,
    organizationId = f.org.id,
  ) =>
    as(tx, { userId, organizationId }, async () => {
      const [row] = await tx.execute<Asked>(sql`select
        app_finding_disputed(${f.finding.id}) as finding,
        app_revision_disputed(${f.revision.id}) as revision,
        (select count(*)::int from disputes d, app_disputed_work(d.id)) +
          (select count(*)::int from app_disputed_work(${f.disputeId})) as work,
        (select count(*)::int from app_rule_health()) as rules`);
      return row;
    });
  const NOTHING = { finding: false, revision: false, work: 0, rules: 0 };
  const seeded = async (tx: Tx) => {
    const f = await seed(tx);
    await dispute(tx, f);
    const [row] = await tx.select().from(s.disputes).where(eq(s.disputes.findingId, f.finding.id));
    return { ...f, disputeId: row?.id as string };
  };

  it("answer an admin of the firm", () =>
    inRollback(async (tx) => {
      const f = await seeded(tx);
      expect(await ask(tx, f, f.people.admin)).toEqual({
        ...{ finding: true, revision: true, work: 2, rules: 1 },
      });
    }));

  it.each(["junior", "otherJunior", "manager", "otherManager", "outsider"] as const)(
    "tell the %s nothing",
    (who) =>
      inRollback(async (tx) => {
        const f = await seeded(tx);
        expect(await ask(tx, f, f.people[who])).toEqual(NOTHING);
        // An admin of another firm, in their own.
        const own = await ask(tx, f, f.people.outsider, f.otherOrg.id);
        expect(own).toEqual(NOTHING);
      }),
  );
});

describe("a report of a missed problem", () => {
  type Who = keyof Seeded["people"];
  /** What the database says when this person reports something about the seeded check. */
  const report = (tx: Tx, f: Seeded, who: Who, over: object = {}) =>
    refused(tx, { userId: f.people[who], organizationId: f.org.id }, (inner) =>
      inner.insert(s.missedProblems).values({
        ...{ organizationId: f.org.id, juniorId: f.people.junior, checkId: f.check.id },
        ...{ reportedBy: f.people[who], note: "x", ...over },
      }),
    );
  const NO = /row-level security/;
  const done = (tx: Tx) => tx.update(s.checks).set({ status: "done" });
  const submitted = (tx: Tx) => tx.update(s.workItems).set({ submittedAt: new Date() });

  it("can be added by the junior once the check is done, and as themselves only", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      expect(await report(tx, f, "junior")).toMatch(NO);
      await done(tx);
      expect(await report(tx, f, "junior")).toBe(undefined);
      expect(await report(tx, f, "junior", { reportedBy: f.people.manager })).toMatch(NO);
      const decided = { status: "rejected", decidedAt: new Date() };
      expect(await report(tx, f, "junior", decided)).toMatch(NO);
      await tx.update(s.workItemRevisions).set({ content: null });
      expect(await report(tx, f, "junior")).toMatch(NO);
    }));

  it("can be added by their manager for shared, submitted work only", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await done(tx);
      expect(await report(tx, f, "manager")).toMatch(NO);
      await submitted(tx);
      expect(await report(tx, f, "manager")).toBe(undefined);
      await tx.delete(s.sharedExamples);
      expect(await report(tx, f, "manager")).toMatch(NO);
    }));

  it.each(["otherJunior", "otherManager", "admin", "outsider"] as const)(
    "can't be added by the %s, not even in their own name",
    (who) =>
      inRollback(async (tx) => {
        const f = await seed(tx);
        await done(tx);
        await submitted(tx);
        expect(await report(tx, f, who)).toMatch(NO);
        expect(await report(tx, f, who, { juniorId: f.people[who] })).toMatch(NO);
      }),
  );

  it("can be changed or deleted by nobody, and says nothing to the manager who wrote it", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      for (const who of ["junior", "manager", "admin"] as const) {
        await as(tx, { userId: f.people[who], organizationId: f.org.id }, async () => {
          expect(await tx.select().from(s.missedProblems)).toHaveLength(who === "manager" ? 0 : 1);
          expect(await tx.update(s.missedProblems).set({ note: "x" }).returning()).toEqual([]);
          expect(await tx.delete(s.missedProblems).returning()).toEqual([]);
          expect(await tx.select().from(s.checkerExamples)).toHaveLength(who === "admin" ? 1 : 0);
          expect(await tx.delete(s.checkerExamples).returning()).toEqual([]);
        });
      }
    }));

  it("opens the work to an admin of the firm, and the check to the manager it is shared with", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await done(tx);
      const [example] = await tx.select().from(s.sharedExamples);
      const ask = (who: Who, organizationId = f.org.id) =>
        as(tx, { userId: f.people[who], organizationId }, async () => {
          const [row] = await tx.execute<{ work: number; shared: number }>(sql`select
            (select count(*)::int from app_missed_work(${f.missed.id})) as work,
            (select count(*)::int from app_shared_check(${example?.id})) as shared`);
          return row;
        });
      expect(await ask("admin")).toEqual({ work: 1, shared: 0 });
      expect(await ask("manager")).toEqual({ work: 0, shared: 1 });
      for (const who of ["junior", "otherJunior", "otherManager", "outsider"] as const) {
        expect(await ask(who), who).toEqual({ work: 0, shared: 0 });
      }
      expect(await ask("outsider", f.otherOrg.id)).toEqual({ work: 0, shared: 0 });
    }));
});

describe("a conversation with the mentor", () => {
  const others = ["manager", "otherManager", "otherJunior", "admin", "outsider"] as const;

  it.each(others)("can't be read, changed, deleted or added to by the %s", (who) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      // A dispute opens the finding to an admin, never the conversation.
      await dispute(tx, f);
      const actor = { userId: f.people[who], organizationId: f.org.id };
      await as(tx, actor, async () => {
        for (const table of [s.mentorThreads, s.mentorMessages]) {
          expect(await tx.select().from(table)).toEqual([]);
          expect(await tx.delete(table).returning()).toEqual([]);
        }
        expect(await tx.update(s.mentorThreads).set({ level: 3 }).returning()).toEqual([]);
        expect(await tx.update(s.mentorMessages).set({ body: "x" }).returning()).toEqual([]);
      });
      const added = await refused(tx, actor, (inner) =>
        inner.insert(s.mentorMessages).values({
          organizationId: f.org.id,
          juniorId: f.people.junior,
          threadId: f.thread.id,
          author: "mentor",
          level: 0,
          source: "template",
          body: "x",
        }),
      );
      expect(added).toMatch(/row-level security/);
    }),
  );

  it("exists once per rule and work item", () =>
    inRollback(async (tx) => {
      const { thread } = await seed(tx);
      const { organizationId, juniorId, workItemId, ruleId, ruleVersionId } = thread;
      const again = { organizationId, juniorId, workItemId, ruleId, ruleVersionId };
      await expect(
        tx.transaction((inner) => inner.insert(s.mentorThreads).values(again)),
      ).rejects.toThrow();
    }));
});

describe("a review of an AI draft", () => {
  type Mark = typeof s.draftReviewMarks.$inferInsert;
  /** A second attempt, still open. */
  const openReview = async (tx: Tx, f: Seeded) => {
    const { organizationId, juniorId } = f.draftReview;
    const [review] = await tx
      .insert(s.draftReviews)
      .values({ ...f.draftReview, id: undefined, attempt: 2, decision: null, finishedAt: null })
      .returning();
    if (!review) throw new Error("no review");
    const mark: Mark = {
      ...{ organizationId, juniorId, reviewId: review.id },
      ...{ location: "email.body", reason: "x", certainty: "not_sure" },
    };
    return { review, mark };
  };
  const others = [
    ...(["manager", "former manager", "otherManager"] as const),
    ...(["admin", "otherJunior", "outsider"] as const),
  ];

  it.each(others)("can't be read, changed, deleted or added to by the %s", (who) =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const { mark } = await openReview(tx, f);
      if (who === "former manager") await tx.delete(s.managerAssignments);
      const userId = f.people[who === "former manager" ? "manager" : who];
      for (const organizationId of [f.org.id, f.otherOrg.id]) {
        const actor = { userId, organizationId };
        await as(tx, actor, async () => {
          for (const table of DRAFT_REVIEWS) {
            expect(await tx.select().from(table), getTableName(table)).toEqual([]);
            expect(await tx.delete(table).returning(), getTableName(table)).toEqual([]);
          }
          expect(await tx.update(s.draftReviews).set({ attempt: 9 }).returning()).toEqual([]);
          expect(await tx.update(s.draftReviewMarks).set({ reason: "y" }).returning()).toEqual([]);
          expect(await tx.update(s.draftReviewProblems).set({ level: 3 }).returning()).toEqual([]);
        });
        // For the junior, and as their own row in the junior's review.
        for (const juniorId of [f.people.junior, userId]) {
          const row = { ...mark, organizationId, juniorId };
          const add = (inner: Tx) => inner.insert(s.draftReviewMarks).values(row);
          expect(await refused(tx, actor, add)).toMatch(/row-level security/);
        }
      }
    }),
  );

  it("can't be read by a background job, so it can't get into anyone's numbers", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await as(tx, { organizationId: f.org.id, actor: "system" }, async () => {
        for (const table of DRAFT_REVIEWS) expect(await count(tx, table)).toBe(0);
        expect(await count(tx, s.evidenceEvents)).toBeGreaterThan(0);
      });
    }));

  it("can be changed by the junior while it is open", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const { review, mark } = await openReview(tx, f);
      await as(tx, { userId: f.people.junior, organizationId: f.org.id }, async () => {
        await tx.insert(s.draftReviewMarks).values(mark);
        const mine = eq(s.draftReviewMarks.reviewId, review.id);
        const changes = { reason: "y" };
        expect(
          await tx.update(s.draftReviewMarks).set(changes).where(mine).returning(),
        ).toHaveLength(1);
        expect(await tx.delete(s.draftReviewMarks).where(mine).returning()).toHaveLength(1);
        const one = eq(s.draftReviews.id, review.id);
        expect(await tx.delete(s.draftReviews).where(one).returning()).toHaveLength(1);
      });
    }));

  it("can't be changed once it is finished, not even by the junior", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const junior = { userId: f.people.junior, organizationId: f.org.id };
      const before = await visibleRows(tx, junior);
      await as(tx, junior, async () => {
        const again = { decision: null, finishedAt: null };
        expect(await tx.update(s.draftReviews).set(again).returning()).toEqual([]);
        expect(await tx.delete(s.draftReviews).returning()).toEqual([]);
        expect(await tx.update(s.draftReviewMarks).set({ reason: "y" }).returning()).toEqual([]);
        expect(await tx.delete(s.draftReviewMarks).returning()).toEqual([]);
        expect(await tx.delete(s.draftReviewProblems).returning()).toEqual([]);
      });
      const { organizationId, juniorId, id: reviewId } = f.draftReview;
      const mine = { organizationId, juniorId, reviewId };
      const mark: Mark = { ...mine, location: "email.footer", reason: "x", certainty: "not_sure" };
      expect(
        await refused(tx, junior, (inner) => inner.insert(s.draftReviewMarks).values(mark)),
      ).toMatch(/row-level security/);
      expect(
        await refused(tx, junior, (inner) =>
          inner.insert(s.draftReviewProblems).values({ ...mine, rule: "X", caught: true }),
        ),
      ).toMatch(/row-level security/);
      const finished = { ...f.draftReview, id: undefined, attempt: 3 };
      expect(
        await refused(tx, junior, (inner) =>
          inner
            .insert(s.draftReviews)
            .values({ ...finished, decision: "fix", finishedAt: new Date() }),
        ),
      ).toMatch(/row-level security/);
      expect(await visibleRows(tx, junior)).toEqual(before);
    }));

  it("lets only the hint level of a missed problem go up", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const junior = { userId: f.people.junior, organizationId: f.org.id };
      type Change = Partial<typeof s.draftReviewProblems.$inferInsert>;
      const change = (values: Change) => (inner: Tx) =>
        inner.update(s.draftReviewProblems).set(values);
      expect(await refused(tx, junior, change({ level: 2 }))).toBeUndefined();
      for (const values of [
        { level: 1 },
        { level: 2 },
        { level: null, caught: true },
        { level: 3, rule: "COMM-DIS-01" },
      ]) {
        expect(await refused(tx, junior, change(values)), JSON.stringify(values)).toMatch(
          /only the hint level/,
        );
      }
    }));

  const visibleRows = (tx: Tx, actor: { userId: string; organizationId: string }) =>
    as(tx, actor, async () => {
      const rows = [];
      for (const table of DRAFT_REVIEWS) rows.push(await tx.select().from(table));
      return rows;
    });
});

describe("what managers see", () => {
  it("shows progression of assigned juniors only", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      expectAll(await visible(tx, f, f.people.manager, SHARED_WITH_MANAGER), true);
      expectAll(await visible(tx, f, f.people.otherManager, SHARED_WITH_MANAGER), false);
      expectAll(await visible(tx, f, f.people.otherJunior, SHARED_WITH_MANAGER), false);
    }));

  it("shows the junior a report once it leaves draft", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      expectAll(await visible(tx, f, f.people.junior, [s.readinessReports]), false);
      await tx.update(s.readinessReports).set({ state: "shared" });
      expectAll(await visible(tx, f, f.people.junior, [s.readinessReports]), true);
    }));

  it("keeps the view log append-only and honest", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const manager = { userId: f.people.manager, organizationId: f.org.id };
      const entry = { organizationId: f.org.id, juniorId: f.people.junior, viewed: "junior_page" };
      await as(tx, manager, () =>
        tx.insert(s.viewLog).values({ ...entry, viewerId: f.people.manager } as never),
      );
      for (const change of [
        (inner: Tx) => inner.update(s.viewLog).set({ viewed: "report" }),
        (inner: Tx) => inner.delete(s.viewLog),
      ]) {
        expect(await refused(tx, manager, change)).toMatch(/permission denied/);
      }
      expect(
        await refused(tx, manager, (inner) =>
          inner.insert(s.viewLog).values({ ...entry, viewerId: f.people.otherManager } as never),
        ),
      ).toMatch(/row-level security/);
    }));
});

describe("a password reset (D-032)", () => {
  type Who = keyof Seeded["people"];
  const by = (f: Seeded, who: Who, organizationId = f.org.id) => ({
    ...{ userId: f.people[who], organizationId },
  });
  /** What the database says when this person records one. */
  const record = (tx: Tx, f: Seeded, who: Who, over: object = {}) =>
    refused(tx, by(f, who), (inner) =>
      inner.insert(s.passwordResets).values({
        ...{ organizationId: f.org.id, userId: f.people.otherJunior, adminId: f.people[who] },
        ...over,
      }),
    );
  const NO = /row-level security/;

  it("is read by the person it happened to, and by nobody else", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const rows = (actor: Parameters<typeof as>[1]) =>
        as(tx, actor, () => count(tx, s.passwordResets));
      expect(await rows(by(f, "junior"))).toBe(1);
      for (const who of ["otherJunior", "manager", "otherManager", "admin", "outsider"] as const)
        expect(await rows(by(f, who)), who).toBe(0);
      expect(await rows(by(f, "outsider", f.otherOrg.id))).toBe(0);
      expect(await rows({ organizationId: f.org.id, actor: "system" })).toBe(0);
    }));

  it("is added by an admin only, in their own name, now, for somebody of their firm", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      expect(await record(tx, f, "admin")).toBe(undefined);
      for (const who of ["junior", "otherJunior", "manager", "outsider"] as const)
        expect(await record(tx, f, who), who).toMatch(NO);
      for (const wrong of [
        { adminId: f.people.manager },
        { adminId: null },
        { userId: f.people.outsider },
        { organizationId: f.otherOrg.id },
        { createdAt: new Date("2026-01-01") },
      ])
        expect(await record(tx, f, "admin", wrong), JSON.stringify(wrong)).toMatch(NO);
    }));

  it("can be changed or deleted by nobody", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      for (const who of ["junior", "manager", "admin"] as const) {
        for (const change of [
          (inner: Tx) => inner.update(s.passwordResets).set({ adminId: null }),
          (inner: Tx) => inner.delete(s.passwordResets),
          (inner: Tx) => inner.execute(sql`truncate password_resets`),
        ])
          expect(await refused(tx, by(f, who), change), who).toMatch(/permission denied/);
      }
    }));
});

describe("the firm's words for its sheets (M17.5)", () => {
  const { words, required, marks } = OUR_SETTINGS;
  const own = (organizationId: string, changedBy: string) => ({
    ...{ organizationId, changedBy, changedAt: new Date(), words, required, marks },
  });

  it("are read by everybody in the firm, and by nobody else", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      for (const who of ["junior", "otherJunior", "manager", "admin"] as const) {
        expectAll(await visible(tx, f, f.people[who], [s.sheetWords]), true);
      }
      expectAll(await visible(tx, f, f.people.outsider, [s.sheetWords]), false);
      await as(tx, { userId: f.people.outsider, organizationId: f.otherOrg.id }, async () => {
        expect(await count(tx, s.sheetWords)).toBe(0);
      });
    }));

  it.each(["junior", "otherJunior", "manager", "otherManager", "outsider"] as const)(
    "can't be changed, deleted or added by the %s",
    (who) =>
      inRollback(async (tx) => {
        const f = await seed(tx);
        const actor = { userId: f.people[who], organizationId: f.org.id };
        await as(tx, actor, async () => {
          const change = { required: [], changedBy: actor.userId };
          expect(await tx.update(s.sheetWords).set(change).returning()).toEqual([]);
          expect(await tx.delete(s.sheetWords).returning()).toEqual([]);
        });
        await tx.delete(s.sheetWords);
        const add = (inner: Tx) => inner.insert(s.sheetWords).values(own(f.org.id, actor.userId));
        expect(await refused(tx, actor, add)).toMatch(/row-level security/);
      }),
  );

  it("are changed by an admin of the firm, in their own name only", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const admin = { userId: f.people.admin, organizationId: f.org.id };
      const change = (changedBy: string) => (inner: Tx) =>
        inner.update(s.sheetWords).set({ required: [], changedBy });
      expect(await refused(tx, admin, change(f.people.admin))).toBeUndefined();
      expect(await refused(tx, admin, change(f.people.junior))).toMatch(/row-level security/);
      const elsewhere = (inner: Tx) =>
        inner.insert(s.sheetWords).values(own(f.otherOrg.id, f.people.admin));
      expect(await refused(tx, admin, elsewhere)).toMatch(/row-level security/);
    }));
});

describe("organizations", () => {
  /** From the schema itself, so a new table can't be forgotten here. */
  const everything = Object.values<unknown>(s).filter(
    (table): table is PgTable => is(table, PgTable) && "organizationId" in getTableColumns(table),
  );

  it("hides every row from another organization, whichever organization id is claimed", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      for (const organizationId of [f.org.id, f.otherOrg.id]) {
        await as(tx, { userId: f.people.outsider, organizationId }, async () => {
          for (const table of everything) {
            const rows = (await tx.select().from(table)) as { organizationId: string }[];
            expect(
              rows.filter((r) => r.organizationId === f.org.id),
              getTableName(table),
            ).toEqual([]);
          }
        });
      }
    }));

  it.each(everything.map((table) => [getTableName(table), table] as const))(
    "lets nobody from another one change or delete a row of %s",
    (name, table) =>
      inRollback(async (tx) => {
        const f = await seed(tx);
        await dispute(tx, f);
        const { organizationId: column } = getTableColumns(table) as Record<string, PgColumn>;
        const rows = async () =>
          (
            await tx
              .select()
              .from(table)
              .where(eq(column as PgColumn, f.org.id))
          )
            .map((row) => JSON.stringify(row))
            .sort();
        const before = await rows();
        expect(before.length).toBeGreaterThan(0);
        // Refused, or it finds no row of theirs: both leave everything as it was.
        for (const organizationId of [f.org.id, f.otherOrg.id]) {
          const outsider = { userId: f.people.outsider, organizationId };
          await refused(tx, outsider, (inner) =>
            inner.execute(
              sql`update ${sql.identifier(name)} set organization_id = ${f.otherOrg.id}`,
            ),
          );
          expect(await rows()).toEqual(before);
        }
        // Last, because it may delete the outsider's own membership.
        for (const organizationId of [f.org.id, f.otherOrg.id]) {
          const outsider = { userId: f.people.outsider, organizationId };
          await refused(tx, outsider, (inner) =>
            inner.execute(sql`delete from ${sql.identifier(name)}`),
          );
          expect(await rows()).toEqual(before);
        }
      }),
  );

  it("shows nothing when no user is set", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await as(tx, { organizationId: f.org.id }, async () => {
        for (const table of [...everything, s.users, s.organizations]) {
          expect(await count(tx, table), getTableName(table)).toBe(0);
        }
      });
    }));
});

describe("writing", () => {
  it("lets only admins change the playbook, and nobody write for someone else", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const organizationId = f.org.id;
      const newRule = (inner: Tx) =>
        inner.insert(s.rules).values({ organizationId, key: "COMM-DIS-02" });
      for (const userId of [f.people.junior, f.people.manager]) {
        expect(await refused(tx, { userId, organizationId }, newRule)).toMatch(/row-level/);
      }
      expect(await refused(tx, { userId: f.people.admin, organizationId }, newRule)).toBe(
        undefined,
      );
      expect(
        await refused(tx, { userId: f.people.otherJunior, organizationId }, (inner) =>
          inner.insert(s.workItems).values({
            organizationId,
            juniorId: f.people.junior,
            engagementId: f.workItem.engagementId,
            type: "email",
          }),
        ),
      ).toMatch(/row-level/);
    }));

  it("lets nobody promote themselves", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await as(tx, { userId: f.people.junior, organizationId: f.org.id }, async () => {
        const changed = await tx.update(s.members).set({ role: "admin" }).returning();
        expect(changed).toEqual([]);
      });
    }));
});

describe("evidence events", () => {
  it("count a first draft once per rule and work item", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await expect(
        tx.transaction((inner) =>
          inner
            .insert(s.evidenceEvents)
            .values({ ...f.event, kind: "first_draft", result: "correct" }),
        ),
      ).rejects.toThrow();
    }));

  it("reject a coaching event with a result, or a first draft with an outcome", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      for (const bad of [
        { kind: "coaching", result: "error" },
        { kind: "first_draft", result: "error", outcome: "revealed" },
      ]) {
        await expect(
          tx.transaction((inner) =>
            inner
              .insert(s.evidenceEvents)
              .values({ ...f.event, workItemId: null, ...bad } as never),
          ),
        ).rejects.toThrow();
      }
    }));
});

describe("an uncertain question closed as fine", () => {
  it("can't become an event, so it counts in no number", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const event = { ...f.event, kind: "coaching" as const, threadId: f.thread.id };
      const add = (outcome: "fine_as_it_is" | "revealed") =>
        tx.transaction((inner) => inner.insert(s.evidenceEvents).values({ ...event, outcome }));
      await expect(add("fine_as_it_is")).rejects.toThrow();
      await add("revealed");
    }));
});

describe("work text", () => {
  it("lists every column that can hold it", async () => {
    // Free-text and JSON columns must be either listed as work text or known not to be.
    const rows = await ownerDb.sql<{ column: string }[]>`
      select table_name || '.' || column_name as column from information_schema.columns
      where table_schema = 'public' and data_type in ('text', 'jsonb')`;
    const listed = s.WORK_TEXT_COLUMNS.map((c) => `${getTableName(c.table)}.${c.name}`);
    const known = new Set([...listed, ...s.NOT_WORK_TEXT]);
    expect(rows.map((r) => r.column).filter((c) => !known.has(c))).toEqual([]);
    expect(listed.filter((c) => !rows.some((r) => r.column === c))).toEqual([]);
  });

  it("is really found by a search of the seeded rows", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      for (const { table, name } of s.WORK_TEXT_COLUMNS) {
        const [row] = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from ${table} where ${sql.identifier(name)}::text like '%secret%'`,
        );
        expect(row?.n, `${getTableName(table)}.${name}`).toBeGreaterThan(0);
      }
    }));
});
