/** Conversations with the mentor over HTTP: the hint ladder, step by step (M5.2). */
import { readFileSync } from "node:fs";
import { type EmailContent, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient } from "../src/ai/client.js";
import { asPerson } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { REPLY_LIMIT_MS, sendMessage } from "../src/mentor/conversations.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

// --- A firm whose rules have questions, and a model the test controls ----------------------

const read = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");
const QUESTIONS: Record<string, string[]> = {
  "COMM-DIS-01": ["What might a reader outside the company do with this email?"],
  "COMM-CONF-03": ["What would the client make of this?", "Who is this sentence for?"],
  "COMM-TONE-01": ["How would you feel after reading this?"],
};
const file = parsePlaybookYaml(read("playbook.yaml"));
const playbook = {
  ...file,
  rules: file.rules.map((rule) => {
    const questions = QUESTIONS[rule.id];
    return questions ? { ...rule, questions } : rule;
  }),
};
const ruleOf = (id: string) => playbook.rules.find((rule) => rule.id === id) as Rule;

type JudgeAnswer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let verdict: JudgeAnswer;
const judge = fakeJudge((prompt) => verdict(prompt));
type Drafted = { kind: string; reply: string };
let answer: (prompt: string, signal?: AbortSignal) => Drafted | Promise<Drafted>;
const asked: string[] = [];
const ai: AiClient = {
  async generate(request) {
    if (request.purpose !== "mentor.reply") return judge.ai.generate(request);
    asked.push(request.prompt);
    const output = request.schema.parse(await answer(request.prompt, request.signal));
    return { output, call: {} as never };
  },
};
const firm = createTestFirm("conversations-test", ai);
const elsewhere = createTestFirm("elsewhere-conversations", ai);
const { db } = firm.owner;

// Long conversations, step by step through the API and the database: slow on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

