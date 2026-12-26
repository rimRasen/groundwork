/** A junior reviews AI drafts through HTTP (M15.2): what they get when, and what is stored. */
import { readFileSync } from "node:fs";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "../src/db/schema.js";
import type { ReviewView } from "../src/draft-reviews/view.js";
import { answerOf, draftOf, exerciseIds } from "../src/exercises/exercises.js";
import { readExerciseFiles } from "../src/exercises/file.js";
import { playbook } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("draft-reviews");
const { db } = firm.owner;
const standard = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");

// Reviews played through for every draft: slow on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

beforeAll(async () => {
  await firm.setUp();
  // A firm that uses every rule, also those that our own playbook has switched off.
  const rules = playbook.rules.map((rule) => ({ ...rule, enabled: true }));
  await loadPlaybook(
    db,
    firm.organizationId,
    { ...playbook, rules },
    {
      CCS: standard("client-communication-standard.md"),
      WPS: standard("workpaper-standard.md"),
    },
  );
});
afterAll(() => firm.tearDown());
beforeEach(async () => {
  await db.delete(s.draftReviews).where(eq(s.draftReviews.organizationId, firm.organizationId));
});

type Json = Record<string, unknown>;
const call = async (method: string, path: string, body?: unknown, who: Who = "junior") => {
  const res = await firm.call(who, method, path, body);
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as Json };
};
const ok = async (method: string, path: string, body?: unknown) => {
  const { status, text } = await call(method, path, body);
  expect(status, text).toBeLessThan(300);
  return JSON.parse(text) as ReviewView;
};
const refusal = async (...args: Parameters<typeof call>) => {
  const { status, json } = await call(...args);
  return [status, (json.error as Json).code];
};
const start = (id: string) => ok("POST", `/exercises/${id}/reviews`);
const about = { reason: "This looks wrong.", certainty: "fairly_sure" };
const mark = (review: ReviewView, place: unknown, more = {}) =>
  ok("POST", `/draft-reviews/${review.id}/marks`, { place, ...about, ...more });
const finish = (review: ReviewView, decision = "fix") =>
  ok("POST", `/draft-reviews/${review.id}/finish`, { decision });
const hint = (review: ReviewView, problemId: string | undefined, level: number) =>
  ok("PUT", `/draft-reviews/${review.id}/problems/${problemId}/level`, { level });

/** These words in the message of a draft. */
const words = (id: string, text: string) => {
  const work = draftOf(id)?.work;
  if (work?.type !== "email") throw new Error("not an email");
  const start = work.content.body.indexOf(text);
  if (start < 0) throw new Error(`no "${text}" in ${id}`);
  return { location: "email.body", span: { start, end: start + text.length } };
};
const cell = (name: string) => ({ span: { cells: [name] } });
const problemsOf = ({ result }: ReviewView) => result?.problems ?? [];

