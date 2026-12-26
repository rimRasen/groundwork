/** Looking before the first check (M5.8): what the junior marked, and what they get told. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EmailContent } from "@groundwork/core";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckView } from "../src/checker/check-view.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { labelledDir } from "../src/labelled/format.js";
import { playbook, register } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { runRetention } from "../src/work/retention.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm } from "./firm.js";

type Answer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let answer: Answer;
const firm = createTestFirm("self-review-test", fakeJudge((prompt) => answer(prompt)).ai);
const { db } = firm.owner;
const TONE = playbook.rules.find(({ id }) => id === "COMM-TONE-01")?.statement ?? "";

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  await loadRegister(db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: register.staff,
  });
});
afterAll(() => firm.tearDown());

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  answer = () => ({});
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const END = `Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321\n\n${NOTICE}`;
/** Three equally severe problems: no draft disclaimer, another client, an internal reference. */
const OTHER_CLIENT = "We use the same layout with another client.";
const REFERENCE = "The total in C-2 is €4,200.";
const FLAWED = `Dear Ben,\n\n${OTHER_CLIENT}\n\n${REFERENCE}\n\n${END}`;
const CLEAN = `Dear Ben,\n\nThank you for the ledger.\n\n${END}`;
const email = (body: string, subject = "[TWB-FY26] Ledger"): EmailContent => ({
  ...{ to: { type: "client", client: "TWB", name: "Ben Clarke" }, subject, body },
  attachments: [],
});

type Mark = { location: string; span: object | null };
const words = (text: string, body = FLAWED): Mark => {
  const start = body.indexOf(text);
  if (start < 0) throw new Error(`no "${text}"`);
  return { location: "email.body", span: { start, end: start + text.length } };
};
const missing = (location = "email.body"): Mark => ({ location, span: null });
const cells = (...names: string[]): Mark => ({ location: "wp.lines", span: { cells: names } });

const call = (method: string, path: string, body?: unknown) =>
  firm.call("junior", method, path, body);
async function read<T>(res: Response, status = 200): Promise<T> {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
}
type Item = { id: string; updatedAt: string };
const readItem = async (id: string) => read<Item>(await call("GET", `/work-items/${id}`));
async function newEmail(body = FLAWED, subject?: string) {
  const item = { type: "email", engagement: "TWB-FY26", content: email(body, subject) };
  return readItem((await read<Item>(await call("POST", "/work-items", item), 201)).id);
}
async function newWorkpaper(name: string) {
  const file = readFileSync(join(labelledDir, "workpapers", `${name}.xlsx`));
  const form = new FormData();
  form.set("engagement", "TWB-FY26");
  form.set("file", new File([new Uint8Array(file)], "workpaper.xlsx"));
  return readItem((await read<Item>(await call("POST", "/work-items/workpaper", form), 201)).id);
}
/** Marks, or "I think it's clean" without any. */
const reviewOf = ({ updatedAt }: Item, marks: Mark[]) => ({
  selfReview: { updatedAt, looksClean: marks.length === 0, marks },
});
const send = (item: Item, marks: Mark[], action = "check") =>
  call("POST", `/work-items/${item.id}/${action}`, reviewOf(item, marks));
async function finished({ id }: Item) {
  await firm.background.idle();
  return read<CheckView>(await call("GET", `/work-items/${id}/check`));
}
async function checked(item: Item, marks: Mark[]) {
  await read(await send(item, marks));
  return finished(item);
}
const save = async ({ id }: Item, body: string) => {
  const { updatedAt } = await readItem(id);
  await read(await call("PUT", `/work-items/${id}`, { content: email(body), updatedAt }));
};
const storedOf = ({ id }: Item) =>
  db.select().from(s.selfReviews).where(eq(s.selfReviews.workItemId, id));
const quotesOf = (view: CheckView, threadId: string | undefined) =>
  view.findings.filter((one) => one.threadId === threadId).map(({ quote }) => quote);

