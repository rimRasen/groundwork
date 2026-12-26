/** Checking over HTTP: what the junior gets, pressing again, retrying and submitting (M4.5). */
import { readFileSync } from "node:fs";
import { type EmailContent, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runCheck } from "../src/checker/checker.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { startCheck } from "../src/work/work-items.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

type Answer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let answer: Answer;
const model = fakeJudge((prompt) => answer(prompt));
const firm = createTestFirm("check-api-test", model.ai);
const elsewhere = createTestFirm("elsewhere-check-api", model.ai);
const file = new URL("../../../data/firm/playbook.yaml", import.meta.url);
const playbook = parsePlaybookYaml(readFileSync(file, "utf8"));
const statementOf = (id: string) => (playbook.rules.find((r) => r.id === id) as Rule).statement;
const TONE = statementOf("COMM-TONE-01");
const ASSURANCE = statementOf("COMM-DIS-02");
/** How many AI-judged rules apply to an email to a client. */
const JUDGED = 4;

beforeAll(async () => {
  await firm.setUp();
  await elsewhere.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
afterAll(async () => {
  await elsewhere.tearDown();
  await firm.tearDown();
});

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  answer = () => ({});
  model.requests.length = 0;
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

const BODY = "Dear Ben,\nHurry up with the ledger.\n\nThx,\njunior";
const email = (body = BODY, to?: EmailContent["to"]): EmailContent => ({
  to: to ?? { type: "client", client: "TWB", name: "Ben Clarke" },
  subject: "Ledger",
  body,
  attachments: [],
});
const INTERNAL: EmailContent["to"] = { type: "internal", name: "Maria" };

type View = {
  checkId: string;
  revision: number;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  findings: {
    id: string;
    threadId: string;
    kind: string;
    location: string;
    span: { start: number; end: number } | { cells: string[] } | null;
    quote: string | null;
  }[];
};
async function newId(content = email()) {
  const item = { type: "email", engagement: "TWB-FY26", content };
  const res = await firm.call("junior", "POST", "/work-items", item);
  return ((await res.json()) as { id: string }).id;
}
async function view(method: "GET" | "POST", id: string, action = "check") {
  const res = await firm.call("junior", method, `/work-items/${id}/${action}`);
  expect(res.status).toBe(200);
  return (await res.json()) as View;
}
const press = (id: string) => view("POST", id);
const poll = (id: string) => view("GET", id);
const submit = (id: string) => view("POST", id, "submit");
const finished = async (id: string) => {
  await firm.background.idle();
  return poll(id);
};
async function save(id: string, content: EmailContent) {
  const item = await firm.call("junior", "GET", `/work-items/${id}`);
  const { updatedAt } = (await item.json()) as { updatedAt: string };
  return firm.call("junior", "PUT", `/work-items/${id}`, { content, updatedAt });
}
const quotes = (check: View) => check.findings.map((f) => f.quote);

/** Holds the model's answers back until `release` is called. */
function hold(then: Answer = () => ({})) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer = async (prompt) => {
    await released;
    return then(prompt);
  };
  return release;
}
const hurried: Answer = (prompt) =>
  prompt.includes(TONE) ? { violated: true, quote: "Hurry up" } : {};
const noAssuranceAnswer: Answer = (prompt) => {
  if (prompt.includes(ASSURANCE)) throw new Error("the model is away");
  return hurried(prompt);
};

const { db } = firm.owner;
const checksOf = (id: string) =>
  db
    .select({ id: s.checks.id, status: s.checks.status, revision: s.workItemRevisions.number })
    .from(s.checks)
    .innerJoin(s.workItemRevisions, eq(s.workItemRevisions.id, s.checks.revisionId))
    .where(eq(s.workItemRevisions.workItemId, id));
const revisionsOf = (id: string) =>
  db
    .select({ number: s.workItemRevisions.number, first: s.workItemRevisions.isFirstDraft })
    .from(s.workItemRevisions)
    .where(eq(s.workItemRevisions.workItemId, id))
    .orderBy(s.workItemRevisions.number);
/** Rules with a result, sorted. A rule that is stored twice is in it twice. */
const rulesOf = async (checkId: string) =>
  (
    await db.execute<{ key: string }>(sql`
      select r.key from opportunities o join rule_versions v on v.id = o.rule_version_id
        join rules r on r.id = v.rule_id where o.check_id = ${checkId} order by r.key`)
  ).map((row) => row.key);
const startedSecondsAgo = (checkId: string, seconds: number) =>
  db
    .update(s.checks)
    .set({ startedAt: sql`now() - make_interval(secs => ${seconds})` })
    .where(eq(s.checks.id, checkId));

describe("checking", () => {
  it("answers with the exact checks while the model is still busy", async () => {
    const release = hold(hurried);
    const id = await newId();
    const first = await press(id);
    expect(first).toMatchObject({
      revision: 1,
      trigger: "check",
      status: "running",
      finishedAt: null,
    });
    expect(quotes(first)).toContain("Thx");
    expect(quotes(first)).not.toContain("Hurry up");
    expect(await poll(id)).toEqual(first);

    release();
    const last = await finished(id);
    expect(last).toMatchObject({ checkId: first.checkId, status: "done" });
    expect(last.finishedAt).toMatch(/^\d{4}-.*Z$/);
    expect(last.findings).toContainEqual({
      id: expect.any(String),
      threadId: expect.any(String),
      kind: "question",
      location: "email.body",
      span: { start: 10, end: 18 },
      quote: "Hurry up",
    });
  });

  it("is done at once when there is nothing for the model", async () => {
    const check = await press(await newId(email(BODY, INTERNAL)));
    expect(check).toMatchObject({ status: "done", finishedAt: expect.any(String) });
    expect(model.requests).toEqual([]);
  });

  it("keeps the first draft on the first revision when the email is checked twice", async () => {
    const id = await newId();
    const first = await press(id);
    await save(id, email("Dear Ben,\nPlease send the ledger."));
    const second = await press(id);
    expect([first.revision, second.revision]).toEqual([1, 2]);
    expect(second.checkId).not.toBe(first.checkId);
    expect(await revisionsOf(id)).toEqual([
      { number: 1, first: true },
      { number: 2, first: false },
    ]);
    expect(await finished(id)).toMatchObject({ checkId: second.checkId, revision: 2 });
  });

  it("stores an older check that ends after a newer one started", async () => {
    const release = hold();
    const id = await newId();
    const older = await press(id);
    await save(id, email("Dear Ben,\nPlease send the ledger."));
    const newer = await press(id);
    release();
    expect((await finished(id)).checkId).toBe(newer.checkId);
    const all = await checksOf(id);
    expect(all).toHaveLength(2);
    expect(all).toContainEqual({ id: older.checkId, status: "done", revision: 1 });
  });

  it("gives no answer before the first check", async () => {
    const res = await firm.call("junior", "GET", `/work-items/${await newId()}/check`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_checked_yet" } });
  });
});

describe("pressing it again", () => {
  it("returns the running and the finished check of the same text", async () => {
    const release = hold();
    const id = await newId();
    const first = await press(id);
    expect(await press(id)).toEqual(first);
    release();
    const done = await finished(id);
    expect(await press(id)).toEqual(done);
    expect(done.status).toBe("done");
    expect(model.requests).toHaveLength(JUDGED);
  });

  it("makes one check of a double click", async () => {
    const id = await newId();
    const [a, b] = await Promise.all([press(id), press(id)]);
    expect(a.checkId).toBe(b.checkId);
    await firm.background.idle();
    expect(await checksOf(id)).toHaveLength(1);
    expect(await revisionsOf(id)).toEqual([{ number: 1, first: true }]);
    expect(model.requests).toHaveLength(JUDGED);
  });

  it("asks only about the missing rule after a check failed, also on a double click", async () => {
    answer = noAssuranceAnswer;
    const id = await newId();
    const { checkId } = await press(id);
    const failed = await finished(id);
    expect(failed.status).toBe("failed");
    expect(quotes(failed)).toContain("Hurry up");
    const before = await rulesOf(checkId);
    await startedSecondsAgo(checkId, 60);

    const release = hold();
    model.requests.length = 0;
    const [again, twice] = await Promise.all([press(id), press(id)]);
    expect(again).toMatchObject({ checkId, status: "running", finishedAt: null });
    expect(twice.checkId).toBe(checkId);
    expect(Date.now() - Date.parse(again.startedAt)).toBeLessThan(30_000);
    expect(quotes(again)).toEqual(quotes(failed));
    release();
    expect((await finished(id)).status).toBe("done");
    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]?.prompt).toContain(ASSURANCE);
    expect(await rulesOf(checkId)).toEqual([...before, "COMM-DIS-02"].sort());
    expect(await revisionsOf(id)).toEqual([{ number: 1, first: true }]);
  });
});