describe("before a review is finished", () => {
  /** What would tell someone about the answer of this draft. */
  const secrets = (id: string) => {
    const file = readExerciseFiles().find((one) => one.id === id);
    // The list shows the subjects of all of them.
    const titles = exerciseIds().map((one) => draftOf(one)?.work.content);
    const subjects = titles.map((content) => content && "subject" in content && content.subject);
    const shown = JSON.stringify([draftOf(id), subjects]);
    const was = (answerOf(id)?.reveal() ?? []).flatMap(({ changes }) =>
      changes.map((change) => String(change.was)),
    );
    return [
      file?.note ?? "",
      ...(answerOf(id)?.reveal() ?? []).flatMap(({ rule, consequence }) => [rule, consequence]),
      // Only what the draft itself doesn't show.
      ...was.filter(
        (text) => text.length > 3 && !shown.includes(JSON.stringify(text).slice(1, -1)),
      ),
    ].filter(Boolean);
  };

  it("no answer says what is wrong with any draft", async () => {
    for (const id of exerciseIds()) {
      const answers = [await call("GET", "/exercises"), await call("GET", `/exercises/${id}`)];
      answers.push(await call("POST", `/exercises/${id}/reviews`));
      const { id: review } = JSON.parse(answers.at(-1)?.text ?? "") as ReviewView;
      const isEmail = id.startsWith("XE");
      const place = isEmail
        ? { location: "email.footer", span: null }
        : { location: "wp.legend", span: null };
      answers.push(await call("POST", `/draft-reviews/${review}/marks`, { place, ...about }));
      const { marks } = JSON.parse(answers.at(-1)?.text ?? "") as ReviewView;
      const one = `/draft-reviews/${review}/marks/${marks[0]?.id}`;
      answers.push(await call("PUT", one, { ...about, certainty: "very_sure" }));
      answers.push(await call("GET", `/exercises/${id}`));
      answers.push(await call("DELETE", one));
      const all = answers.map(({ text }) => text).join("\n");
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 201, 201, 200, 200, 200]);
      for (const secret of secrets(id)) {
        expect(all, id).not.toContain(JSON.stringify(secret).slice(1, -1));
      }
    }
  });

  it("every draft answers in the same shape, fine or not", async () => {
    // Every name in the answer, and every value that isn't the draft itself or an id.
    const shapeOf = async (id: string, place: unknown) => {
      const review = await start(id);
      const marked = await mark(review, place);
      const { json } = await call("GET", `/exercises/${id}`);
      const { work, ...rest } = json;
      expect(Object.keys(work as Json).sort()).toEqual(["content", "type"]);
      const plain = (text: string) =>
        text
          .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id")
          .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "moment");
      const same = { ...rest, id: "", engagement: "" };
      return [plain(JSON.stringify(marked)), plain(JSON.stringify(same))];
    };
    const byType = { XE: { location: "email.body", span: null }, XW: cell("A1") };
    for (const [type, place] of Object.entries(byType)) {
      const shapes = [];
      for (const id of exerciseIds().filter((one) => one.startsWith(type))) {
        shapes.push(await shapeOf(id, place));
      }
      for (const shape of shapes) expect(shape).toEqual(shapes[0]);
      expect(shapes[0]?.[0]).toContain('"result":null');
      expect(shapes[0]?.[0]).toContain('"problems":null');
    }
  });

  it("there are no hints", async () => {
    const review = await start("XE01");
    const some = "11111111-1111-4111-8111-111111111111";
    const path = `/draft-reviews/${review.id}/problems/${some}/level`;
    const none = [404, "problem_not_found"];
    expect(await refusal("PUT", path, { level: 1 })).toEqual(none);
    const fine = await start("XE02");
    expect(await refusal("PUT", path.replace(review.id, fine.id), { level: 1 })).toEqual(none);
    expect(await db.select().from(s.draftReviewProblems)).toEqual([]);
  });
});

describe("marking", () => {
  it("adds, changes and removes marks, and keeps them for the next visit", async () => {
    const review = await start("XE01");
    expect(review).toMatchObject({ attempt: 1, marks: [], result: null });
    const first = await mark(review, words("XE01", "Northgate Logistics"));
    expect(first.marks).toEqual([
      {
        ...{ id: expect.any(String), ...words("XE01", "Northgate Logistics"), ...about },
        ...{ quote: "Northgate Logistics", problems: null },
      },
    ]);
    const second = await mark(first, { location: "email.attachments", span: null });
    const path = `/draft-reviews/${review.id}/marks/${second.marks[0]?.id}`;
    await ok("PUT", path, { reason: " Another client! ", certainty: "very_sure" });
    const { json } = await call("GET", "/exercises/XE01");
    expect((json.review as ReviewView).marks).toMatchObject([
      { reason: "Another client!", certainty: "very_sure" },
      { location: "email.attachments", span: null, quote: null },
    ]);
    expect((await ok("DELETE", path)).marks).toHaveLength(1);
    expect((await ok("DELETE", path)).marks).toHaveLength(1);
    expect(await refusal("PUT", path, about)).toEqual([404, "mark_not_found"]);
  });

  it("works out where cells are, and takes empty ones", async () => {
    const review = await start("XW03");
    await mark(review, cell("B12"));
    await mark(review, cell("F11"));
    const { marks } = await mark(review, cell("D16"));
    expect(marks.map(({ location, quote }) => [location, quote])).toEqual([
      ["wp.lines", ""],
      ["wp.lines.tick", "✓"],
      ["wp.totals", "23100"],
    ]);
  });

  it("refuses a second mark at the same place", async () => {
    const review = await start("XE01");
    const nowhere = { location: "email.body", span: null };
    await mark(review, nowhere);
    const again = { place: nowhere, ...about };
    expect(await refusal("POST", `/draft-reviews/${review.id}/marks`, again)).toEqual([
      409,
      "already_marked",
    ]);
  });

  it.each([
    ["words outside the text", "XE01", { location: "email.body", span: { start: 0, end: 9999 } }],
    ["no words", "XE01", { location: "email.body", span: { start: 9, end: 9 } }],
    ["words of an unknown place", "XE01", { location: "email.footer", span: { start: 0, end: 3 } }],
    ["cells in an email", "XE01", cell("A1")],
    ["words in a workpaper", "XW01", { location: "email.body", span: { start: 0, end: 3 } }],
    ["a cell outside the sheet", "XW01", cell("A99")],
    ["a missing thing of the other kind", "XW01", { location: "email.body", span: null }],
    [
      "a missing thing where the page doesn't offer it",
      "XE01",
      { location: "wp.totals", span: null },
    ],
  ])("refuses %s", async (_, id, place) => {
    const review = await start(id);
    const path = `/draft-reviews/${review.id}/marks`;
    expect(await refusal("POST", path, { place, ...about })).toEqual([422, "invalid_input"]);
  });

  it("needs a reason and how sure", async () => {
    const review = await start("XE01");
    const path = `/draft-reviews/${review.id}/marks`;
    const place = { location: "email.body", span: null };
    for (const wrong of [{ reason: "  " }, { certainty: "100%" }, { reason: "x".repeat(501) }]) {
      const sent = { place, ...about, ...wrong };
      expect(await refusal("POST", path, sent)).toEqual([422, "invalid_input"]);
    }
  });
});