beforeAll(async () => {
  await firm.setUp();
  await elsewhere.setUp();
  await loadPlaybook(db, firm.organizationId, playbook, {
    CCS: read("client-communication-standard.md"),
  });
  await loadRegister(db, firm.organizationId, {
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
beforeEach(async () => {
  // Every test is a first encounter with each rule (D-030), whatever ran before it.
  await db.delete(s.workItems).where(eq(s.workItems.organizationId, firm.organizationId));
  verdict = () => ({});
  answer = () => ({ kind: "wrong", reply: "That isn't what this is about." });
  asked.length = 0;
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

// --- An email with six problems, and one without -------------------------------------------

const SIGNATURE = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const DISCLAIMER = String(playbook.constants.draft_disclaimer).trim();
const email = (subject: string, body: string): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  subject,
  body,
  attachments: [],
});
/** In the order they should open: the most severe first, then by place. */
const SIX = [
  "COMM-DIS-01", // critical, about the whole text
  "COMM-CONF-03", // critical, "C-2"
  "COMM-CONF-01", // major
  "COMM-STR-01", // minor, the subject
  "COMM-TONE-02", // minor, "Thx"
  "COMM-STR-05", // minor, the signature
];
const FLAWED = email("Ledger", "Dear Ben,\nPer C-2 the total is €4,200.\n\nThx,\njunior");
const SENTENCE = "Thank you for the ledger.";
const clean = (sentence = SENTENCE) =>
  email("[TWB-FY26] Ledger", `Dear Ben,\n${sentence}\n\n${SIGNATURE}\n\n${NOTICE}`);

type Message = { author: string; level: number; source: string; text: string };
type Thread = {
  id: string;
  state: string;
  kind: string;
  level: number;
  nextLevel: number | null;
  exampleFirst: boolean;
  pending: boolean;
  outcome: string | null;
  dispute: string | null;
  messages: Message[];
  places: { id: string; kind: string; quote: string | null }[];
  section: unknown;
  rule: { id: string } | null;
};
type View = {
  checkId: string;
  status: string;
  findings: { id: string; threadId: string; kind: string; quote: string | null }[];
  threads: Thread[];
};

const answerOf = async (res: Response) => {
  expect(res.status).toBe(200);
  return (await res.json()) as View;
};
async function newId(content = FLAWED) {
  const item = { type: "email", engagement: "TWB-FY26", content };
  const res = await firm.call("junior", "POST", "/work-items", item);
  return ((await res.json()) as { id: string }).id;
}
const newest = async (id: string) =>
  answerOf(await firm.call("junior", "GET", `/work-items/${id}/check`));
/** Checks and waits for the model. */
async function check(id: string) {
  await answerOf(await firm.call("junior", "POST", `/work-items/${id}/check`));
  await firm.background.idle();
  return newest(id);
}
async function save(id: string, content: EmailContent) {
  const item = await firm.call("junior", "GET", `/work-items/${id}`);
  const { updatedAt } = (await item.json()) as { updatedAt: string };
  return firm.call("junior", "PUT", `/work-items/${id}`, { content, updatedAt });
}
async function revise(id: string, content: EmailContent) {
  await save(id, content);
  return check(id);
}
/** Saves, submits and waits for the model. */
async function submit(id: string, content?: EmailContent) {
  if (content) await save(id, content);
  await answerOf(await firm.call("junior", "POST", `/work-items/${id}/submit`));
  await firm.background.idle();
  return newest(id);
}

type Action = readonly [method: string, path: string, body?: unknown];
const level = (n: number): Action => ["PUT", "level", { level: n }];
const type = (text: string): Action => ["POST", "messages", { text }];
const FINE: Action = ["POST", "fine-as-it-is"];
const SHORT: Action = ["POST", "short-on-time"];
const dispute = (reason?: string): Action => ["POST", "dispute", reason ? { reason } : {}];
const send = (id: string, [method, path, body]: Action, who: Who = "junior") =>
  firm.call(who, method, `/threads/${id}/${path}`, body);
const act = async (id: string, action: Action) => answerOf(await send(id, action));
const refusal = async (id: string, action: Action) => {
  const res = await send(id, action);
  return [res.status, ((await res.json()) as { error: { code: string } }).error.code];
};

const threadIn = (view: View, id: string) => view.threads.find((t) => t.id === id) as Thread;
const texts = (thread: Thread) => thread.messages.map((m) => m.text);
const states = (view: View) => view.threads.map((t) => t.state);
/** The rule a conversation is about, which only the database tells. */
async function rulesOf(view: View) {
  const rows = await db.execute<{ id: string; key: string }>(sql`
    select t.id, r.key from mentor_threads t join rules r on r.id = t.rule_id`);
  const key = new Map(rows.map((row) => [row.id, row.key]));
  return view.threads.map((thread) => key.get(thread.id));
}
async function threadOf(view: View, rule: string) {
  const at = (await rulesOf(view)).indexOf(rule);
  return view.threads[at] as Thread;
}
const hurried: JudgeAnswer = (prompt) =>
  prompt.includes(ruleOf("COMM-TONE-01").statement) ? { violated: true, quote: "Hurry up" } : {};
/** One uncertain finding and nothing else. */
const oneQuestion = async () => {
  verdict = hurried;
  const id = await newId(clean("Hurry up with the ledger."));
  return { id, view: await check(id) };
};
/** Holds the model's reply back until `release` is called. */
function hold(drafted: Drafted) {
  let release = () => {};
  let started = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const isAsked = new Promise<void>((resolve) => {
    started = resolve;
  });
  answer = async () => {
    started();
    await released;
    return drafted;
  };
  return { release, isAsked };
}
const person = {
  user: { id: "", name: "junior", email: "" },
  organization: { id: "", name: "" },
  role: "junior" as const,
};
const junior = () => ({
  ...person,
  user: { ...person.user, id: firm.ids.junior },
  organization: { ...person.organization, id: firm.organizationId },
});

// -------------------------------------------------------------------------------------------

describe("which conversations open", () => {
  it("are at most three, the most severe first, then in the order of the text", async () => {
    const view = await check(await newId());
    expect(await rulesOf(view)).toEqual(SIX);
    expect(states(view)).toEqual(["open", "open", "open", "waiting", "waiting", "waiting"]);
    for (const thread of view.threads.slice(0, 3)) {
      expect(thread).toMatchObject({ level: 0, outcome: null, pending: false, dispute: null });
      expect(thread.messages).toMatchObject([{ author: "mentor", level: 0, source: "template" }]);
    }
    for (const thread of view.threads.slice(3)) {
      expect(thread).toMatchObject({ level: 0, nextLevel: null, messages: [], section: null });
    }
    expect(view.threads.slice(0, 3).map((t) => t.nextLevel)).toEqual([1, 1, 2]);
    expect(texts(view.threads[1] as Thread)).toEqual(["Take another look at the first paragraph."]);
  });

  it("are one per rule, with all its places", async () => {
    const view = await check(await newId(clean("Per C-2 and B-1 it is btw done, thx.")));
    const places = async (rule: string) => {
      const { id } = await threadOf(view, rule);
      return view.findings.filter((f) => f.threadId === id).map((f) => f.quote);
    };
    expect(view.threads).toHaveLength(2);
    expect(await places("COMM-CONF-03")).toEqual(["C-2", "B-1"]);
    expect(await places("COMM-TONE-02")).toEqual(["btw", "thx"]);
  });

  it("don't wait for the model, and a more severe late finding goes to the front", async () => {
    const id = await newId(email("Ledger", "Dear Ben,\nThe ledger is fine.\n\nThx,\njunior"));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    verdict = async (prompt) => {
      await released;
      const isAssurance = prompt.includes(ruleOf("COMM-DIS-02").statement);
      return isAssurance ? { violated: true, quote: "The ledger is fine" } : {};
    };
    const res = await firm.call("junior", "POST", `/work-items/${id}/check`);
    const first = await answerOf(res);
    const early = ["COMM-CONF-01", "COMM-STR-01", "COMM-TONE-02"];
    expect(first.status).toBe("running");
    expect(await rulesOf(first)).toEqual([...early, "COMM-STR-05"]);
    release();
    await firm.background.idle();
    const last = await newest(id);
    expect(await rulesOf(last)).toEqual([...early, "COMM-DIS-02", "COMM-STR-05"]);
    expect(states(last)).toEqual(["open", "open", "open", "waiting", "waiting"]);
  });

  it("don't change when the same text is checked again", async () => {
    const id = await newId();
    const view = await check(id);
    expect(await check(id)).toEqual(view);
  });
});

describe("the ladder", () => {
  it("goes from level 0 to the worked example, and closes as revealed", async () => {
    const view = await check(await newId());
    const [first, , , fourth] = view.threads as [Thread, Thread, Thread, Thread];
    const { id } = first;

    const one = threadIn(await act(id, level(1)), id);
    expect(one).toMatchObject({ state: "open", level: 1, nextLevel: 2, section: null, rule: null });
    expect(texts(one).at(-1)).toBe(QUESTIONS["COMM-DIS-01"]?.[0]);

    const two = threadIn(await act(id, level(2)), id);
    expect(two).toMatchObject({ state: "open", level: 2, nextLevel: 3, rule: null });
    expect(two.section).toEqual({ document: "CCS", section: "3.1" });
    expect(texts(two).at(-1)).toBe(
      "Section 3.1 of the Client Communication Standard is about this.",
    );

    const last = await act(id, level(3));
    const three = threadIn(last, id);
    const { title, statement, examples } = ruleOf("COMM-DIS-01");
    expect(three).toMatchObject({
      state: "closed",
      outcome: "revealed",
      level: 3,
      nextLevel: null,
      rule: { id: "COMM-DIS-01", title, statement, goodExample: examples.good.trim() },
    });
    expect(three.messages.map((m) => m.level)).toEqual([0, 1, 2, 3]);
    expect(texts(three).at(-1)).toContain(examples.good.trim());
    // The next waiting one opens in the same answer.
    expect(threadIn(last, fourth.id)).toMatchObject({ state: "open", level: 0 });
    expect(threadIn(last, fourth.id).messages).toHaveLength(1);
    expect(states(last)).toEqual(["open", "open", "open", "waiting", "waiting", "closed"]);
  });

  it.each([
    [0, "fixed_after_flag"],
    [1, "fixed_after_question"],
    [2, "fixed_after_pointer"],
  ])("goes from level 0 to %i to resolved: %s", async (reached, outcome) => {
    const id = await newId(clean("Per C-2 there is a question."));
    const [thread] = (await check(id)).threads as [Thread];
    for (let next = 1; next <= reached; next++) await act(thread.id, level(next));
    const view = await revise(id, clean());
    expect(view).toMatchObject({ status: "done", findings: [] });
    expect(view.threads).toMatchObject([
      { id: thread.id, state: "closed", outcome, level: reached, pending: false, rule: null },
    ]);
  });

  it("skips the question when the rule has none", async () => {
    const view = await check(await newId());
    const { id } = await threadOf(view, "COMM-CONF-01");
    expect(await refusal(id, level(1))).toEqual([409, "level_not_next"]);
    expect(threadIn(await act(id, level(2)), id)).toMatchObject({ level: 2, nextLevel: 3 });
  });

  it("can't skip a level, and shows one that was shown before only once", async () => {
    const [{ id }] = (await check(await newId())).threads as [Thread];
    expect(await refusal(id, level(2))).toEqual([409, "level_not_next"]);
    const views = await Promise.all([act(id, level(1)), act(id, level(1)), act(id, level(1))]);
    for (const view of views) expect(threadIn(view, id).messages).toHaveLength(2);
    expect(await refusal(id, level(3))).toEqual([409, "level_not_next"]);
    expect(threadIn(await act(id, level(1)), id)).toMatchObject({ level: 1, nextLevel: 2 });
    for (const wrong of [0, 4, 1.5, "2", null]) {
      const res = await send(id, ["PUT", "level", { level: wrong }]);
      expect(res.status).toBe(422);
    }
  });

  it("asks the rule's other question the next time", async () => {
    const question = async () => {
      const view = await check(await newId(clean("Per C-2 there is a question.")));
      const [{ id }] = view.threads as [Thread];
      return texts(threadIn(await act(id, level(1)), id)).at(-1);
    };
    const both = [await question(), await question(), await question()];
    expect(both[0]).not.toBe(both[1]);
    expect(both[2]).toBe(both[0]);
    expect(QUESTIONS["COMM-CONF-03"]).toEqual(expect.arrayContaining(both));
  });

  it("still helps once a conversation is closed, and keeps its outcome", async () => {
    const id = await newId(clean("Per C-2 there is a question."));
    const [thread] = (await check(id)).threads as [Thread];
    await revise(id, clean());
    for (const next of [1, 2, 3]) await act(thread.id, level(next));
    const [after] = (await newest(id)).threads;
    expect(after).toMatchObject({ level: 3, state: "closed", outcome: "fixed_after_flag" });
    expect(after?.rule?.id).toBe("COMM-CONF-03");
  });
});

describe("the first time a rule comes up", () => {
  const FIRST = clean("Per C-2 there is a question.");
  const NOWHERE = clean("The total is €4,200.");

  it("lets the junior start with the example, which closes like any other", async () => {
    const id = await newId(FIRST);
    const [thread] = (await check(id)).threads as [Thread];
    expect(thread).toMatchObject({ level: 0, nextLevel: 1, exampleFirst: true });
    const view = await act(thread.id, level(3));
    expect(view.threads).toMatchObject([
      { state: "closed", level: 3, outcome: "revealed", exampleFirst: false },
    ]);
    expect(texts(view.threads[0] as Thread).at(-1)).toContain(
      "references and terms that only the firm",
    );
    expect(await act(thread.id, level(3))).toEqual(view);
    const events = await db
      .select({ kind: s.evidenceEvents.kind, outcome: s.evidenceEvents.outcome })
      .from(s.evidenceEvents)
      .where(eq(s.evidenceEvents.threadId, thread.id));
    expect(events).toEqual([{ kind: "coaching", outcome: "revealed" }]);
  });

  it("ends the choice once they think it through, and the next time comes the question", async () => {
    const { threadId } = await begin(FIRST);
    expect(threadIn(await act(threadId, level(1)), threadId).exampleFirst).toBe(false);
    expect(await refusal(threadId, level(3))).toEqual([409, "level_not_next"]);
    const [second] = (await check(await newId(FIRST))).threads as [Thread];
    expect(second).toMatchObject({ level: 0, nextLevel: 1, exampleFirst: false });
    expect(await refusal(second.id, level(3))).toEqual([409, "level_not_next"]);
  });

  it("offers the choice before the question, also when there is no place to mark", async () => {
    const first = await begin(NOWHERE);
    const [thread] = (await newest(first.id)).threads as [Thread];
    expect(thread).toMatchObject({ level: 0, nextLevel: 1, exampleFirst: true });
    expect(texts(thread)).toEqual(["Let's look at something we haven't talked about yet."]);
    // The second time a flag would point at everything, so the question comes at once.
    const second = await begin(NOWHERE);
    const [next] = (await newest(second.id)).threads as [Thread];
    expect(next).toMatchObject({ level: 1, nextLevel: 2, exampleFirst: false });
    expect(texts(next)).toEqual([QUESTIONS["COMM-DIS-01"]?.[0]]);
    const fixed = only(await revise(second.id, clean()));
    expect(fixed).toMatchObject({ state: "closed", outcome: "fixed_after_question" });
  });

  it("stays the first when another conversation about the rule opens later", async () => {
    // Six problems: "Thx" waits, and the mentor hasn't said anything about it.
    const older = await newId();
    const waiting = await threadOf(await check(older), "COMM-TONE-02");
    expect(waiting).toMatchObject({ state: "waiting", exampleFirst: false });
    const { id, threadId } = await begin(clean("Thx for the ledger."));
    const isFirst = async () => threadIn(await newest(id), threadId).exampleFirst;
    expect(await isFirst()).toBe(true);
    // Now it gets its turn, as the second one about this rule.
    const body = `Dear Ben,\nThe total is €4,200. ${DISCLAIMER}\n\nThx,\njunior`;
    const view = await revise(older, email("[TWB-FY26] Ledger", body));
    const opened = await threadOf(view, "COMM-TONE-02");
    expect(opened).toMatchObject({ id: waiting.id, state: "open", exampleFirst: false });
    expect(await isFirst()).toBe(true);
    expect(threadIn(await check(id), threadId).exampleFirst).toBe(true);
  });

  it("is over for good, also when the earlier texts are cleared", async () => {
    const { threadId } = await begin(FIRST);
    await db
      .update(s.mentorMessages)
      .set({ body: null })
      .where(eq(s.mentorMessages.threadId, threadId));
    const [thread] = (await check(await newId(FIRST))).threads as [Thread];
    expect(thread.exampleFirst).toBe(false);
  });

  it("isn't used up by work that was submitted without a word from the mentor", async () => {
    await submit(await newId(FIRST));
    const [thread] = (await check(await newId(FIRST))).threads as [Thread];
    expect(thread.exampleFirst).toBe(true);
  });

  it("is each junior's own", async () => {
    await begin(FIRST);
    const item = { type: "email", engagement: "TWB-FY26", content: FIRST };
    const res = await firm.call("otherJunior", "POST", "/work-items", item);
    if (res.status !== 201) throw new Error(`no work for the other junior: ${res.status}`);
    const { id } = (await res.json()) as { id: string };
    const answered = await firm.call("otherJunior", "POST", `/work-items/${id}/check`);
    const [thread] = (await answerOf(answered)).threads.filter((one) => one.nextLevel === 1);
    expect(thread?.exampleFirst).toBe(true);
  });

  /** What M9.4 needs: which way a coached problem went, from the levels that are stored. */
  it("leaves the way they chose in the stored messages, also without their text", async () => {
    const ways: Record<string, string> = {};
    const thought = await begin(FIRST, 3);
    ways[thought.threadId] = "question first";
    // Another rule, so that this is a first time too.
    const shown = await begin(clean("Thx for the ledger."));
    await act(shown.threadId, level(3));
    ways[shown.threadId] = "example first";
    const typed = await begin(FIRST);
    answer = () => ({ kind: "asks_for_answer", reply: "" });
    await act(typed.threadId, type("Just show me"));
    ways[typed.threadId] = "asked for it";
    const hurry = await begin(FIRST);
    await act(hurry.threadId, SHORT);
    ways[hurry.threadId] = "short on time";
    const rows = await db.execute<{ id: string; way: string }>(sql`
      select t.id, case
        when t.outcome = 'short_on_time' then 'short on time'
        when bool_or(m.level between 1 and 2) then 'question first'
        when bool_or(m.author = 'junior') then 'asked for it'
        when bool_or(m.level = 3) then 'example first' end as way
      from mentor_threads t join mentor_messages m on m.thread_id = t.id
      where t.organization_id = ${firm.organizationId} group by t.id`);
    expect(Object.fromEntries(rows.map(({ id, way }) => [id, way]))).toEqual(ways);
  });
});

describe("after a revision", () => {
  it("a problem that is still there keeps its conversation and its level", async () => {
    const id = await newId(clean("Per C-2 there is a question."));
    const [thread] = (await check(id)).threads as [Thread];
    await act(thread.id, level(1));
    const view = await revise(id, clean("Per B-1 there is a question."));
    expect(view.threads).toMatchObject([
      { id: thread.id, state: "open", level: 1, nextLevel: 2, outcome: null },
    ]);
    expect(view.findings).toMatchObject([{ threadId: thread.id, quote: "B-1" }]);
  });

  it("one of two places fixed is not fixed", async () => {
    const id = await newId(clean("Per C-2 and B-1 there is a question."));
    await check(id);
    const view = await revise(id, clean("Per B-1 there is a question."));
    expect(view.threads).toMatchObject([{ state: "open", outcome: null }]);
  });

  it("a fixed problem makes room for a waiting one, which may be fixed as well", async () => {
    const id = await newId();
    await check(id);
    const body = `Dear Ben,\nThe total is €4,200. ${DISCLAIMER}\n\nThx,\njunior`;
    const view = await revise(id, email("[TWB-FY26] Ledger", body));
    const byRule = Object.fromEntries(
      (await rulesOf(view)).map((rule, i) => [rule, view.threads[i]?.state]),
    );
    expect(byRule).toEqual({
      "COMM-DIS-01": "closed",
      "COMM-CONF-03": "closed",
      "COMM-STR-01": "closed",
      "COMM-CONF-01": "open",
      "COMM-TONE-02": "open",
      "COMM-STR-05": "open",
    });
  });

  it("nothing closes without a result: while the model is busy, or after it failed", async () => {
    const { id, view } = await oneQuestion();
    const [thread] = view.threads as [Thread];
    await save(id, clean());
    let fail = () => {};
    const failed = new Promise<never>((_, reject) => {
      fail = () => reject(new Error("away"));
    });
    verdict = () => failed;
    const busy = await answerOf(await firm.call("junior", "POST", `/work-items/${id}/check`));
    expect(busy).toMatchObject({ status: "running", findings: [] });
    expect(busy.threads).toMatchObject([{ id: thread.id, state: "open", pending: true }]);
    fail();
    await firm.background.idle();
    const after = await newest(id);
    expect(after.status).toBe("failed");
    expect(after.threads).toMatchObject([{ state: "open", pending: true, outcome: null }]);
    verdict = () => ({});
    const done = await check(id);
    expect(done.threads).toMatchObject([
      { state: "closed", pending: false, outcome: "fixed_after_flag" },
    ]);
  });

  it("an older check that ends late changes nothing", async () => {
    const id = await newId(clean("Hurry up with the ledger."));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    verdict = async (prompt) => {
      if (!prompt.includes("Hurry up")) return {};
      await released;
      return hurried(prompt);
    };
    await firm.call("junior", "POST", `/work-items/${id}/check`);
    await save(id, clean());
    await firm.call("junior", "POST", `/work-items/${id}/check`);
    release();
    await firm.background.idle();
    expect(await newest(id)).toMatchObject({ status: "done", findings: [], threads: [] });
  });
});

const FIXED = "That works now.";
const LOOKED_AGAIN = "I looked at this again, and it's fine as it is.";
const INTERNAL = clean("Per C-2 there is a question.");
const QUESTION = QUESTIONS["COMM-CONF-03"] as string[];
/** One conversation, taken to a level. */
async function begin(content: EmailContent, reached = 0) {
  const id = await newId(content);
  const [thread] = (await check(id)).threads as [Thread];
  for (let next = 1; next <= reached; next++) await act(thread.id, level(next));
  return { id, threadId: thread.id };
}
const only = (view: View) => {
  expect(view.threads).toHaveLength(1);
  return view.threads[0] as Thread;
};
/** Without the places: those follow the newest check that found the problem. */
const talkOf = (view: View) => {
  const { places: _, ...talk } = only(view);
  return talk;
};
/** What the mentor said after the first `n` messages. */
const since = (thread: Thread, n: number) => texts(thread).slice(n);

describe("what the mentor says after a revision", () => {
  it.each([0, 1, 2])("confirms a fix after level %i in one line", async (reached) => {
    const { id } = await begin(INTERNAL, reached);
    const thread = only(await revise(id, clean()));
    expect(since(thread, reached + 1)).toEqual([FIXED]);
    expect(thread.messages.at(-1)).toMatchObject({
      ...{ author: "mentor", source: "template", level: reached },
    });
  });

  it("gives the same hint once more per level, and then nothing", async () => {
    const { id, threadId } = await begin(INTERNAL);
    const flag = "Take another look at the first paragraph.";
    const wrong = (words: string) => revise(id, clean(`${words} there is a question.`));
    expect(texts(only(await wrong("Per B-1")))).toEqual([flag, flag]);
    expect(texts(only(await wrong("Per A-1")))).toEqual([flag, flag]);

    const question = texts(only(await act(threadId, level(1)))).at(-1);
    expect(QUESTION).toContain(question);
    expect(since(only(await wrong("See C-2")), 2)).toEqual([question, question]);
    expect(since(only(await wrong("See B-1")), 2)).toEqual([question, question]);

    const pointer = texts(only(await act(threadId, level(2)))).at(-1);
    expect(since(only(await wrong("On C-2")), 4)).toEqual([pointer, pointer]);
    expect(since(only(await wrong("On B-1")), 4)).toEqual([pointer, pointer]);
  });

  it("still gives the hint again after the junior typed something", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await act(threadId, type("Is it the greeting?"));
    const thread = only(await revise(id, clean("Per B-1 there is a question.")));
    expect(since(thread, 3)).toEqual(["Take another look at the first paragraph."]);
    const again = only(await revise(id, clean("Per A-1 there is a question.")));
    expect(again.messages).toHaveLength(4);
  });

  it("confirms the old place and flags a new one of the same rule", async () => {
    const { id, threadId } = await begin(INTERNAL, 1);
    const view = await revise(id, clean("There is a question.\n\nThe ledger is at B-1."));
    const thread = only(view);
    expect(thread).toMatchObject({ id: threadId, state: "open", level: 1, outcome: null });
    expect(since(thread, 2)).toEqual([`${FIXED} Take another look at the second paragraph.`]);
    expect(view.findings).toMatchObject([{ threadId, quote: "B-1" }]);
  });

  it("starts a new conversation for a problem the fix introduced", async () => {
    const { id, threadId } = await begin(INTERNAL);
    const view = await revise(id, clean("Thx, there is a question."));
    expect(threadIn(view, threadId)).toMatchObject({
      ...{ state: "closed", outcome: "fixed_after_flag" },
    });
    const added = await threadOf(view, "COMM-TONE-02");
    expect(added).toMatchObject({ state: "open", level: 0, outcome: null });
    expect(texts(added)).toEqual(["Take another look at the first paragraph."]);
  });

  it("speaks once, although exact rules and the model report at different times", async () => {
    verdict = hurried;
    const { id } = await begin(clean("Per C-2 there is a question. Hurry up."));
    const flags = (await newest(id)).threads.map((t) => t.messages.length);
    expect(flags).toEqual([1, 1]);
    await save(id, clean("Per B-1 there is a question. Hurry up now."));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    verdict = async (prompt) => {
      await released;
      return hurried(prompt);
    };
    const busy = await answerOf(await firm.call("junior", "POST", `/work-items/${id}/check`));
    expect((await threadOf(busy, "COMM-CONF-03")).messages).toHaveLength(2);
    expect((await threadOf(busy, "COMM-TONE-01")).messages).toHaveLength(1);
    release();
    await firm.background.idle();
    const done = await newest(id);
    expect((await threadOf(done, "COMM-CONF-03")).messages).toHaveLength(2);
    expect((await threadOf(done, "COMM-TONE-01")).messages).toHaveLength(2);
  });

  it("says nothing twice when a failed check runs again", async () => {
    const { id } = await begin(INTERNAL);
    await save(id, clean("Per B-1 there is a question."));
    verdict = () => {
      throw new Error("away");
    };
    expect((await check(id)).status).toBe("failed");
    const { id: threadId } = only(await newest(id));
    // At a new level the same hint would be allowed again, but this isn't a new result.
    await act(threadId, level(1));
    verdict = () => ({});
    const view = await check(id);
    expect(view.status).toBe("done");
    expect(only(view).messages).toHaveLength(3);
  });
});

describe("a waiting problem", () => {
  it("that disappeared closes without a word, and doesn't open", async () => {
    const id = await newId();
    const first = await check(id);
    const waiting = await threadOf(first, "COMM-TONE-02");
    expect(waiting.state).toBe("waiting");
    // Every open problem stays, so nothing makes room either.
    const view = await revise(
      id,
      email("Ledger", "Dear Ben,\nPer C-2 the total is €4,200.\n\nThanks,\njunior"),
    );
    expect(threadIn(view, waiting.id)).toMatchObject({
      ...{ state: "closed", outcome: "fixed_after_flag", level: 0, messages: [] },
    });
  });

  it("that disappeared together with an open one doesn't take its place", async () => {
    const id = await newId();
    const waiting = await threadOf(await check(id), "COMM-TONE-02");
    const view = await revise(
      id,
      email("Ledger", "Dear Ben,\nThe total is €4,200.\n\nThanks,\njunior"),
    );
    expect(threadIn(view, waiting.id)).toMatchObject({ state: "closed", messages: [] });
    expect((await threadOf(view, "COMM-STR-01")).state).toBe("open");
  });

  it("isn't opened from an older check while the newest one has no result for it", async () => {
    verdict = (prompt) =>
      prompt.includes(ruleOf("COMM-TONE-01").statement) ? { violated: true, quote: "Hurry" } : {};
    const id = await newId(
      email("Ledger", "Dear Ben,\nPer C-2 it is €4,200. Hurry.\n\nThx,\njunior"),
    );
    const first = await check(id);
    const waiting = await threadOf(first, "COMM-TONE-01");
    expect(waiting.state).toBe("waiting");
    await save(id, email("Ledger", "Dear Ben,\nPer C-2 it is €4,200.\n\nThx,\njunior"));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    verdict = async () => {
      await released;
      return {};
    };
    await answerOf(await firm.call("junior", "POST", `/work-items/${id}/check`));
    // Every other conversation is finished, so there is room for it.
    for (let view = await newest(id); ; ) {
      const open = view.threads.find((thread) => thread.state === "open");
      if (!open) break;
      view = await act(open.id, level(open.nextLevel as number));
      expect(threadIn(view, waiting.id)).toMatchObject({ state: "waiting", messages: [] });
    }
    release();
    await firm.background.idle();
    expect(threadIn(await newest(id), waiting.id)).toMatchObject({
      ...{ state: "closed", outcome: "fixed_after_flag", messages: [] },
    });
  });
});

describe("a fixed problem that comes back", () => {
  it("reopens its conversation at the same level, with an ordinary flag", async () => {
    const { id, threadId } = await begin(INTERNAL, 1);
    await revise(id, clean());
    const back = only(await revise(id, clean("Per B-1 there is a question.")));
    expect(back).toMatchObject({ id: threadId, state: "open", level: 1, outcome: null });
    expect(since(back, 2)).toEqual([FIXED, "Take another look at the first paragraph."]);
    const [row] = await db.select().from(s.mentorThreads).where(eq(s.mentorThreads.id, threadId));
    expect(row?.closedAt).toBeNull();
    // Still wrong after coming back: the hint of its level, which was given once so far.
    const question = texts(back)[1];
    const wrong = only(await revise(id, clean("Per A-1 there is a question.")));
    expect(since(wrong, 4)).toEqual([question]);
    expect(only(await revise(id, clean("Per C-2 there is a question."))).messages).toHaveLength(5);
    const fixed = only(await revise(id, clean("Good news.")));
    expect(fixed).toMatchObject({ state: "closed", outcome: "fixed_after_question" });
  });

  it("waits for its turn like any other", async () => {
    const { id, threadId } = await begin(clean("Thx, there is a question."));
    await revise(id, clean());
    // Three others are more severe than this one.
    const view = await revise(id, FLAWED);
    expect(states(view).filter((state) => state === "open")).toHaveLength(3);
    const back = threadIn(view, threadId);
    expect(back).toMatchObject({ state: "waiting", outcome: null });
    expect(back.messages).toHaveLength(2);
    // Gone again before the mentor came back to it: nothing is said.
    const gone = threadIn(
      await revise(id, { ...FLAWED, body: "Dear Ben,\nPer C-2: €4." }),
      threadId,
    );
    expect(gone).toMatchObject({ state: "closed", outcome: "fixed_after_flag" });
    expect(gone.messages).toHaveLength(2);
  });

  it("stays closed when the junior saw the worked example", async () => {
    const { id } = await begin(INTERNAL, 3);
    await revise(id, clean());
    const back = only(await revise(id, clean("Per B-1 there is a question.")));
    expect(back).toMatchObject({ state: "closed", outcome: "revealed" });
    expect(back.messages).toHaveLength(4);
  });

  it("counts as revealed when they read the worked example after the fix", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, clean());
    for (const next of [1, 2, 3]) await act(threadId, level(next));
    const back = only(await revise(id, clean("Per B-1 there is a question.")));
    expect(back).toMatchObject({ state: "closed", level: 3, outcome: "revealed" });
    expect(back.messages).toHaveLength(5);
  });
});

describe("when the model changes its mind", () => {
  const RUDE = "Hurry up with the ledger.";
  const other = (sentence: string) =>
    ({ ...clean(sentence), subject: "[TWB-FY26] The ledger" }) as EmailContent;

  it("on text that didn't change, that isn't a fix", async () => {
    verdict = hurried;
    const { id } = await begin(clean(RUDE));
    verdict = () => ({});
    const thread = only(await revise(id, other(RUDE)));
    expect(thread).toMatchObject({ state: "closed", outcome: "fine_as_it_is" });
    expect(since(thread, 1)).toEqual([LOOKED_AGAIN]);
  });

  it("a sentence added next to it is a real fix", async () => {
    verdict = hurried;
    const { id } = await begin(clean(RUDE));
    verdict = () => ({});
    const thread = only(await revise(id, clean(`${RUDE} Sorry to ask at such short notice.`)));
    expect(thread).toMatchObject({ state: "closed", outcome: "fixed_after_flag" });
    expect(since(thread, 1)).toEqual([FIXED]);
  });

  it("about a waiting one, it says nothing", async () => {
    verdict = hurried;
    const body = "Dear Ben,\nPer C-2 it is €4,200.\n\nHurry up.\n\nThx,\njunior";
    const id = await newId(email("Ledger", body));
    const waiting = await threadOf(await check(id), "COMM-TONE-01");
    expect(waiting.state).toBe("waiting");
    verdict = () => ({});
    const view = await revise(id, email("Ledgers", body));
    expect(threadIn(view, waiting.id)).toMatchObject({
      ...{ state: "closed", outcome: "fine_as_it_is", messages: [] },
    });
  });

  it("about the place, on text that didn't change, it confirms nothing", async () => {
    verdict = hurried;
    const text = `${RUDE}\n\nWe need it now.`;
    const { id } = await begin(clean(text));
    verdict = (prompt) =>
      prompt.includes(ruleOf("COMM-TONE-01").statement)
        ? { violated: true, quote: "We need it now" }
        : {};
    const thread = only(await revise(id, other(text)));
    expect(thread.state).toBe("open");
    expect(since(thread, 1)).toEqual([]);
  });

  it("repeats a hint only once the junior tried, not while they fix something else", async () => {
    verdict = hurried;
    const { id } = await begin(clean(RUDE));
    expect(since(only(await revise(id, other(RUDE))), 1)).toEqual([]);
    verdict = (prompt) =>
      prompt.includes(ruleOf("COMM-TONE-01").statement)
        ? { violated: true, quote: "Be quick" }
        : {};
    const thread = only(await revise(id, clean("Be quick with the ledger.")));
    expect(thread.state).toBe("open");
    // That it isn't sure was said at the start, and isn't said again.
    expect(thread.messages[0]?.text).toContain("Could you look at the first paragraph again?");
    expect(since(thread, 1)).toEqual(["Could you look at the first paragraph again?"]);
  });
});

describe("submitting", () => {
  it("closes open and waiting conversations as overridden, without a word", async () => {
    const id = await newId();
    const before = await check(id);
    const view = await submit(id);
    expect(view.threads).toHaveLength(6);
    for (const thread of view.threads) {
      expect(thread).toMatchObject({ state: "closed", outcome: "overridden" });
      expect(thread.messages).toEqual(threadIn(before, thread.id).messages);
    }
    // Help still works, and opens nothing.
    const [{ id: threadId }] = before.threads as [Thread];
    expect(threadIn(await act(threadId, level(1)), threadId)).toMatchObject({
      ...{ state: "closed", outcome: "overridden", level: 1 },
    });
  });

  it("opens nothing for a problem that is new, or for work that was never checked", async () => {
    const view = await submit(await newId());
    expect(view.threads).toHaveLength(6);
    for (const thread of view.threads) {
      expect(thread).toMatchObject({ state: "closed", outcome: "overridden", messages: [] });
    }
  });

  it.each([
    [0, "fixed_after_flag"],
    [1, "fixed_after_question"],
    [2, "fixed_after_pointer"],
  ])("counts what was fixed after level %i as %s", async (reached, outcome) => {
    const { id } = await begin(INTERNAL, reached);
    const thread = only(await submit(id, clean()));
    expect(thread).toMatchObject({ state: "closed", outcome });
    expect(since(thread, reached + 1)).toEqual([FIXED]);
  });

  it("gives an uncertain question that is still open no outcome that counts", async () => {
    const { id } = await oneQuestion();
    const thread = only(await submit(id));
    expect(thread).toMatchObject({ state: "closed", outcome: "fine_as_it_is" });
    expect(thread.messages).toHaveLength(1);
  });

  it("doesn't count a problem as fixed that came back", async () => {
    const { id } = await begin(INTERNAL);
    await revise(id, clean());
    const thread = only(await submit(id, INTERNAL));
    expect(thread).toMatchObject({ state: "closed", outcome: "overridden" });
    expect(thread.messages).toHaveLength(2);
  });

  it("keeps the outcome of what was revealed or fine as it is", async () => {
    const { id } = await begin(INTERNAL, 3);
    expect(only(await submit(id))).toMatchObject({ outcome: "revealed" });
    const { id: other, view } = await oneQuestion();
    await act(only(view).id, FINE);
    expect(only(await submit(other))).toMatchObject({ outcome: "fine_as_it_is" });
  });

  it("waits for a result, and opens nothing meanwhile", async () => {
    verdict = hurried;
    const content = email("Ledger", "Dear Ben,\nPer C-2 it is €4,200. Hurry up.\n\nThx,\njunior");
    const id = await newId(content);
    const waiting = await threadOf(await check(id), "COMM-TONE-01");
    verdict = () => {
      throw new Error("away");
    };
    const failed = await submit(id);
    expect(failed.status).toBe("failed");
    expect(states(failed)).toEqual(["waiting", ...Array(6).fill("closed")]);
    const closed = failed.threads.at(-1) as Thread;
    const after = await act(closed.id, level(closed.nextLevel as number));
    expect(threadIn(after, waiting.id)).toMatchObject({ state: "waiting", messages: [] });
    verdict = hurried;
    expect(threadIn(await check(id), waiting.id)).toMatchObject({
      ...{ state: "closed", outcome: "fine_as_it_is", messages: [] },
    });
  });
});

describe("typing back", () => {
  const start = async () => {
    const view = await check(await newId());
    return (view.threads[0] as Thread).id;
  };

  it("stores the message and the reply, at the same level", async () => {
    const id = await start();
    const thread = threadIn(await act(id, type("  Is it the greeting?  ")), id);
    expect(thread.messages.slice(1)).toMatchObject([
      { author: "junior", level: 0, source: "typed", text: "Is it the greeting?" },
      {
        author: "mentor",
        level: 0,
        source: "template",
        text: "That isn't it: this is about what a reader might do with what this email says. Want a question to think about?",
      },
    ]);
    expect(thread).toMatchObject({ state: "open", level: 0, nextLevel: 1 });
    // The model gets what was said before, and the new message only once.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("something we haven't talked about yet.");
    expect(asked[0]?.split("Is it the greeting?")).toHaveLength(2);
  });

  it("goes one level up when they don't know", async () => {
    const id = await start();
    answer = () => ({ kind: "doesnt_know", reply: "" });
    const view = await act(id, type("no idea"));
    expect(threadIn(view, id)).toMatchObject({ level: 1, state: "open" });
    expect(texts(threadIn(view, id)).at(-1)).toBe(`That's fine. ${QUESTIONS["COMM-DIS-01"]?.[0]}`);
  });

  it("shows the worked example when they ask for the answer, and opens the next", async () => {
    const id = await start();
    answer = () => ({ kind: "asks_for_answer", reply: "" });
    const view = await act(id, type("just tell me"));
    expect(threadIn(view, id)).toMatchObject({ level: 3, state: "closed", outcome: "revealed" });
    expect(states(view).filter((state) => state === "open")).toHaveLength(3);
  });

  it("takes 1 to 2,000 characters", async () => {
    const id = await start();
    for (const text of ["", "   ", "x".repeat(2001), 5, undefined]) {
      const res = await send(id, ["POST", "messages", { text }]);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: { code: "invalid_input", fields: ["text"] } });
    }
    expect(asked).toEqual([]);
    await act(id, type("x".repeat(2000)));
  });

  it("answers a double click once", async () => {
    const id = await start();
    const { release, isAsked } = hold({ kind: "doesnt_know", reply: "" });
    const first = act(id, type("no idea"));
    await isAsked;
    // Answered at once, without the reply that is on its way.
    const second = threadIn(await act(id, type("no idea")), id);
    expect(second.messages).toHaveLength(2);
    release();
    expect(threadIn(await first, id)).toMatchObject({ level: 1 });
    expect(threadIn(await first, id).messages).toHaveLength(3);
    expect(asked).toHaveLength(1);
  });

  it("answers a message that never got its reply when it is sent again", async () => {
    const id = await start();
    const { organizationId } = firm;
    await db.insert(s.mentorMessages).values({
      ...{ organizationId, juniorId: firm.ids.junior, threadId: id },
      ...{ author: "junior", level: 0, source: "typed", body: "Is it the total?" },
      createdAt: new Date(Date.now() + 1000),
    });
    // The clock of the last message, not a wait: it was typed a minute ago.
    await db.execute(sql`update mentor_messages set created_at = created_at - interval '1 minute'
      where thread_id = ${id}`);
    const thread = threadIn(await act(id, type("Is it the total?")), id);
    expect(thread.messages.map((m) => m.author)).toEqual(["mentor", "junior", "mentor"]);
    expect(asked[0]?.split("Is it the total?")).toHaveLength(2);
  });

  it("offers the next step when the model fails, and logs nothing they wrote", async () => {
    const id = await start();
    answer = () => {
      throw new Error("away");
    };
    const thread = threadIn(await act(id, type("Is it the total?")), id);
    expect(thread.messages.at(-1)).toMatchObject({
      source: "template",
      text: "I can't answer that right now. Want a question to think about?",
    });
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0])).toContain(id);
    expect(String(log.mock.calls)).not.toContain("the total");
  });

  it("stops waiting for the model in time for an answer within 5 seconds", async () => {
    expect(REPLY_LIMIT_MS).toBeLessThan(5000);
    const id = await start();
    const limit = new AbortController();
    answer = (_, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason));
        limit.abort(new DOMException("too long", "TimeoutError"));
      });
    const view = await sendMessage(firm.main.db, ai, junior(), id, "Hm?", limit.signal);
    const thread = view.threads.find((t) => t.id === id);
    expect(thread?.messages.at(-1)).toMatchObject({ source: "template", level: 0 });
    expect(String(log.mock.calls[0])).toContain("TimeoutError");
  });
});