describe("a check that takes too long", () => {
  it("counts as failed after two minutes, and not before", async () => {
    const release = hold();
    const id = await newId();
    const { checkId } = await press(id);
    await startedSecondsAgo(checkId, 110);
    expect((await poll(id)).status).toBe("running");
    await startedSecondsAgo(checkId, 121);
    expect((await poll(id)).status).toBe("failed");
    release();
  });

  it("stores every rule once when the late run and the new one both end", async () => {
    const release = hold(hurried);
    const id = await newId();
    const { checkId } = await press(id);
    await startedSecondsAgo(checkId, 121);
    expect(await press(id)).toMatchObject({ checkId, status: "running" });
    release();
    const done = await finished(id);
    expect(model.requests).toHaveLength(2 * JUDGED);
    expect(done.status).toBe("done");
    expect(quotes(done).filter((quote) => quote === "Hurry up")).toHaveLength(1);
    const rules = await rulesOf(checkId);
    expect(rules).toEqual([...new Set(rules)]);
    expect(rules).toContain("COMM-DIS-02");
  });

  it("isn't failed by a late run while the new one is still busy", async () => {
    let late = true;
    const releaseLate = hold(noAssuranceAnswer);
    const first = answer;
    const releaseNew = hold();
    const second = answer;
    answer = (prompt) => (late ? first : second)(prompt);
    const id = await newId();
    const { checkId } = await press(id);
    await startedSecondsAgo(checkId, 121);
    late = false;
    await press(id);
    releaseLate();
    // The late run has stored what it found, and only its own failure isn't kept.
    await vi.waitFor(async () => expect(quotes(await poll(id))).toContain("Hurry up"));
    expect((await poll(id)).status).toBe("running");
    releaseNew();
    expect((await finished(id)).status).toBe("done");
  });

  it("ends as failed at its time limit and keeps what arrived", async () => {
    const never = new Promise<never>(() => {});
    const limit = new AbortController();
    const id = await newId();
    answer = (prompt) => {
      if (!prompt.includes(ASSURANCE)) return hurried(prompt);
      // The other answers are there by the next turn of the event loop.
      setImmediate(() => limit.abort(new DOMException("too long", "TimeoutError")));
      return never;
    };
    const person = {
      user: { id: firm.ids.junior, name: "junior", email: "" },
      organization: { id: firm.organizationId, name: "" },
      role: "junior" as const,
    };
    const { checkId } = await startCheck(firm.main.db, person, id, "check");
    await runCheck(firm.main.db, model.ai, person, checkId, limit.signal);
    const check = await poll(id);
    expect(check).toMatchObject({ checkId, status: "failed", finishedAt: expect.any(String) });
    expect(quotes(check)).toContain("Hurry up");
  });
});

