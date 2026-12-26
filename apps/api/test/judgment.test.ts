/**
 * The numbers about reviewing AI drafts (M15.3): what counts, how whole reviews of the real
 * drafts come out, and that nobody but the junior gets any of it. The arithmetic is tested in
 * packages/core, and that the database gives nobody else a review in
 * db/row-level-security.test.ts.
 */
import { type JudgmentNumbers, lastFinishedMonth, type Spotting } from "@groundwork/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as s from "../src/db/schema.js";
import { type Place, readPlace } from "../src/draft-reviews/places.js";
import type { ReviewView } from "../src/draft-reviews/view.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { answerOf, draftOf, exerciseIds } from "../src/exercises/exercises.js";
import type { ExerciseWork } from "../src/exercises/plant.js";
import { playbook } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("reviewing-numbers");
const { db } = firm.owner;
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

type Numbers = JudgmentNumbers & { spotting: Spotting | null };
type Certainty = "not_sure" | "fairly_sure" | "very_sure";
type Marked = { place: Place; certainty?: Certainty };

const judgment = async (who: Who = "junior") => {
  const res = await firm.call(who, "GET", "/me/judgment");
  expect(res.status).toBe(200);
  return (await res.json()) as Numbers;
};
const step = async (method: string, path: string, body?: unknown, who: Who = "junior") => {
  const res = await firm.call(who, method, path, body);
  const text = await res.text();
  expect(res.status, text).toBeLessThan(300);
  return JSON.parse(text) as ReviewView;
};
const workOf = (id: string): ExerciseWork => {
  const draft = draftOf(id);
  if (!draft) throw new Error(`no ${id}`);
  return draft.work;
};

/** Reviews a draft through the API. The marks are stored directly: there can be hundreds. */
async function review(id: string, marks: Marked[] = [], who: Who = "junior") {
  const { id: reviewId } = await step("POST", `/exercises/${id}/reviews`, undefined, who);
  const own = { organizationId: firm.organizationId, juniorId: firm.ids[who], reviewId };
  const rows = marks.map(({ place, certainty = "fairly_sure" as const }) => {
    const found = readPlace(place, workOf(id));
    if (!found) throw new Error(`${id} has no ${JSON.stringify(place)}`);
    return { ...own, ...found, certainty, reason: "This looks wrong." };
  });
  if (rows.length > 0) await db.insert(s.draftReviewMarks).values(rows);
  return step("POST", `/draft-reviews/${reviewId}/finish`, { decision: "fix" }, who);
}

/** Where each planted problem is: what somebody marks who sees them all. */
const plantedPlaces = (id: string): Place[] =>
  (answerOf(id)?.reveal() ?? []).flatMap(({ places: [place] }) => {
    if (!place) return [];
    const { location, span } = place;
    if (span && "cells" in span) return [{ span: { cells: span.cells.slice(0, 1) } }];
    return [{ location, span: span ?? null } as Place];
  });

/** Every line of an email and every row of a sheet, and whatever could be missing. */
function everyPlace(id: string): Place[] {
  const work = workOf(id);
  if (work.type === "email") {
    const { subject, body } = work.content;
    return [
      { location: "email.subject", span: { start: 0, end: subject.length } },
      ...[...body.matchAll(/[^\n]+/g)].map(({ index, 0: line }) => ({
        ...{ location: "email.body" as const, span: { start: index, end: index + line.length } },
      })),
      ...(["email.body", "email.footer", "email.attachments"] as const).map((location) => ({
        ...{ location, span: null },
      })),
    ];
  }
  const rows = Array.from({ length: 60 }, (_, i): Place[] => {
    const wide: Place = { span: { cells: [..."ABCDEF"].map((column) => `${column}${i + 1}`) } };
    const narrow: Place = { span: { cells: [`A${i + 1}`, `B${i + 1}`] } };
    const single: Place = { span: { cells: [`A${i + 1}`] } };
    const [first] = [wide, narrow, single].filter((place) => readPlace(place, work));
    return first ? [first] : [];
  });
  return [
    ...rows.flat(),
    ...(["wp.lines", "wp.legend"] as const).map((location) => ({ location, span: null })),
  ];
}

const ids = new Map<string, { ruleId: string; skillId: string; ruleVersionId: string }>();
type Event = typeof s.evidenceEvents.$inferInsert;
const wrote = (rule: string, count: number, over: Partial<Event> = {}) => {
  const found = ids.get(rule);
  if (!found) throw new Error(`no ${rule}`);
  return db.insert(s.evidenceEvents).values(
    Array.from({ length: count }, () => ({
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, ...found },
      ...{ kind: "first_draft" as const, result: "correct" as const, occurredAt: daysAgo(10) },
      ...over,
    })),
  );
};