describe("a reply that comes late", () => {
  const startTyping = async (drafted: Drafted) => {
    const itemId = await newId(clean("Per C-2 there is a question."));
    const [{ id }] = (await check(itemId)).threads as [Thread];
    const { release, isAsked } = hold(drafted);
    const typed = act(id, type("hm"));
    await isAsked;
    const finish = async () => {
      release();
      return threadIn(await typed, id);
    };
    return { itemId, id, finish };
  };

  it("is dropped when the junior took the next step meanwhile", async () => {
    for (const kind of ["wrong", "doesnt_know"]) {
      const { id, finish } = await startTyping({ kind, reply: "Not that." });
      await act(id, level(1));
      const thread = await finish();
      expect(thread).toMatchObject({ level: 1, state: "open" });
      expect(thread.messages.map((m) => m.source)).toEqual(["template", "typed", "template"]);
    }
  });

  it("still gives the answer they asked for", async () => {
    const { id, finish } = await startTyping({ kind: "asks_for_answer", reply: "" });
    await act(id, level(1));
    expect(await finish()).toMatchObject({ level: 3, state: "closed", outcome: "revealed" });
  });

  it("adds nothing to a conversation that closed", async () => {
    const { itemId, finish } = await startTyping({ kind: "asks_for_answer", reply: "" });
    await revise(itemId, clean());
    const thread = await finish();
    expect(thread).toMatchObject({ level: 0, state: "closed", outcome: "fixed_after_flag" });
    expect(thread.messages.map((m) => m.source)).toEqual(["template", "typed", "template"]);
    expect(texts(thread).at(-1)).toBe(FIXED);
  });

  it("adds nothing to one that was already revealed", async () => {
    const { id, finish } = await startTyping({ kind: "asks_for_answer", reply: "" });
    for (const next of [1, 2, 3]) await act(id, level(next));
    const thread = await finish();
    expect(thread.messages.filter((m) => m.level === 3)).toHaveLength(1);
  });

  it("two at once don't go up two levels", async () => {
    const [{ id }] = (await check(await newId())).threads as [Thread];
    const { release, isAsked } = hold({ kind: "doesnt_know", reply: "" });
    const first = act(id, type("no idea"));
    await isAsked;
    const second = act(id, type("really no idea"));
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    release();
    await Promise.all([first, second]);
    const [thread] = await db.select().from(s.mentorThreads).where(eq(s.mentorThreads.id, id));
    expect(thread?.level).toBe(1);
  });
});