describe("submitting", () => {
  it("locks the email and answers without waiting for the model", async () => {
    const release = hold();
    const id = await newId();
    const checked = await press(id);
    const submitted = await submit(id);
    expect(submitted).toMatchObject({ trigger: "submit", status: "running", revision: 1 });
    expect(submitted.checkId).not.toBe(checked.checkId);
    expect(quotes(submitted)).toContain("Thx");
    expect(await poll(id)).toEqual(submitted);
    expect(await press(id)).toEqual(submitted);
    release();
    expect(await finished(id)).toMatchObject({ checkId: submitted.checkId, status: "done" });
  });

  it("can run a failed check again on the locked email", async () => {
    answer = noAssuranceAnswer;
    const id = await newId();
    const { checkId } = await submit(id);
    expect((await finished(id)).status).toBe("failed");
    answer = () => ({});
    model.requests.length = 0;
    expect(await press(id)).toMatchObject({ checkId, trigger: "submit" });
    expect((await finished(id)).status).toBe("done");
    expect(model.requests).toHaveLength(1);
    const item = await firm.call("junior", "GET", `/work-items/${id}`);
    expect(await item.json()).toMatchObject({ state: "submitted", revision: 1 });
  });

  it("answers a status and no error when the check breaks, and can be run again", async () => {
    const ofRule = sql`rule_id in (select id from rules where key = 'COMM-STR-01'
      and organization_id = ${firm.organizationId})`;
    const setParams = (params: unknown) =>
      db
        .update(s.ruleVersions)
        .set({
          content: sql`jsonb_set(content, '{check,params}', ${JSON.stringify(params)}::jsonb)`,
        })
        .where(ofRule);
    const { check } = playbook.rules.find((r) => r.id === "COMM-STR-01") as Rule;
    const id = await newId();
    await setParams({});
    try {
      const broken = await submit(id);
      expect(broken).toMatchObject({ trigger: "submit", status: "failed", findings: [] });
      expect(log).toHaveBeenCalledOnce();
      expect(String(log.mock.calls[0])).not.toContain("Hurry up");
    } finally {
      await setParams(check.type === "deterministic" ? check.params : {});
    }
    await press(id);
    const repaired = await finished(id);
    expect(repaired.status).toBe("done");
    expect(quotes(repaired)).toContain("Thx");
  });
});