describe("the marks beside what the check found", () => {
  it("says 2 of 3, and starts with the third", async () => {
    const view = await checked(await newEmail(), [words(OTHER_CLIENT), missing()]);
    const { selfReview, threads } = view;
    expect(threads).toHaveLength(3);
    expect(selfReview?.result).toEqual({ spotted: 2, total: 3, missed: [threads[0]?.id] });
    expect(quotesOf(view, threads[0]?.id)).toEqual(["C-2"]);
    expect(selfReview).toMatchObject({
      looksClean: false,
      marks: [
        { ...words(OTHER_CLIENT), quote: OTHER_CLIENT, threadIds: [expect.any(String)] },
        { ...missing(), quote: null, threadIds: [expect.any(String)] },
      ],
    });
    // Without marks the same email starts with the first place in the text.
    const skipped = await newEmail();
    await call("POST", `/work-items/${skipped.id}/check`);
    const plain = await finished(skipped);
    expect(quotesOf(plain, plain.threads[0]?.id)).toEqual([null]);
  });

  it("starts with the most severe also when it was spotted", async () => {
    const body = `Dear Ben,\n\nThx for the ledger.\n\nPer C-2 it is complete.\n\n${END}`;
    const item = await newEmail(body);
    const view = await checked(item, [words("Per C-2 it is complete.", body)]);
    expect(view.selfReview?.result).toMatchObject({ spotted: 1, total: 2 });
    expect(quotesOf(view, view.threads[0]?.id)).toEqual(["C-2"]);
  });

  it("calls a mark that nothing was found at neither spotted nor wrong", async () => {
    const view = await checked(await newEmail(), [words("Dear Ben,"), words(REFERENCE)]);
    expect(view.selfReview?.marks.map(({ threadIds }) => threadIds?.length)).toEqual([0, 1]);
    expect(view.selfReview?.result).toMatchObject({ spotted: 1, total: 3 });
    expect(JSON.stringify(view.selfReview)).not.toMatch(/wrong|false,"span|COMM-/);
  });

  it("says nothing about them before the check is complete", async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const body = FLAWED.replace("Dear Ben,", "Dear Ben,\n\nHurry up please.");
    answer = async (prompt) => {
      await released;
      return prompt.includes(TONE) ? { violated: true, quote: "Hurry up" } : {};
    };
    const item = await newEmail(body);
    const marks = [words(OTHER_CLIENT, body), missing()];
    const first = await read<CheckView>(await send(item, marks));
    expect(first).toMatchObject({ status: "running", selfReview: { result: null } });
    expect(first.selfReview?.marks.map(({ threadIds }) => threadIds)).toEqual([null, null]);
    release();
    expect((await finished(item)).selfReview?.result).toMatchObject({ spotted: 2, total: 4 });
  });

  it("waits for the rest of a check that failed", async () => {
    answer = (prompt) => {
      if (prompt.includes(TONE)) throw new Error("the model is away");
      return {};
    };
    const item = await newEmail();
    const failed = await checked(item, [words(REFERENCE)]);
    expect(failed).toMatchObject({ status: "failed", selfReview: { result: null } });
    answer = () => ({});
    await read(await call("POST", `/work-items/${item.id}/check`));
    expect((await finished(item)).selfReview?.result).toMatchObject({ spotted: 1, total: 3 });
  });

  it("works with a missing subject", async () => {
    const view = await checked(await newEmail(CLEAN, ""), [missing("email.subject")]);
    expect(view.selfReview?.result).toEqual({ spotted: 1, total: 1, missed: [] });
  });

  it("works with the cells of a workpaper", async () => {
    // Its two problems are equally severe: a reference in B12 and a tick mark in F12.
    const view = await checked(await newWorkpaper("W10"), [cells("B12"), cells("A10")]);
    const { selfReview, threads, findings } = view;
    expect(selfReview?.marks.map(({ threadIds }) => threadIds?.length)).toEqual([1, 0]);
    expect(selfReview?.result).toEqual({ spotted: 1, total: 2, missed: [threads[0]?.id] });
    const first = findings.find(({ threadId }) => threadId === threads[0]?.id);
    expect(first?.span).toEqual({ cells: ["F12"] });
  });
});

describe("“I think it's clean”", () => {
  it("is kept beside a check that found nothing", async () => {
    const view = await checked(await newEmail(CLEAN), []);
    const result = { spotted: 0, total: 0, missed: [] };
    expect(view.selfReview).toEqual({ looksClean: true, marks: [], result });
  });

  it("is kept beside one that did, and changes no order", async () => {
    const view = await checked(await newEmail(), []);
    expect(view.selfReview).toMatchObject({ looksClean: true, result: { spotted: 0, total: 3 } });
    expect(view.selfReview?.result?.missed).toHaveLength(3);
    expect(quotesOf(view, view.threads[0]?.id)).toEqual([null]);
  });
});