describe("fine as it is", () => {
  it("closes an uncertain question for good, and counts nowhere", async () => {
    const { id, view } = await oneQuestion();
    const [thread] = view.threads as [Thread];
    expect(thread).toMatchObject({ kind: "question", state: "open" });
    expect(texts(thread)[0]).toMatch(/^I'm not sure that this is a problem\./);
    const closed = await act(thread.id, FINE);
    expect(closed.threads).toMatchObject([{ state: "closed", outcome: "fine_as_it_is" }]);
    expect(await act(thread.id, FINE)).toEqual(closed);
    // The next check still finds it, and the mentor doesn't bring it up again.
    const later = await revise(id, clean("Hurry up with the ledger, please."));
    expect(later.findings).toMatchObject([{ threadId: thread.id }]);
    expect(later.threads).toMatchObject([{ state: "closed", outcome: "fine_as_it_is" }]);
    const events = await db
      .select()
      .from(s.evidenceEvents)
      .where(eq(s.evidenceEvents.threadId, thread.id));
    expect(events).toEqual([]);
  });

  it("is not for a problem the checker is sure of", async () => {
    const [{ id }] = (await check(await newId())).threads as [Thread];
    expect(await refusal(id, FINE)).toEqual([409, "not_a_question"]);
  });
});

describe("the state of a conversation", () => {
  it("limits what the junior can do", async () => {
    const view = await check(await newId());
    const { id } = view.threads.at(-1) as Thread;
    expect(await refusal(id, level(1))).toEqual([409, "thread_waiting"]);
    expect(await refusal(id, type("hm"))).toEqual([409, "thread_waiting"]);

    const open = (view.threads[0] as Thread).id;
    const disputed = (view.threads[1] as Thread).id;
    await act(disputed, dispute());
    expect(await refusal(disputed, level(1))).toEqual([409, "thread_disputed"]);
    expect(await refusal(disputed, type("hm"))).toEqual([409, "thread_disputed"]);

    for (const next of [1, 2, 3]) await act(open, level(next));
    expect(await refusal(open, type("hm"))).toEqual([409, "thread_closed"]);
    expect(asked).toEqual([]);
  });

  it("never has more than three open, also when two close at the same moment", async () => {
    const itemId = await newId();
    const [a, b] = (await check(itemId)).threads as [Thread, Thread];
    for (const { id } of [a, b]) for (const next of [1, 2]) await act(id, level(next));
    await Promise.all([act(a.id, level(3)), act(b.id, level(3))]);
    const view = await newest(itemId);
    expect(states(view)).toEqual(["open", "open", "open", "waiting", "closed", "closed"]);
    for (const thread of view.threads.slice(0, 3)) expect(thread.messages).toHaveLength(1);
  });

  it("can't change once the work item is closed", async () => {
    const itemId = await newId();
    const [{ id }] = (await check(itemId)).threads as [Thread];
    await db.update(s.workItems).set({ status: "closed" }).where(eq(s.workItems.id, itemId));
    for (const action of [level(1), type("hm"), FINE, SHORT, dispute("No.")]) {
      expect(await refusal(id, action)).toEqual([409, "work_item_closed"]);
    }
    expect((await newest(itemId)).threads).toHaveLength(6);
  });
});

describe("what a conversation reveals", () => {
  const wordsOf = ({ check: how, ...rule }: Rule) => [
    ...[rule.id, rule.title, rule.statement, rule.skill, rule.examples.good.trim()],
    ...[how.type, how.type === "ai_judged" ? how.criterion : how.function],
  ];

  it("nothing in any answer names a rule before its level 3", async () => {
    verdict = hurried;
    const itemId = await newId(
      email("Ledger", "Dear Ben,\nPer C-2 it is €4,200. Hurry up.\n\nThx,\njunior"),
    );
    const ids = await db.execute<{ id: string }>(sql`select id from rules union all
      select id from rule_versions union all select id from skills`);
    const revealed = new Set<string>();
    const expectSilence = (view: View) => {
      const text = JSON.stringify(view).toLowerCase();
      for (const rule of playbook.rules) {
        if (revealed.has(rule.id)) continue;
        for (const word of wordsOf(rule)) {
          expect(text).not.toContain(JSON.stringify(word).slice(1, -1).toLowerCase());
        }
      }
      for (const word of ["severity", "critical", "major", "minor", "confidence", "criterion"]) {
        expect(text).not.toContain(word);
      }
      expect(text).not.toContain("skill");
      for (const row of ids) expect(text).not.toContain(row.id);
      for (const thread of view.threads) {
        expect(thread.rule === null, thread.id).toBe(thread.level < 3);
        expect(thread.section === null, thread.id).toBe(thread.level < 2);
      }
    };

    let view = await check(itemId);
    expect(view.threads).toHaveLength(7);
    expectSilence(view);
    // Still wrong, fixed, a new place, back again, and the model changing its mind.
    const other = email("Ledger", "Dear Ben,\nPer B-1 it is €4,200.\n\nHurry up.\n\nThx,\njunior");
    for (const [content, judged] of [
      [other, hurried],
      [clean("The ledger is here.\n\nHurry up. See C-2."), hurried],
      [clean("The ledgers are here.\n\nHurry up."), hurried],
      [clean("The ledger is here.\n\nHurry up."), () => ({})],
    ] as const) {
      verdict = judged;
      view = await revise(itemId, content);
      expectSilence(view);
    }
    expect(states(view)).toEqual(Array(7).fill("closed"));

    verdict = hurried;
    const second = await newId(other);
    view = await check(second);
    expect(view.threads).toHaveLength(7);
    expectSilence(view);
    // Every conversation, level by level, until none is left.
    for (let next = view.threads[0]; next?.state === "open"; next = view.threads[0]) {
      if (next.nextLevel === 3) revealed.add((await rulesOf(view))[0] as string);
      view = await act(next.id, level(next.nextLevel as number));
      expectSilence(view);
    }
    expect(states(view)).toEqual(Array(7).fill("closed"));
    expect(revealed.size).toBe(7);
  });

  it("nothing to a manager, after a revision and after submitting", async () => {
    const { id, threadId } = await begin(INTERNAL, 1);
    await revise(id, clean("Per B-1 there is a question."));
    await submit(id);
    for (const who of ["manager", "otherManager"] as const) {
      const answers = await Promise.all([
        firm.call(who, "GET", `/work-items/${id}/check`),
        firm.call(who, "GET", `/work-items/${id}`),
        firm.call(who, "GET", "/work-items"),
        send(threadId, level(2), who),
      ]);
      expect(answers.map((res) => res.status)).toEqual([403, 403, 403, 403]);
      const manager = {
        ...junior(),
        user: { ...person.user, id: firm.ids[who] },
        role: "manager" as const,
      };
      const seen = await asPerson(firm.main.db, manager, async (tx) => [
        ...(await tx.select().from(s.mentorThreads)),
        ...(await tx.select().from(s.mentorMessages)),
        ...(await tx.select().from(s.findings)),
      ]);
      expect(seen).toEqual([]);
    }
  });

  it("says where the problem was, also once a later check finds it fixed", async () => {
    const id = await newId();
    const { id: thx } = await threadOf(await check(id), "COMM-TONE-02");
    const before = threadIn(await newest(id), thx).places;
    expect(before).toMatchObject([{ kind: "problem", quote: "Thx" }]);
    const now = threadIn(await revise(id, clean()), thx);
    expect(now).toMatchObject({ state: "closed", places: before });
    // No more than a finding says: nothing that names the rule.
    expect(Object.keys(before[0] as object).sort()).toEqual(
      ["id", "kind", "location", "quote", "span"].sort(),
    );
  });

  it("has exactly the fields of the contract", async () => {
    const [thread] = (await check(await newId())).threads as [Thread];
    expect(Object.keys(thread).sort()).toEqual(
      [
        ...["id", "state", "kind", "level", "nextLevel", "pending", "outcome", "dispute"],
        ...["exampleFirst", "messages", "section", "rule", "places"],
      ].sort(),
    );
    expect(Object.keys(thread.messages[0] as Message).sort()).toEqual(
      ["author", "createdAt", "id", "level", "source", "text"].sort(),
    );
  });
});

describe("who can take part", () => {
  it.each([level(1), type("hm"), FINE, SHORT, dispute("No.")].map((action) => ({ action })))(
    "$action.0 $action.1 is for the junior who owns it",
    async ({ action }) => {
      const itemId = await newId();
      const view = await check(itemId);
      const [{ id }] = view.threads as [Thread];
      const errorOf = async (res: Response) => [res.status, await res.json()];
      const notFound = [404, { error: { code: "thread_not_found" } }];
      const [method, path, body] = action;
      expect(await errorOf(await send(id, action, "otherJunior"))).toEqual(notFound);
      const other = await elsewhere.call("junior", method, `/threads/${id}/${path}`, body);
      expect(await errorOf(other)).toEqual(notFound);
      for (const who of ["manager", "otherManager", "admin", "outsider"] as const) {
        expect(await errorOf(await send(id, action, who))).toEqual([
          403,
          { error: { code: "forbidden" } },
        ]);
      }
      const nobody = await firm.app.request(`/threads/${id}/${path}`, { method });
      expect(nobody.status).toBe(401);
      expect(await errorOf(await send("not-an-id", action))).toEqual(notFound);
      expect(await newest(itemId)).toEqual(view);
      expect(asked).toEqual([]);
    },
  );
});

const THANKS = "An admin will look at this. You can carry on with your work.";
const disputesOf = (view: View) =>
  db
    .select({
      findingId: s.disputes.findingId,
      reason: s.disputes.reason,
      status: s.disputes.status,
    })
    .from(s.disputes)
    .innerJoin(s.findings, eq(s.findings.id, s.disputes.findingId))
    .where(eq(s.findings.checkId, view.checkId));

describe("short on time", () => {
  it("shows the worked example at once, closes, and opens the next", async () => {
    const view = await check(await newId());
    const [{ id }, , , fourth] = view.threads as [Thread, Thread, Thread, Thread];
    const after = await act(id, SHORT);
    const thread = threadIn(after, id);
    expect(thread).toMatchObject({
      ...{ state: "closed", outcome: "short_on_time", level: 3, nextLevel: null, dispute: null },
      rule: { id: "COMM-DIS-01" },
      section: { document: "CCS", section: "3.1" },
    });
    // No question asked, and nothing said about it.
    expect(thread.messages.map((m) => m.level)).toEqual([0, 3]);
    expect(texts(thread).at(-1)).toContain(ruleOf("COMM-DIS-01").examples.good.trim());
    expect(threadIn(after, fourth.id)).toMatchObject({ state: "open", level: 0 });
    expect(states(after)).toEqual(["open", "open", "open", "waiting", "waiting", "closed"]);
  });

  it("works on a waiting one, and takes nobody's place", async () => {
    const view = await check(await newId());
    const { id } = view.threads[4] as Thread;
    const after = await act(id, SHORT);
    expect(threadIn(after, id)).toMatchObject({ state: "closed", outcome: "short_on_time" });
    expect(threadIn(after, id).messages.map((m) => m.level)).toEqual([3]);
    expect(states(after)).toEqual(["open", "open", "open", "waiting", "waiting", "closed"]);
    expect(after.threads.slice(0, 3)).toEqual(view.threads.slice(0, 3));
  });

  it("works on an uncertain question", async () => {
    const { view } = await oneQuestion();
    const thread = only(await act(only(view).id, SHORT));
    expect(thread).toMatchObject({ state: "closed", outcome: "short_on_time", level: 3 });
    expect(texts(thread).at(-1)).toMatch(/^Would something like this work better\?/);
  });

  it("shows the fix of a disputed one, which stays disputed", async () => {
    const { threadId } = await begin(INTERNAL);
    await act(threadId, dispute());
    const thread = only(await act(threadId, SHORT));
    expect(thread).toMatchObject({ state: "disputed", dispute: "open", outcome: null, level: 3 });
    expect(thread.messages.map((m) => m.level)).toEqual([0, 0, 3]);
    expect(only(await act(threadId, SHORT))).toEqual(thread);
  });

  it("shows the fix of a closed one, which keeps its outcome", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, clean());
    const thread = only(await act(threadId, SHORT));
    expect(thread).toMatchObject({ state: "closed", outcome: "fixed_after_flag", level: 3 });
    expect(only(await act(threadId, SHORT))).toEqual(thread);
  });

  it("changes nothing the second time, or after the worked example", async () => {
    const view = await check(await newId());
    const [{ id }] = view.threads as [Thread];
    const once = await act(id, SHORT);
    expect(await act(id, SHORT)).toEqual(once);
    const { threadId } = await begin(INTERNAL, 3);
    const thread = only(await act(threadId, SHORT));
    expect(thread).toMatchObject({ state: "closed", outcome: "revealed" });
    expect(thread.messages).toHaveLength(4);
  });

  it("counts once when pressed twice at the same moment", async () => {
    const itemId = await newId();
    const [{ id }] = (await check(itemId)).threads as [Thread];
    await Promise.all([act(id, SHORT), act(id, SHORT), act(id, SHORT)]);
    const view = await newest(itemId);
    expect(threadIn(view, id).messages.map((m) => m.level)).toEqual([0, 3]);
    expect(states(view)).toEqual(["open", "open", "open", "waiting", "waiting", "closed"]);
  });

  it("drops a reply that was on its way", async () => {
    const { threadId } = await begin(INTERNAL);
    const { release, isAsked } = hold({ kind: "asks_for_answer", reply: "" });
    const typed = act(threadId, type("hm"));
    await isAsked;
    await act(threadId, SHORT);
    release();
    const thread = only(await typed);
    expect(thread).toMatchObject({ outcome: "short_on_time" });
    expect(thread.messages.filter((m) => m.level === 3)).toHaveLength(1);
  });

  it("stays closed when the problem is fixed, comes back or is submitted", async () => {
    const { id, threadId } = await begin(INTERNAL, 1);
    const closed = talkOf(await act(threadId, SHORT));
    for (const sentence of ["Per B-1 it is done.", SENTENCE, "Per C-2 it is done."]) {
      expect(talkOf(await revise(id, clean(sentence)))).toEqual(closed);
    }
    expect(talkOf(await submit(id))).toEqual(closed);
  });
});