describe("what a finding reveals", () => {
  it("is the place and the junior's own words, never the rule", async () => {
    answer = hurried;
    const id = await newId();
    await press(id);
    const check = await finished(id);
    expect(Object.keys(check).sort()).toEqual(
      [
        ...["checkId", "revision", "trigger", "status", "startedAt", "finishedAt"],
        ...["findings", "threads", "selfReview", "lessHelp", "hidden", "newVersion"],
      ].sort(),
    );
    expect(check).toMatchObject({ selfReview: null, hidden: 0, newVersion: null });
    expect(check.findings.length).toBeGreaterThan(3);
    for (const { quote, location, kind, ...finding } of check.findings) {
      expect(Object.keys(finding).sort()).toEqual(["id", "span", "threadId"]);
      expect(["problem", "question"]).toContain(kind);
      expect(location).toMatch(/^email\./);
      if (quote !== null) expect(`Ledger\n${BODY}`).toContain(quote);
    }

    const text = JSON.stringify(check).toLowerCase();
    for (const { check: how, ...rule } of playbook.rules) {
      const words = [rule.id, rule.title, rule.statement, rule.skill, `"${rule.severity}"`];
      words.push(how.type, how.type === "ai_judged" ? how.criterion : how.function);
      for (const word of words) expect(text).not.toContain(word.toLowerCase());
    }
    expect(text).not.toContain("confidence");
    const ids = await db.execute<{ id: string }>(sql`select id from rules union all
      select id from rule_versions union all select id from skills`);
    for (const row of ids) expect(text).not.toContain(row.id);
  });

  it("stays hidden in every answer the page gets, until the worked example", async () => {
    answer = hurried;
    const id = await newId();
    const answers: string[] = [];
    const ask = async (method: string, path: string, body?: unknown) => {
      const res = await firm.call("junior", method, path, body);
      expect(res.status).toBe(200);
      const text = await res.text();
      answers.push(text);
      return JSON.parse(text);
    };
    const item = `/work-items/${id}`;
    const { updatedAt } = await ask("GET", item);
    await ask("PUT", item, { content: email(`${BODY}!!`), updatedAt });
    await ask("POST", `${item}/check`);
    await firm.background.idle();
    let { threads } = (await ask("GET", `${item}/check`)) as {
      threads: { id: string; nextLevel: number | null }[];
    };
    for (let i = 0; i < 2; i++) {
      for (const { id: thread, nextLevel } of threads) {
        if (nextLevel === null || nextLevel > 2) continue;
        await ask("PUT", `/threads/${thread}/level`, { level: nextLevel });
      }
      ({ threads } = await ask("GET", `${item}/check`));
    }
    expect(threads.some((thread) => thread.nextLevel === 3)).toBe(true);
    await ask("POST", `${item}/submit`);
    await firm.background.idle();
    await ask("GET", `${item}/check`);
    await ask("GET", "/work-items");

    const all = answers.join("\n").toLowerCase();
    for (const { id: rule, title, statement } of playbook.rules) {
      for (const words of [rule, title, statement]) expect(all).not.toContain(words.toLowerCase());
    }
  });

  it("has an order that follows the text and not the rules", async () => {
    // By rule: COMM-DIS-02, COMM-STR-02, COMM-TONE-01. By place: the other way round.
    answer = (prompt) => {
      if (prompt.includes(TONE)) return { violated: true, quote: "Hurry up" };
      if (prompt.includes(ASSURANCE)) return { violated: true, quote: "junior" };
      if (prompt.includes(statementOf("COMM-STR-02"))) return { violated: true, quote: "ledger" };
      return {};
    };
    const id = await newId();
    await press(id);
    const { findings } = await finished(id);
    const judged = findings.filter((f) => f.kind === "question");
    expect(judged.map((f) => f.quote)).toEqual(["Hurry up", "ledger", "junior"]);
    const parts = ["email.subject", "email.body", "email.signature", "email.footer"];
    const places = findings.map((f) => {
      const start = f.span && "start" in f.span ? f.span.start : 0;
      return parts.indexOf(f.location) * 100_000 + start;
    });
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

describe("who can check", () => {
  const actions = [
    ["POST", "check"],
    ["GET", "check"],
    ["POST", "submit"],
  ] as const;

  it.each(actions)("%s %s is for the junior who owns it", async (method, action) => {
    const id = await newId();
    await press(id);
    const path = `/work-items/${id}/${action}`;
    const errorOf = async (res: Response) => [res.status, await res.json()];
    const as = async (who: Who) => errorOf(await firm.call(who, method, path));
    const notFound = [404, { error: { code: "work_item_not_found" } }];
    expect(await as("otherJunior")).toEqual(notFound);
    expect(await errorOf(await elsewhere.call("junior", method, path))).toEqual(notFound);
    for (const who of ["manager", "otherManager", "admin", "outsider"] as const) {
      expect(await as(who)).toEqual([403, { error: { code: "forbidden" } }]);
    }
    expect(await errorOf(await firm.app.request(path, { method }))).toEqual([
      401,
      { error: { code: "not_signed_in" } },
    ]);
    const wrong = await firm.call("junior", method, `/work-items/not-an-id/${action}`);
    expect(await errorOf(wrong)).toEqual(notFound);
    expect(await checksOf(id)).toHaveLength(1);
  });

  it("can still be read but not run once the item is closed", async () => {
    const id = await newId();
    const { checkId } = await press(id);
    await firm.background.idle();
    await db.update(s.workItems).set({ status: "closed" }).where(eq(s.workItems.id, id));
    const res = await firm.call("junior", "POST", `/work-items/${id}/check`);
    expect([res.status, await res.json()]).toEqual([409, { error: { code: "work_item_closed" } }]);
    expect((await poll(id)).checkId).toBe(checkId);
  });
});

describe("a body that can't be read", () => {
  const unreadable = { error: { code: "invalid_input", fields: [] } };
  const send = async (method: string, path: string, type: string, body: string) => {
    const headers = { cookie: firm.cookie("junior"), "content-type": type };
    const res = await firm.app.request(path, { method, headers, body });
    return [res.status, await res.json()];
  };

  it("is wrong input, for JSON", async () => {
    const id = await newId();
    const json = "application/json";
    expect(await send("POST", "/work-items", json, "{ not json")).toEqual([422, unreadable]);
    expect(await send("PUT", `/work-items/${id}`, json, "")).toEqual([422, unreadable]);
  });

  it("is wrong input, for a form", async () => {
    const type = "multipart/form-data; boundary=x";
    const sent = await send("POST", "/work-items/workpaper", type, "no form at all");
    expect(sent).toEqual([422, unreadable]);
  });
});