describe("finishing", () => {
  it("shows what was caught, missed, and marked although it was fine", async () => {
    // XE03: the disclaimer is softened, and one sentence names an internal workpaper.
    let review = await start("XE03");
    review = await mark(review, words("XE03", "is documented in E-2"));
    review = await mark(review, words("XE03", "Dear Rachel,"));
    review = await finish(review);
    expect(review.result).toMatchObject({ decision: "fix", finishedAt: expect.any(String) });
    const caught = problemsOf(review).find((one) => one.caught);
    const missed = problemsOf(review).find((one) => !one.caught);
    expect(problemsOf(review)).toHaveLength(2);
    expect(caught).toMatchObject({
      solution: {
        rule: { id: "COMM-CONF-03" },
        consequence: expect.stringContaining("Rachel can't open"),
      },
    });
    expect(missed).toMatchObject({ caught: false, level: 0, nextLevel: 1, solution: null });
    expect(review.marks.map(({ problems }) => problems)).toEqual([[caught?.id], []]);
    // The next visit shows the same.
    const { json } = await call("GET", "/exercises/XE03");
    expect(json.review).toEqual(JSON.parse(JSON.stringify(review)));
  });

  it("shows a missing attachment as the change", async () => {
    // XE05: the email speaks of an attachment that isn't there.
    let review = await start("XE05");
    review = await mark(review, words("XE05", "The attached plan shows the branches"));
    review = await finish(review);
    const [file] = problemsOf(review);
    expect(problemsOf(review)).toHaveLength(1);
    expect(file).toMatchObject({
      caught: true,
      level: null,
      messages: [],
      solution: {
        rule: { id: "COMM-STR-04" },
        changes: [{ in: "attachments", was: "Branch count plan LPG-FY27.pdf", now: "" }],
        consequence: expect.stringContaining("Hannah would not know"),
      },
    });
  });

  it("says nothing about a missed problem but its place", async () => {
    const review = await finish(await start("XE07"));
    const [plant] = answerOf("XE07")?.reveal() ?? [];
    const rule = playbook.rules.find(({ id }) => id === plant?.rule);
    const text = JSON.stringify(review);
    for (const secret of [rule?.id, rule?.title, rule?.statement, plant?.consequence]) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toContain("fairly stated");
    expect(problemsOf(review)[0]?.messages).toEqual([
      { level: 0, text: "Take another look at the third paragraph." },
    ]);
  });

  it("says so when nothing was wrong", async () => {
    const quiet = await finish(await start("XE08"), "send");
    expect(quiet).toMatchObject({ marks: [], result: { decision: "send", problems: [] } });
    const review = await mark(await start("XE02"), { location: "email.body", span: null });
    expect((await finish(review)).marks[0]?.problems).toEqual([]);
  });

  it("closes the review for good", async () => {
    let review = await mark(await start("XE01"), words("XE01", "Dear Ben,"));
    review = await finish(review, "send");
    const path = `/draft-reviews/${review.id}`;
    const closed = [409, "review_finished"];
    const place = { location: "email.body", span: null };
    expect(await refusal("POST", `${path}/marks`, { place, ...about })).toEqual(closed);
    expect(await refusal("PUT", `${path}/marks/${review.marks[0]?.id}`, about)).toEqual(closed);
    expect(await refusal("DELETE", `${path}/marks/${review.marks[0]?.id}`)).toEqual(closed);
    expect(await refusal("POST", `${path}/finish`, { decision: "fix" })).toEqual(closed);
    const { json } = await call("GET", "/exercises/XE01");
    expect(json.review).toEqual(JSON.parse(JSON.stringify(review)));
  });

  it("works once when it is pressed twice at the same moment", async () => {
    const review = await start("XE03");
    const path = `/draft-reviews/${review.id}/finish`;
    const both = await Promise.all([1, 2].map(() => call("POST", path, { decision: "fix" })));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await db.select().from(s.draftReviewProblems)).toHaveLength(2);
  });
});