beforeAll(async () => {
  await firm.setUp();
  // A firm that uses every rule, so that every draft is offered.
  const rules = playbook.rules.map((rule) => ({ ...rule, enabled: true }));
  await loadPlaybook(db, firm.organizationId, { ...playbook, rules });
  for (const { key, ...rest } of await db
    .select({
      key: s.rules.key,
      ruleId: s.rules.id,
      skillId: s.ruleVersions.skillId,
      ruleVersionId: s.ruleVersions.id,
    })
    .from(s.rules)
    .innerJoin(s.ruleVersions, eq(s.ruleVersions.ruleId, s.rules.id))
    .where(eq(s.rules.organizationId, firm.organizationId))) {
    ids.set(key, rest);
  }
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  const inFirm = firm.organizationId;
  await db.delete(s.draftReviews).where(eq(s.draftReviews.organizationId, inFirm));
  await db.delete(s.evidenceEvents).where(eq(s.evidenceEvents.organizationId, inFirm));
  await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.organizationId, inFirm));
});

const NONE = { count: 0, of: 0, rate: null, range: null };

describe("what counts", () => {
  it("is nothing at first", async () => {
    expect(await judgment()).toEqual({
      ...{ drafts: 0, found: NONE, falseAlarms: NONE, tellsApart: null, spotting: null },
      certainty: { sure: NONE, lessSure: NONE, sureIsRight: null },
    });
  });

  it("is a finished review, not an open one", async () => {
    await step("POST", "/exercises/XE01/reviews");
    expect((await judgment()).drafts).toBe(0);
  });

  it("is only the first review of a draft: after it the answer is known", async () => {
    await review("XE07");
    const first = await judgment();
    expect(first).toMatchObject({ drafts: 1, found: { count: 0, of: 1 } });
    // Now they find it, very sure.
    const again = plantedPlaces("XE07").map((place) => ({
      place,
      certainty: "very_sure" as const,
    }));
    expect((await review("XE07", again)).result?.problems[0]?.caught).toBe(true);
    expect(await judgment()).toEqual(first);
  });

  it("stays the first review when the draft is edited later", async () => {
    await review("XE07");
    const first = await judgment();
    await db.update(s.draftReviews).set({ draftVersion: "an earlier text" });
    await review(
      "XE07",
      plantedPlaces("XE07").map((place) => ({ place })),
    );
    expect(await judgment()).toEqual(first);
  });

  it("doesn't change with the hints taken afterwards", async () => {
    const done = await review("XE07");
    const first = await judgment();
    const path = `/draft-reviews/${done.id}/problems/${done.result?.problems[0]?.id}/level`;
    for (const level of [1, 2, 3]) await step("PUT", path, { level });
    expect(await judgment()).toEqual(first);
  });

  it("is the junior's own", async () => {
    await review("XE07", [], "otherJunior");
    expect((await judgment()).drafts).toBe(0);
    expect((await judgment("otherJunior")).drafts).toBe(1);
  });
});

describe("reviewers of all the real drafts", () => {
  const problems = exerciseIds().flatMap(plantedPlaces).length;

  it("who find every problem and nothing else score well", async () => {
    for (const id of exerciseIds()) {
      await review(
        id,
        plantedPlaces(id).map((place) => ({ place, certainty: "very_sure" })),
      );
    }
    const { drafts, found, falseAlarms, tellsApart, certainty } = await judgment();
    expect(drafts).toBe(exerciseIds().length);
    expect(found).toMatchObject({ count: problems, of: problems, rate: 1 });
    expect(falseAlarms).toMatchObject({ count: 0, of: drafts, rate: 0 });
    expect(certainty.sure.rate).toBe(1);
    expect(tellsApart).toBe(true);
  });

  it("who flag everything score badly", async () => {
    for (const id of exerciseIds()) {
      await review(
        id,
        everyPlace(id).map((place) => ({ place, certainty: "very_sure" })),
      );
    }
    const { drafts, found, falseAlarms, tellsApart, certainty } = await judgment();
    expect(found.rate).toBeGreaterThan(0.9);
    expect(falseAlarms).toMatchObject({ count: drafts, rate: 1 });
    expect(certainty.sure.rate).toBeLessThan(0.2);
    expect(tellsApart).toBe(false);
  });

  it("who flag nothing score badly", async () => {
    for (const id of exerciseIds()) await review(id);
    const { found, falseAlarms, tellsApart } = await judgment();
    expect(found).toMatchObject({ count: 0, of: problems, rate: 0 });
    expect(falseAlarms).toMatchObject({ count: 0, rate: 0 });
    expect(tellsApart).toBe(false);
  });
});