describe("only before the first check", () => {
  it("records nothing when it is skipped", async () => {
    const item = await newEmail();
    await read(await call("POST", `/work-items/${item.id}/check`));
    expect((await finished(item)).selfReview).toBeNull();
    expect(await storedOf(item)).toEqual([]);
  });

  it("belongs to the first check, and isn't shown with the next", async () => {
    const item = await newEmail();
    const first = await checked(item, [words(OTHER_CLIENT), missing()]);
    expect((await finished(item)).selfReview).toEqual(first.selfReview);
    await save(item, FLAWED.replace("Dear Ben,", "Dear Mr Clarke,"));
    await read(await call("POST", `/work-items/${item.id}/check`));
    const second = await finished(item);
    expect(second).toMatchObject({ revision: 2, selfReview: null });
    expect(await storedOf(item)).toHaveLength(1);
  });

  it("refuses marks after it, unless they are the same ones sent twice", async () => {
    const item = await newEmail();
    const [a, b] = await Promise.all([send(item, [missing()]), send(item, [missing()])]);
    expect((await read<CheckView>(a)).checkId).toBe((await read<CheckView>(b)).checkId);
    expect(await storedOf(item)).toHaveLength(1);
    for (const marks of [[words(REFERENCE)], []]) {
      const res = await send(item, marks);
      expect(await read(res, 409)).toEqual({ error: { code: "already_checked" } });
    }
    const skipped = await newEmail();
    await read(await call("POST", `/work-items/${skipped.id}/check`));
    expect((await send(skipped, [missing()])).status).toBe(409);
    expect(await storedOf(skipped)).toEqual([]);
  });

  it("can come with submitting, which is a check too", async () => {
    const item = await newEmail();
    await read(await send(item, [words(REFERENCE)], "submit"));
    const view = await finished(item);
    expect(view).toMatchObject({ trigger: "submit", selfReview: { result: { spotted: 1 } } });
  });

  it("never compares marks with another text than the one they were made on", async () => {
    const item = await newEmail();
    await save(item, CLEAN);
    const res = await send(item, [words(REFERENCE)]);
    expect(await read(res, 409)).toEqual({ error: { code: "changed_elsewhere" } });
    // Nothing was checked, so the junior can still look first.
    expect((await call("GET", `/work-items/${item.id}/check`)).status).toBe(404);
    expect(await storedOf(item)).toEqual([]);
    expect((await checked(await readItem(item.id), [])).selfReview).toMatchObject({
      looksClean: true,
    });
  });

  it.each([
    ["words behind the end", [{ location: "email.body", span: { start: 0, end: 9_999 } }]],
    ["cells in an email", [cells("B10")]],
    ["a missing subject that is there", [missing("email.subject")]],
  ])("refuses a place that isn't in the work: %s", async (_, marks) => {
    const item = await newEmail();
    expect((await send(item, marks)).status).toBe(422);
    expect((await call("GET", `/work-items/${item.id}/check`)).status).toBe(404);
  });

  it("refuses “clean” together with marks, and neither of the two", async () => {
    const item = await newEmail();
    const path = `/work-items/${item.id}/check`;
    const { updatedAt } = item;
    for (const review of [
      { updatedAt, looksClean: true, marks: [missing()] },
      { updatedAt, looksClean: false, marks: [] },
    ]) {
      expect((await call("POST", path, { selfReview: review })).status).toBe(422);
    }
  });
});

describe("what it doesn't touch", () => {
  it("leaves the evidence and the conversations' start as they are without it", async () => {
    const eventsOf = async ({ id }: Item) =>
      (
        await db
          .select({
            rule: s.rules.key,
            kind: s.evidenceEvents.kind,
            result: s.evidenceEvents.result,
          })
          .from(s.evidenceEvents)
          .innerJoin(s.rules, eq(s.rules.id, s.evidenceEvents.ruleId))
          .where(and(eq(s.evidenceEvents.workItemId, id)))
      )
        .map((event) => JSON.stringify(event))
        .sort();
    await db
      .update(s.ruleVersions)
      .set({ scored: true })
      .where(eq(s.ruleVersions.organizationId, firm.organizationId));
    const [marked, clean, skipped] = [await newEmail(), await newEmail(), await newEmail()];
    // Each time the first encounter with these rules, which starts differently (D-030).
    const forget = () =>
      db.delete(s.mentorThreads).where(eq(s.mentorThreads.organizationId, firm.organizationId));
    await forget();
    const views = [await checked(marked, [words(REFERENCE), words("Dear Ben,")])];
    await forget();
    views.push(await checked(clean, []));
    await forget();
    await read(await call("POST", `/work-items/${skipped.id}/check`));
    views.push(await finished(skipped));
    const events = await eventsOf(skipped);
    expect(events.length).toBeGreaterThan(3);
    expect(await eventsOf(marked)).toEqual(events);
    expect(await eventsOf(clean)).toEqual(events);
    // Hints and fixes appear as always.
    for (const { threads } of views) {
      expect(threads.map(({ state, level, nextLevel }) => [state, level, nextLevel])).toEqual(
        Array(3).fill(["open", 0, 1]),
      );
    }
  });

  it("goes with the text of the work", async () => {
    const item = await newEmail();
    await checked(item, [words(REFERENCE)]);
    const longAgo = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    await db
      .update(s.workItems)
      .set({ status: "closed", closedAt: longAgo })
      .where(eq(s.workItems.id, item.id));
    await runRetention(firm.main.db, new Date());
    expect(await storedOf(item)).toMatchObject([{ marks: null }]);
    expect((await finished(item)).selfReview).toBeNull();
  });
});