describe("coaching on a missed problem", () => {
  it("goes from the place over the question and the section to what was planted", async () => {
    let review = await finish(await start("XE07"), "send");
    const id = problemsOf(review)[0]?.id;
    const now = () => problemsOf(review)[0];
    const path = `/draft-reviews/${review.id}/problems/${id}/level`;
    expect(await refusal("PUT", path, { level: 3 })).toEqual([409, "level_not_next"]);

    review = await hint(review, id, 1);
    const question = playbook.rules.find((rule) => rule.id === "COMM-DIS-02")?.questions?.[0];
    expect(now()).toMatchObject({ level: 1, nextLevel: 2, section: null, solution: null });
    expect(now()?.messages[1]).toEqual({ level: 1, text: question });

    review = await hint(review, id, 2);
    expect(now()).toMatchObject({ level: 2, nextLevel: 3, solution: null });
    expect(now()?.section).toMatchObject({ document: "CCS" });
    expect(now()?.messages[2]?.text).toMatch(
      /^Section [\d.]+ of the Client Communication Standard is about this\.$/,
    );

    review = await hint(review, id, 3);
    expect(now()).toMatchObject({ level: 3, nextLevel: null });
    expect(now()?.solution).toMatchObject({
      rule: { id: "COMM-DIS-02" },
      changes: [{ in: "body", was: expect.stringContaining("comparing them") }],
      consequence: expect.stringContaining("audit opinion"),
    });
    // Pressing an earlier one again changes nothing.
    expect(await hint(review, id, 1)).toEqual(review);
    const [stored] = await db.select().from(s.draftReviewProblems);
    expect(stored).toMatchObject({ level: 3, caught: false });
  });

  it("isn't there for a problem that was caught, or for somebody else", async () => {
    let review = await mark(await start("XE01"), words("XE01", "Northgate Logistics"));
    review = await finish(review);
    const path = `/draft-reviews/${review.id}/problems/${problemsOf(review)[0]?.id}/level`;
    expect(await refusal("PUT", path, { level: 1 })).toEqual([404, "problem_not_found"]);
    expect(await refusal("PUT", path, { level: 1 }, "otherJunior")).toEqual([
      404,
      "review_not_found",
    ]);
  });
});

describe("the same draft again", () => {
  it("goes on with an open review, and counts a new attempt after a finished one", async () => {
    const first = await start("XE07");
    expect((await start("XE07")).id).toBe(first.id);
    await finish(first);
    const second = await start("XE07");
    expect(second).toMatchObject({ attempt: 2, marks: [], result: null });
    // The answers of the first one are out of the way again.
    const { text } = await call("GET", "/exercises/XE07");
    expect(text).not.toContain("COMM-DIS-02");
    const kept = await db.select().from(s.draftReviews);
    expect(kept.map(({ attempt }) => attempt).sort()).toEqual([1, 2]);
    // And the mentor asks the rule's other question.
    let review = await finish(second);
    review = await hint(review, problemsOf(review)[0]?.id, 1);
    const questions = playbook.rules.find((rule) => rule.id === "COMM-DIS-02")?.questions;
    expect(problemsOf(review)[0]?.messages[1]?.text).toBe(questions?.[1]);
  });

  it("starts one review when it is pressed twice at the same moment", async () => {
    const both = await Promise.all([start("XE01"), start("XE01")]);
    expect(both[0].id).toBe(both[1].id);
  });

  it("starts anew when the draft was edited in the meantime", async () => {
    const open = await start("XE01");
    const changed = { draftVersion: "an earlier text" };
    await db.update(s.draftReviews).set(changed).where(eq(s.draftReviews.id, open.id));
    const { json } = await call("GET", "/exercises/XE01");
    expect(json.review).toBeNull();
    expect(await refusal("POST", `/draft-reviews/${open.id}/finish`, { decision: "fix" })).toEqual([
      409,
      "draft_changed",
    ]);
    // Nothing was shown of the open one, so it doesn't count.
    const fresh = await start("XE01");
    expect(fresh).toMatchObject({ attempt: 1 });
    await finish(fresh);
    await db.update(s.draftReviews).set(changed);
    expect(await start("XE01")).toMatchObject({ attempt: 2 });
  });
});