describe("following a rule and spotting it", () => {
  /** Five planted problems, each with another rule. XE07's is the only one found. */
  const five = ["XE01", "XE05", "XE07", "XE09", "XE11"];
  const reviewFive = async () => {
    for (const id of five) {
      await review(id, id === "XE07" ? plantedPlaces(id).map((place) => ({ place })) : []);
    }
  };
  const rulesOf = (id: string) => (answerOf(id)?.reveal() ?? []).map(({ rule }) => rule);

  it("reads the junior's own scored first drafts of the last 90 days", async () => {
    await reviewFive();
    expect((await judgment()).spotting).toBeNull();
    const [last, ...others] = five.flatMap(rulesOf);
    for (const rule of others) await wrote(rule, 5);
    // None of these is evidence that they follow the last rule.
    const rule = last ?? "";
    await wrote(rule, 9, { status: "not_scored" });
    await wrote(rule, 9, { kind: "practice" });
    await wrote(rule, 9, { occurredAt: daysAgo(100) });
    await wrote(rule, 9, { juniorId: firm.ids.otherJunior });
    expect((await judgment()).spotting).toBeNull();
    await wrote(rule, 5);
    const { spotting } = await judgment();
    expect(spotting).toMatchObject({ rules: 5, count: 1, of: 5, rate: 0.2 });
    // Which rules isn't said: a missed problem doesn't tell that before its last hint.
    expect(JSON.stringify(spotting)).not.toMatch(/COMM|WP-/);
    // Breaking a rule in their own work isn't following it.
    await wrote(rule, 1, { result: "error" });
    expect((await judgment()).spotting).toBeNull();
  });

  it("changes nothing on the junior's progress page", async () => {
    await wrote("COMM-DIS-02", 6);
    const progress = async () => (await firm.call("junior", "GET", "/me/progress")).text();
    const before = await progress();
    await reviewFive();
    expect(await progress()).toEqual(before);
  });
});

describe("nobody else", () => {
  const asManager = (path: string): [Who, string] => ["manager", path];
  const asAdmin = (path: string): [Who, string] => ["admin", path];

  it.each(["manager", "otherManager", "admin", "outsider"] as const)("gets it: %s", async (who) => {
    const res = await firm.call(who, "GET", "/me/judgment");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "forbidden" } });
  });

  it("sees a trace of it: not in an answer, a snapshot or a report", async () => {
    const LAST = lastFinishedMonth(new Date());
    const inLast = new Date(`${LAST}-15T12:00:00Z`);
    await wrote("COMM-DIS-02", 9, { occurredAt: inLast });
    const { junior } = firm.ids;
    const read = async () => {
      await db.delete(s.skillSnapshots).where(eq(s.skillSnapshots.juniorId, junior));
      await db.delete(s.readinessReports).where(eq(s.readinessReports.juniorId, junior));
      await runSnapshots(firm.main.db, new Date(), undefined, firm.organizationId);
      const period = { from: LAST, to: LAST };
      const made = await firm.call("manager", "POST", `/team/juniors/${junior}/reports`, period);
      expect(made.status).toBe(201);
      const report = (await made.json()) as { id: string };
      const own = `/team/juniors/${junior}`;
      const asked: [Who, string][] = [
        ...["/team/juniors", "/team/overview", own, `${own}/months`].map(asManager),
        ...[`/reports/${report.id}`, "/playbook/hard-for-everyone"].map(asManager),
        ...["/admin/users", "/admin/rules/health", "/admin/disputes"].map(asAdmin),
        // What the junior sees of the manager's page is the same answer.
        ["junior", "/me/manager-view"],
      ];
      const answers = [];
      for (const [who, path] of asked) {
        const res = await firm.call(who, "GET", path);
        expect(res.status, path).toBe(200);
        // A new report has a new id and time.
        const text = (await res.text()).replaceAll(report.id, "report");
        answers.push(text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "moment"));
      }
      return answers;
    };
    const without = await read();
    for (const id of exerciseIds())
      await review(
        id,
        everyPlace(id)
          .slice(0, 2)
          .map((place) => ({ place })),
      );
    expect((await judgment()).falseAlarms.rate).toBeGreaterThan(0.5);
    const after = await read();
    expect(after).toEqual(without);
    expect(after.join("\n")).not.toMatch(/judg|tellsApart|spotting|XE0/i);
  });
});