describe("a dispute", () => {
  it("stops the mentor, keeps the reason and opens the next", async () => {
    const view = await check(await newId());
    const [{ id }, , , fourth] = view.threads as [Thread, Thread, Thread, Thread];
    await act(id, level(1));
    const after = await act(id, dispute("  This one is internal.  "));
    expect(threadIn(after, id)).toMatchObject({
      ...{ state: "disputed", dispute: "open", outcome: null, level: 1, nextLevel: null },
      ...{ rule: null, section: null },
    });
    expect(threadIn(after, id).messages.at(-1)).toMatchObject({
      ...{ author: "mentor", level: 1, source: "template", text: THANKS },
    });
    expect(threadIn(after, fourth.id)).toMatchObject({ state: "open", level: 0 });
    expect(states(after)).toEqual(["open", "open", "open", "waiting", "waiting", "disputed"]);
    const finding = view.findings.find((f) => f.threadId === id);
    expect(await disputesOf(view)).toEqual([
      { findingId: finding?.id, reason: "This one is internal.", status: "open" },
    ]);
    // The junior wrote it for the admin; no answer repeats it.
    expect(JSON.stringify(after)).not.toContain("internal");
  });

  it("works on a waiting one, and takes nobody's place", async () => {
    const view = await check(await newId());
    const { id } = view.threads[4] as Thread;
    const after = await act(id, dispute());
    expect(threadIn(after, id)).toMatchObject({ state: "disputed", dispute: "open", level: 0 });
    expect(texts(threadIn(after, id))).toEqual([THANKS]);
    expect(states(after)).toEqual(["open", "open", "open", "waiting", "waiting", "disputed"]);
  });

  it("is one per conversation, about its first place", async () => {
    const id = await newId(clean("Per C-2 and B-1 there is a question."));
    const view = await check(id);
    await act(only(view).id, dispute());
    const first = view.findings.find((f) => f.quote === "C-2");
    expect(await disputesOf(view)).toEqual([
      { findingId: first?.id, reason: null, status: "open" },
    ]);
  });

  it("changes nothing the second time, also after a revision", async () => {
    const { id, threadId } = await begin(INTERNAL);
    const once = await act(threadId, dispute("First."));
    expect(await act(threadId, dispute("Second."))).toEqual(once);
    const later = await revise(id, clean("Per B-1 there is a question."));
    expect(await act(threadId, dispute("Third."))).toEqual(later);
    expect(await disputesOf(once)).toMatchObject([{ reason: "First." }]);
    expect(await disputesOf(later)).toEqual([]);
  });

  it("is stored once when sent twice at the same moment", async () => {
    const itemId = await newId();
    const [{ id }] = (await check(itemId)).threads as [Thread];
    await Promise.all([act(id, dispute("a")), act(id, dispute("b")), act(id, dispute("c"))]);
    const view = await newest(itemId);
    expect(texts(threadIn(view, id)).filter((text) => text === THANKS)).toHaveLength(1);
    expect(await disputesOf(view)).toHaveLength(1);
    expect(states(view)).toEqual(["open", "open", "open", "waiting", "waiting", "disputed"]);
  });

  it("and short on time at the same moment both count, in either order", async () => {
    const { threadId } = await begin(INTERNAL);
    await Promise.all([act(threadId, SHORT), act(threadId, dispute())]);
    const thread = only(await act(threadId, SHORT));
    expect(thread).toMatchObject({ level: 3, dispute: "open" });
    expect([
      ["closed", "short_on_time"],
      ["disputed", null],
    ]).toContainEqual([thread.state, thread.outcome]);
    expect(thread.messages).toHaveLength(3);
  });

  it("on a closed one keeps its state and its outcome, and help still works", async () => {
    const { id, threadId } = await begin(INTERNAL);
    await revise(id, clean());
    const thread = only(await act(threadId, dispute("It was fine.")));
    expect(thread).toMatchObject({
      ...{ state: "closed", outcome: "fixed_after_flag", dispute: "open", nextLevel: 1 },
    });
    expect(texts(thread).at(-1)).toBe(THANKS);
    expect(only(await act(threadId, dispute("Again.")))).toEqual(thread);
    expect(only(await act(threadId, level(1)))).toMatchObject({
      ...{ state: "closed", outcome: "fixed_after_flag", dispute: "open", level: 1 },
    });
  });

  it("stays as it is when the work is checked again and submitted", async () => {
    const { id, threadId } = await begin(INTERNAL, 1);
    const disputed = talkOf(await act(threadId, dispute()));
    for (const sentence of ["Per B-1 it is done.", SENTENCE, "Per C-2 it is done."]) {
      expect(talkOf(await revise(id, clean(sentence)))).toEqual(disputed);
    }
    expect(talkOf(await submit(id))).toEqual(disputed);
  });

  it.each([0, 3] as const)(
    "on a fixed one keeps it closed when the problem comes back, at level %i",
    async (reached) => {
      const { id, threadId } = await begin(INTERNAL);
      await revise(id, clean());
      if (reached === 3) await act(threadId, SHORT);
      const thread = talkOf(await act(threadId, dispute()));
      expect(talkOf(await revise(id, INTERNAL))).toEqual(thread);
      expect(talkOf(await submit(id))).toEqual(thread);
    },
  );

  it("doesn't take a place from the others in later checks", async () => {
    const id = await newId();
    const [{ id: threadId }] = (await check(id)).threads as [Thread];
    await act(threadId, dispute());
    const view = await revise(id, { ...FLAWED, body: `${FLAWED.body}\nAudit Intern` });
    expect(states(view)).toEqual(["open", "open", "open", "waiting", "waiting", "disputed"]);
  });

  it("drops a reply that was on its way, also the worked example", async () => {
    const { threadId } = await begin(INTERNAL);
    const { release, isAsked } = hold({ kind: "asks_for_answer", reply: "" });
    const typed = act(threadId, type("just tell me"));
    await isAsked;
    await act(threadId, dispute());
    release();
    const thread = only(await typed);
    expect(thread).toMatchObject({ state: "disputed", level: 0 });
    expect(texts(thread).at(-1)).toBe(THANKS);
  });

  it("refuses 'fine as it is' on a disputed question", async () => {
    const { view } = await oneQuestion();
    await act(only(view).id, dispute());
    expect(await refusal(only(view).id, FINE)).toEqual([409, "thread_disputed"]);
  });

  it("takes a reason of up to 1,000 characters, or none", async () => {
    const { threadId } = await begin(INTERNAL);
    for (const reason of ["x".repeat(1001), 5, null]) {
      const res = await send(threadId, ["POST", "dispute", { reason }]);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: { code: "invalid_input", fields: ["reason"] } });
    }
    const view = await act(threadId, ["POST", "dispute", { reason: "   " }]);
    expect(await disputesOf(view)).toMatchObject([{ reason: null }]);
    const other = await begin(INTERNAL);
    await act(other.threadId, dispute("x".repeat(1000)));
    const third = await begin(INTERNAL);
    expect(only(await act(third.threadId, ["POST", "dispute"]))).toMatchObject({ dispute: "open" });
  });

  it("keeps the rule as it was when the finding was made", async () => {
    const { id, threadId } = await begin(clean("Thx, there is a question."));
    await act(threadId, dispute());
    const path = "/admin/playbook/rules/COMM-TONE-02";
    const rule = { ...ruleOf("COMM-TONE-02"), title: "Another title" };
    const edited = await firm.call("admin", "PUT", path, { version: 1, rule });
    expect(edited.status).toBe(200);
    await revise(id, clean("Thx, there is one question."));
    const thread = only(await act(threadId, SHORT));
    expect(thread.rule).toMatchObject({ title: ruleOf("COMM-TONE-02").title });
  });
});