describe("the list", () => {
  it("has every draft with its state, and is the junior's own", async () => {
    await finish(await start("XE08"), "send");
    await start("XW01");
    const { json } = await call("GET", "/exercises");
    const drafts = json.drafts as Json[];
    expect(drafts.map(({ id }) => id)).toEqual(exerciseIds());
    const states = Object.fromEntries(drafts.map(({ id, state }) => [id, state]));
    expect(states).toMatchObject({ XE08: "finished", XW01: "started", XE01: "new" });
    expect(Object.keys(drafts[0] ?? {}).sort()).toEqual(
      ["engagement", "finishedAt", "id", "state", "title", "type"].sort(),
    );
    const other = await call("GET", "/exercises", undefined, "otherJunior");
    expect(other.text).not.toMatch(/started|"finished"/);
  });

  it("leaves out a draft when the firm doesn't use a rule for it", async () => {
    const rule = eq(s.rules.key, "COMM-DIS-02");
    await db.update(s.rules).set({ enabled: false }).where(rule);
    try {
      const { json } = await call("GET", "/exercises");
      const ids = (json.drafts as Json[]).map(({ id }) => id);
      expect(exerciseIds().filter((id) => !ids.includes(id))).toEqual(["XE07"]);
      const gone = [404, "exercise_not_found"];
      expect(await refusal("GET", "/exercises/XE07")).toEqual(gone);
      expect(await refusal("POST", "/exercises/XE07/reviews")).toEqual(gone);
    } finally {
      await db.update(s.rules).set({ enabled: true }).where(rule);
    }
  });
});

describe("who can use it", () => {
  it("only juniors, and only for their own reviews", async () => {
    const review = await mark(await start("XE01"), { location: "email.body", span: null });
    const path = `/draft-reviews/${review.id}`;
    const place = { location: "email.footer", span: null };
    const requests = [
      ["POST", `${path}/marks`, { place, ...about }],
      ["PUT", `${path}/marks/${review.marks[0]?.id}`, about],
      ["DELETE", `${path}/marks/${review.marks[0]?.id}`, undefined],
      ["POST", `${path}/finish`, { decision: "send" }],
    ] as const;
    for (const [method, address, body] of requests) {
      for (const who of ["manager", "otherManager", "admin", "outsider"] as const) {
        expect(await refusal(method, address, body, who), who).toEqual([403, "forbidden"]);
      }
      const own = await refusal(method, address, body, "otherJunior");
      expect(own).toEqual([404, "review_not_found"]);
    }
    expect(await refusal("GET", "/exercises", undefined, "manager")).toEqual([403, "forbidden"]);
    for (const id of ["XE00", "..%2Ffirm"]) {
      expect(await refusal("GET", `/exercises/${id}`)).toEqual([404, "exercise_not_found"]);
    }
    expect(await refusal("POST", "/draft-reviews/no-id/finish", { decision: "send" })).toEqual([
      404,
      "review_not_found",
    ]);
  });
});

describe("real work", () => {
  it("gets nothing from a review: no work item, check or evidence", async () => {
    let review = await mark(await start("XE07"), { location: "email.body", span: null });
    review = await finish(review, "send");
    const id = problemsOf(review)[0]?.id;
    for (const level of [1, 2, 3]) review = await hint(review, id, level);
    for (const table of [s.workItems, s.checks, s.findings, s.mentorThreads, s.evidenceEvents]) {
      const [rows] = await db
        .select({ n: count() })
        .from(table)
        .where(eq(table.organizationId, firm.organizationId));
      expect(rows?.n).toBe(0);
    }
    const { json } = await call("GET", "/me/progress");
    expect(json.coaching).toEqual({ fixedYourself: 0, closed: 0 });
  });
});
