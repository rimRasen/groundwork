/**
 * Problems the checker missed (M8.4), over HTTP: who can report what, what the admin's queue
 * shows and hides, and that an accepted report adds an example that the current checker fails.
 */
import { readFileSync } from "node:fs";
import { type EmailContent, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { tryChecker } from "../src/missed/example.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

type JudgeAnswer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let verdict: JudgeAnswer = () => ({});
const model = fakeJudge((prompt) => verdict(prompt));
const firm = createTestFirm("missed-test", model.ai);
const { db } = firm.owner;
const file = new URL("../../../data/firm/playbook.yaml", import.meta.url);
const playbook = parsePlaybookYaml(readFileSync(file, "utf8"));
const ruleOf = (id: string) => playbook.rules.find((rule) => rule.id === id) as Rule;
/** Finds "C-2" in an email to a client, but not "C-12": its pattern wants one digit. */
const RULE = "COMM-CONF-03";
/** The model decides about this one. */
const JUDGED = "COMM-TONE-01";
const SHEET = new URL("../../../data/labelled/workpapers/", import.meta.url);

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  await loadRegister(db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
afterAll(() => firm.tearDown());

let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  verdict = () => ({});
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { organizationId } = firm;
  await db.delete(s.workItems).where(eq(s.workItems.organizationId, organizationId));
  await db.delete(s.checkerExamples).where(eq(s.checkerExamples.organizationId, organizationId));
  await db
    .delete(s.ruleVersions)
    .where(
      and(eq(s.ruleVersions.organizationId, organizationId), sql`${s.ruleVersions.version} > 1`),
    );
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

// --- The work, and who reports something about it ---------------------------------------------

const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const SENTENCE = "Per C-12 the bank letter for March has still not arrived, and €48,350 is open.";
const BODY = `Dear Ben,\n${SENTENCE}\n\nKind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321\n\n${NOTICE}`;
const content: EmailContent = {
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  ...{ subject: "[TWB-FY26] Ledger", body: BODY, attachments: [] },
};
const at = (words: string, text = BODY) => {
  const start = text.indexOf(words);
  return { field: "body" as const, start, end: start + words.length };
};
const NOTE = "C-12 is one of our workpapers.";
const REPORT = { rule: RULE as string | null, place: at("C-12") as unknown, note: NOTE };

const ok = async <T>(res: Response, status = 200) => {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
};
const refusal = async (res: Response) => {
  const { error } = (await res.json()) as {
    error: { code: string; fields?: string[]; repeated?: string[] };
  };
  return [res.status, error.code, ...(error.fields ?? error.repeated ?? [])];
};

async function newEmail(who: Who = "junior") {
  const item = { type: "email", engagement: "TWB-FY26", content };
  return (await ok<{ id: string }>(await firm.call(who, "POST", "/work-items", item), 201)).id;
}
async function run(id: string, action: "check" | "submit" = "check", who: Who = "junior") {
  await ok(await firm.call(who, "POST", `/work-items/${id}/${action}`));
  await firm.background.idle();
}
async function checkedEmail() {
  const id = await newEmail();
  await run(id);
  return id;
}
/** Submitted and shared. Answers the id of the example too. */
async function sharedEmail() {
  const workItemId = await newEmail();
  await run(workItemId, "submit");
  const shared = { workItemId, note: "" };
  const res = await firm.call("junior", "POST", "/me/shared-examples", shared);
  return { id: workItemId, exampleId: (await ok<{ id: string }>(res, 201)).id };
}
const report = (id: string, over: object = {}, who: Who = "junior") =>
  firm.call(who, "POST", `/work-items/${id}/missed-problems`, { ...REPORT, revision: 1, ...over });
const reportShared = (exampleId: string, over: object = {}, who: Who = "manager") => {
  const path = `/team/shared-examples/${exampleId}/missed-problems`;
  return firm.call(who, "POST", path, { ...REPORT, ...over });
};

type About = Record<
  "id" | "rule" | "note" | "status" | "quote" | "reporter" | "location",
  string | null
> & { isMine: boolean };
const reportsAbout = async (id: string) =>
  (
    await ok<{ reports: About[] }>(
      await firm.call("junior", "GET", `/work-items/${id}/missed-problems`),
    )
  ).reports;

// --- The admin ---------------------------------------------------------------------------------

const Item = z.strictObject({
  id: z.uuid(),
  status: z.enum(["open", "rejected", "example_added", "found_now", "rule_needed", "expired"]),
  reportedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().nullable(),
  location: z.string().nullable(),
  span: z.unknown(),
  rule: z.string().nullable(),
  decidedRule: z.string().nullable(),
  neededRule: z.string().nullable(),
  type: z.enum(["email", "workpaper"]),
  content: z.unknown(),
});
/** Any field that isn't listed above fails here. */
const queue = async (search = "", who: Who = "admin") =>
  z
    .strictObject({ items: z.array(Item), next: z.uuid().nullable() })
    .parse(await ok(await firm.call(who, "GET", `/admin/missed-problems${search}`)));
const idsIn = async (search = "") => (await queue(search)).items.map(({ id }) => id);
const decide = (id: string, decision: object, who: Who = "admin") =>
  firm.call(who, "PUT", `/admin/missed-problems/${id}`, decision);

/** Fictional: the same mistake, in other words. "D-14" is missed like "C-12". */
const example = (words = "D-14") => ({
  client: "Harbour Lights Hotels Ltd",
  ...{ recipient: "Mia Stone", sender: "Tom Reed" },
  ...{ subject: "[HLH-FY25] Rent", attachments: [] as string[] },
  body: `Dear Mia,\nWe compared the rent with ${words} yesterday.\n\nTom Reed`,
  ...{ auditReportSigned: false, quote: words as string | null },
});
const accept = (id: string, over: object = {}, rule = RULE) =>
  decide(id, { decision: "accepted", rule, example: { ...example(), ...over } });
const examples = () =>
  db
    .select()
    .from(s.checkerExamples)
    .where(eq(s.checkerExamples.organizationId, firm.organizationId));
const stored = async (id: string) =>
  (await db.select().from(s.missedProblems).where(eq(s.missedProblems.id, id)))[0];

/** A report about a new email, and its id in the queue. */
async function reported(over: object = {}) {
  const id = await checkedEmail();
  await ok(await report(id, over), 201);
  return { id, reportId: (await reportsAbout(id))[0]?.id as string };
}
const clearText = (id: string) =>
  db.transaction(async (tx) => {
    const ofItem = eq(s.workItemRevisions.workItemId, id);
    await tx.update(s.workItemRevisions).set({ content: null }).where(ofItem);
    await tx.update(s.missedProblems).set({ note: null });
  });

/** Everything that is evidence, a number or a month about the junior. */
async function evidence() {
  const of = <T extends { organizationId: string }>(rows: T[]) =>
    rows.filter(({ organizationId }) => organizationId === firm.organizationId);
  return [
    of(await db.select().from(s.evidenceEvents)),
    of(await db.select().from(s.opportunities)),
    of(await db.select().from(s.findings)),
    of(await db.select().from(s.mentorThreads)),
    of(await db.select().from(s.checks)),
    of(await db.select().from(s.skillSnapshots)),
    of(await db.select().from(s.workItems)),
    await ok(await firm.call("junior", "GET", "/me/progress")),
  ];
}

// -------------------------------------------------------------------------------------------------

describe("reporting", () => {
  it("takes the rule, the marked words and a note, and shows them to the junior", async () => {
    const id = await checkedEmail();
    expect(await ok(await report(id), 201)).toEqual({ reported: true });
    await ok(await report(id, { rule: null, place: null, note: "No greeting." }), 201);
    expect(await reportsAbout(id)).toMatchObject([
      { ...{ rule: null, quote: null, location: null, note: "No greeting.", status: "open" } },
      {
        ...{ rule: RULE, quote: "C-12", location: "email.body", note: NOTE, status: "open" },
        ...{ isMine: true, reporter: "junior" },
      },
    ]);
  });

  it("needs a finished check of that text", async () => {
    const id = await newEmail();
    expect(await refusal(await report(id))).toEqual([404, "not_checked_yet"]);
    await run(id);
    expect(await refusal(await report(id, { revision: 2 }))).toEqual([404, "not_checked_yet"]);
    await db
      .update(s.checks)
      .set({ status: "failed" })
      .where(eq(s.checks.juniorId, firm.ids.junior));
    expect(await refusal(await report(id))).toEqual([404, "not_checked_yet"]);
  });

  it.each([
    ["place", { place: { field: "body", start: 0, end: 99_999 } }],
    ["place", { place: { cells: ["B10"] } }],
    ["place", { place: { field: "body", start: BODY.indexOf("\n"), end: BODY.indexOf("\n") + 1 } }],
    ["rule", { rule: "WP-REF-01" }],
    ["rule", { rule: "NO-SUCH-01" }],
    ["note", { note: "  " }],
    ["note", { note: "x".repeat(1_001) }],
  ])("refuses a wrong %s: %#", async (field, over) => {
    const id = await checkedEmail();
    expect(await refusal(await report(id, over))).toEqual([422, "invalid_input", field]);
    expect(await reportsAbout(id)).toEqual([]);
  });

  it("is for the junior about their own work, and nobody else finds it", async () => {
    const { id } = await sharedEmail();
    const missing = [404, "work_item_not_found"];
    expect(await refusal(await report(id, {}, "otherJunior"))).toEqual(missing);
    expect(await refusal(await report("nope"))).toEqual(missing);
    const read = await firm.call("otherJunior", "GET", `/work-items/${id}/missed-problems`);
    expect(await refusal(read)).toEqual(missing);
    for (const who of ["manager", "admin"] as const) {
      expect(await refusal(await report(id, {}, who))).toEqual([403, "forbidden"]);
    }
  });

  it("is for a manager while the junior shares the work, and the junior reads it", async () => {
    const { id, exampleId } = await sharedEmail();
    const missing = [404, "example_not_found"];
    for (const over of ["nope", id]) {
      expect(await refusal(await reportShared(over))).toEqual(missing);
    }
    expect(await refusal(await reportShared(exampleId, {}, "otherManager"))).toEqual(missing);
    expect(await refusal(await reportShared(exampleId, {}, "junior"))).toEqual([403, "forbidden"]);
    // Not a word about the check, or an id of anything.
    expect(await ok(await reportShared(exampleId), 201)).toEqual({ reported: true });
    expect(await reportsAbout(id)).toMatchObject([
      { isMine: false, reporter: "manager", note: NOTE, quote: "C-12", status: "open" },
    ]);
    const list = await firm.call("junior", "GET", "/me/shared-examples");
    expect(await ok(list)).toMatchObject({ examples: [{ workItemId: id, reports: 1 }] });
    await ok(await firm.call("junior", "DELETE", `/me/shared-examples/${exampleId}`));
    expect(await refusal(await reportShared(exampleId))).toEqual(missing);
    expect(await reportsAbout(id)).toHaveLength(1);
  });

  it("changes nothing that counts, whoever reports and whatever is decided", async () => {
    const { id, exampleId } = await sharedEmail();
    const before = await evidence();
    await ok(await report(id), 201);
    await ok(await reportShared(exampleId), 201);
    await ok(await reportShared(exampleId, { rule: null }), 201);
    await ok(await report(id, { rule: null }), 201);
    expect(await evidence()).toEqual(before);
    const [one, two, three, four] = await idsIn();
    await ok(await decide(one as string, { decision: "rejected" }));
    await ok(await accept(two as string));
    await ok(await decide(three as string, { decision: "found_now", rule: RULE }));
    const neededRule = "Ask for one thing at a time.";
    await ok(await decide(four as string, { decision: "rule_needed", neededRule }));
    expect(await evidence()).toEqual(before);
  });
});

describe("the queue", () => {
  it("shows the text, the place and the note, and nothing about whose it is", async () => {
    const { id, exampleId } = await sharedEmail();
    await ok(await reportShared(exampleId), 201);
    const { items } = await queue();
    expect(items).toMatchObject([
      {
        ...{ status: "open", rule: RULE, note: NOTE, type: "email", content },
        ...{ location: "email.body", span: { start: at("C-12").start, end: at("C-12").end } },
        ...{ decidedRule: null, neededRule: null },
      },
    ]);
    const raw = await (await firm.call("admin", "GET", "/admin/missed-problems")).text();
    for (const secret of [
      ...[firm.ids.junior, firm.ids.manager, "junior@", "manager", id, exampleId],
      ...["juniorId", "reporter", "reportedBy", "checkId", "finding", "thread"],
    ]) {
      expect(raw, secret).not.toContain(secret);
    }
  });

  it("comes in pages: the longest waiting first, then the newest report", async () => {
    const id = await checkedEmail();
    for (const note of ["1", "2", "3"]) await ok(await report(id, { note }), 201);
    const notes = async (search: string) => (await queue(search)).items.map(({ note }) => note);
    const { items, next } = await queue("?limit=2");
    expect([items.map(({ note }) => note), next]).toEqual([["1", "2"], items[1]?.id]);
    expect(await notes(`?after=${next}`)).toEqual(["3"]);
    for (const one of await idsIn()) await ok(await decide(one, { decision: "rejected" }));
    expect(await idsIn()).toEqual([]);
    expect(await notes("?status=decided&limit=2")).toEqual(["3", "2"]);
  });

  it("is for admins, and each firm has its own", async () => {
    const { reportId } = await reported();
    for (const who of ["junior", "otherJunior", "manager", "otherManager"] as const) {
      for (const call of [
        firm.call(who, "GET", "/admin/missed-problems"),
        decide(reportId, { decision: "rejected" }, who),
      ]) {
        expect(await refusal(await call), who).toEqual([403, "forbidden"]);
      }
    }
    expect(await queue("", "outsider")).toEqual({ items: [], next: null });
    for (const id of [reportId, "nope"]) {
      const res = await decide(id, { decision: "rejected" }, "outsider");
      expect(await refusal(res)).toEqual([404, "missed_problem_not_found"]);
    }
    expect(await stored(reportId)).toMatchObject({ status: "open", decidedBy: null });
  });

  it("has a place for reports whose text was deleted, which nobody can decide", async () => {
    const { id, reportId } = await reported();
    await clearText(id);
    expect(await idsIn()).toEqual([]);
    expect((await queue("?status=expired")).items).toMatchObject([
      { id: reportId, status: "expired", content: null, note: null },
    ]);
    expect(await reportsAbout(id)).toMatchObject([{ status: "expired", quote: null, note: null }]);
    for (const res of [await decide(reportId, { decision: "rejected" }), await accept(reportId)]) {
      expect(await refusal(res)).toEqual([409, "missed_problem_expired"]);
    }
  });
});

describe("accepting a report", () => {
  it("adds an example that the current checker fails", async () => {
    const { id, reportId } = await reported();
    // The check really missed it. What it found is something else: the amount isn't marked draft.
    const check = await firm.call("junior", "GET", `/work-items/${id}/check`);
    const { findings } = await ok<{ findings: { quote: string | null }[] }>(check);
    expect(findings).toMatchObject([{ quote: null }]);

    expect(await ok(await accept(reportId))).toEqual({
      ...{ id: reportId, status: "example_added", ruleApplied: true },
    });
    const [added, ...more] = await examples();
    expect(more).toEqual([]);
    const { body, subject } = example();
    const start = body.indexOf("D-14");
    expect(added).toMatchObject({
      work: {
        type: "email",
        content: { to: { type: "client", name: "Mia Stone" }, subject, body, attachments: [] },
        context: {
          ...{ sender: "Tom Reed", recipientClient: "Harbour Lights Hotels Ltd" },
          auditReportSigned: false,
        },
      },
      expected: { location: "email.body", span: { start, end: start + 4 }, quote: "D-14" },
      ...{ ruleApplied: true, createdBy: firm.ids.admin },
    });
    // As it was stored, it is whole, and the checker fails it.
    const tried = await tryChecker(model.ai, ruleOf(RULE), added as never);
    expect(tried).toEqual({ finds: false, ruleApplied: true });
    // Nothing leads back to the work.
    const raw = JSON.stringify(added);
    for (const trace of [reportId, id, firm.ids.junior, "Ben", "C-12", NOTE]) {
      expect(raw).not.toContain(trace);
    }
    expect((await queue("?status=decided")).items).toMatchObject([
      { id: reportId, status: "example_added", rule: RULE, decidedRule: RULE },
    ]);
    expect(await reportsAbout(id)).toMatchObject([{ status: "accepted" }]);
  });

  it("says so when the checker finds it already, and keeps the report open", async () => {
    const { reportId } = await reported();
    const found = [409, "checker_finds_it"];
    expect(await refusal(await accept(reportId, example("D-4")))).toEqual(found);
    // The same for something missing: any finding of the rule will do.
    expect(await refusal(await accept(reportId, { ...example("D-4"), quote: null }))).toEqual(
      found,
    );
    expect(await examples()).toEqual([]);
    expect(await stored(reportId)).toMatchObject({ status: "open" });
    // It finds another place, but not the one that counts.
    const two = { ...example("D-4 and D-14"), quote: "D-14" };
    await ok(await accept(reportId, two));
    expect(await examples()).toHaveLength(1);
  });

  it("can end without an example when the checker finds it by now", async () => {
    const { reportId } = await reported();
    const decision = { decision: "found_now", rule: RULE };
    expect(await ok(await decide(reportId, decision))).toEqual({
      id: reportId,
      status: "found_now",
    });
    expect(await examples()).toEqual([]);
  });

  it("lets the admin choose the rule when the report names none, or another one", async () => {
    const { reportId } = await reported({ rule: null });
    const wrong = [422, "invalid_input", "rule"];
    expect(await refusal(await accept(reportId, {}, "WP-REF-01"))).toEqual(wrong);
    expect(await refusal(await accept(reportId, {}, "NO-SUCH-01"))).toEqual(wrong);
    await ok(await accept(reportId));
    expect((await queue("?status=decided")).items).toMatchObject([
      { rule: null, decidedRule: RULE },
    ]);
    const other = await reported({ rule: "COMM-STR-01" });
    await ok(await accept(other.reportId));
    expect((await queue("?status=decided")).items[0]).toMatchObject({
      ...{ rule: "COMM-STR-01", decidedRule: RULE },
    });
  });

  it("can note that a new rule is needed, in words that don't repeat the work", async () => {
    const { reportId } = await reported({ rule: null });
    const needed = (neededRule: string) =>
      decide(reportId, { decision: "rule_needed", neededRule });
    expect(await refusal(await needed(" "))).toEqual([422, "invalid_input", "neededRule"]);
    expect(await refusal(await needed(`Never write “${SENTENCE}”`))).toEqual([
      ...[422, "copied_from_work", SENTENCE.slice(0, -1)],
      ...["48,350"],
    ]);
    await ok(await needed("An email asks for one thing only."));
    expect((await queue("?status=decided")).items).toMatchObject([
      { status: "rule_needed", neededRule: "An email asks for one thing only.", decidedRule: null },
    ]);
  });

  it.each([
    [
      "six words in a row",
      { body: "Per D-14: THE BANK letter, for March has." },
      ["THE BANK letter, for March has"],
    ],
    ["an amount", { body: "Per D-14 we need 48350.00 euros." }, ["48350.00"]],
    ["the recipient", { recipient: "Ben Clarke" }, ["Ben Clarke"]],
    ["the client", { client: "Tidewater Bakeries Ltd" }, ["Tidewater Bakeries Ltd"]],
    ["the engagement", { subject: "[TWB-FY26] Rent" }, ["TWB-FY26"]],
    ["the junior's name, which is in the text", { sender: "Junior" }, ["Junior"]],
  ])("refuses an example that repeats %s of the work", async (_name, over, repeated) => {
    const { reportId } = await reported();
    const changed = { quote: null, ...over };
    // The name is found with the case the work has it in.
    const [status, code, ...words] = await refusal(await accept(reportId, changed));
    expect([status, code]).toEqual([422, "copied_from_work"]);
    expect(words.map((word) => String(word).toLowerCase())).toEqual(
      repeated.map((word) => word.toLowerCase()),
    );
    expect(await examples()).toEqual([]);
    expect(await stored(reportId)).toMatchObject({ status: "open" });
  });

  it("lets an example have the firm's own words", async () => {
    const { reportId } = await reported();
    await ok(await accept(reportId, { body: `${example().body}\n\n${NOTICE}` }));
  });

  it("needs the words it expects to be in the example", async () => {
    const { reportId } = await reported();
    const res = await accept(reportId, { quote: "D-15" });
    expect(await refusal(res)).toEqual([422, "invalid_input", "example.quote"]);
  });

  it("says when the rule wasn't used on the example", async () => {
    const { reportId } = await reported();
    // To a colleague: the rule is about clients.
    expect(await ok(await accept(reportId, { client: null }))).toMatchObject({
      ruleApplied: false,
    });
    expect(await examples()).toMatchObject([{ ruleApplied: false }]);
  });
});

describe("a rule the model judges", () => {
  const RUDE = "Answer me at once";
  const rude = { body: `Dear Mia,\n${RUDE}.\n\nTom Reed`, quote: RUDE };
  const broken = { violated: true, quote: RUDE };

  it("is asked about the example only, through the checker's own question", async () => {
    const { reportId } = await reported();
    model.requests.length = 0;
    await ok(await accept(reportId, rude, JUDGED));
    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]?.prompt).toContain(ruleOf(JUDGED).statement);
    expect(model.requests[0]?.prompt).toContain(RUDE);
    for (const trace of ["Ben", "C-12", NOTE]) {
      expect(model.requests[0]?.prompt).not.toContain(trace);
    }
    expect(await examples()).toMatchObject([{ expected: { quote: RUDE }, ruleApplied: true }]);
  });

  it("is not stored when the model finds it, whichever words it quotes", async () => {
    const { reportId } = await reported();
    verdict = () => ({ ...broken, quote: "Dear Mia" });
    expect(await refusal(await accept(reportId, rude, JUDGED))).toEqual([409, "checker_finds_it"]);
    expect(await examples()).toEqual([]);
  });

  it.each([
    ["doesn't answer", () => Promise.reject(new Error("overloaded"))],
    ["quotes nothing real", () => ({ violated: true, quote: "not there" })],
  ])("leaves everything open when the model %s", async (_name, answer) => {
    const { reportId } = await reported();
    verdict = answer;
    const res = await accept(reportId, rude, JUDGED);
    expect(await refusal(res)).toEqual([503, "checker_unavailable"]);
    expect(await examples()).toEqual([]);
    expect(await stored(reportId)).toMatchObject({ status: "open" });
    verdict = () => ({});
    await ok(await accept(reportId, rude, JUDGED));
  });

  it("stores nothing when another admin decides while the model thinks", async () => {
    const { reportId } = await reported();
    verdict = async () => {
      await ok(await decide(reportId, { decision: "rejected" }));
      return {};
    };
    expect(await refusal(await accept(reportId, rude, JUDGED))).toEqual([409, "already_decided"]);
    expect(await examples()).toEqual([]);
    expect(await stored(reportId)).toMatchObject({ status: "rejected" });
  });
});

describe("a decision", () => {
  it("is final, and of two at the same moment one counts", async () => {
    const { reportId } = await reported();
    const both = await Promise.all([accept(reportId), decide(reportId, { decision: "rejected" })]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    const decided = await stored(reportId);
    expect(await examples()).toHaveLength(decided?.status === "example_added" ? 1 : 0);
    for (const again of [
      { decision: "rejected" },
      { decision: "found_now", rule: RULE },
      { decision: "rule_needed", neededRule: "x" },
      { decision: "accepted", rule: RULE, example: example() },
    ]) {
      expect(await refusal(await decide(reportId, again))).toEqual([409, "already_decided"]);
    }
    expect(await stored(reportId)).toEqual(decided);
  });

  it.each([{ decision: "maybe" }, { decision: "accepted", rule: RULE }, {}])(
    "refuses %o",
    async (decision) => {
      const { reportId } = await reported();
      expect((await refusal(await decide(reportId, decision))).slice(0, 2)).toEqual([
        ...[422, "invalid_input"],
      ]);
    },
  );
});

describe("a workpaper", () => {
  const sheet = (name: string) =>
    new File([readFileSync(new URL(name, SHEET))], name, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  const form = (fields: Record<string, string | File>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.append(name, value);
    return data;
  };
  type Sheet = { lines: { row: number; source: string }[] };
  async function workpaper(over: object = {}) {
    const upload = form({ engagement: "TWB-FY26", file: sheet("W01.xlsx") });
    const res = await firm.call("junior", "POST", "/work-items/workpaper", upload);
    const { id } = await ok<{ id: string }>(res, 201);
    await run(id);
    const item = await firm.call("junior", "GET", `/work-items/${id}`);
    const { content } = await ok<{ content: Sheet }>(item);
    const cell = `B${content.lines[0]?.row}`;
    const place = { cells: [cell.toLowerCase()] };
    await ok(await report(id, { rule: "WP-REF-03", place, ...over }), 201);
    return { id, cell, reportId: (await reportsAbout(id))[0]?.id as string };
  }
  const acceptSheet = (id: string, over: Record<string, string | File> = {}) => {
    const fields = { rule: "WP-REF-03", file: sheet("W02.xlsx"), cells: "", references: "" };
    const path = `/admin/missed-problems/${id}/workpaper`;
    return firm.call("admin", "PUT", path, form({ ...fields, initials: "", ...over }));
  };

  it("is reported by its cells", async () => {
    const { id, cell, reportId } = await workpaper();
    expect((await queue()).items).toMatchObject([
      { id: reportId, type: "workpaper", location: "wp.lines", span: { cells: [cell] } },
    ]);
    for (const cells of [["G1"], ["A8"], ["B999"], ["10"]]) {
      const res = await report(id, { rule: null, place: { cells } });
      expect(await refusal(res), String(cells)).toEqual([422, "invalid_input", "place"]);
    }
  });

  it("takes an uploaded sheet as the example, and refuses the sheet itself", async () => {
    const { reportId, cell } = await workpaper();
    const same = await refusal(await acceptSheet(reportId, { file: sheet("W01.xlsx") }));
    expect(same.slice(0, 2)).toEqual([422, "copied_from_work"]);
    expect(same.length).toBeGreaterThan(5);
    const nowhere = await acceptSheet(reportId, { cells: "Z1" });
    expect(await refusal(nowhere)).toEqual([422, "invalid_input", "cells"]);
    // Another kind of work than the report is about.
    expect(await refusal(await accept(reportId))).toEqual([422, "invalid_input", "example"]);
    const added = await acceptSheet(reportId, { cells: cell, file: await fictional() });
    expect(await ok(added)).toMatchObject({ status: "example_added" });
    expect(await examples()).toMatchObject([
      { work: { type: "workpaper" }, expected: { location: "wp.lines", span: { cells: [cell] } } },
    ]);
  });

  /** A sheet that shares no figure, name or stretch with W01. */
  async function fictional(): Promise<File> {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(new Uint8Array(readFileSync(new URL("W01.xlsx", SHEET))).buffer);
    book.getWorksheet("WP")?.eachRow((row, at) => {
      row.eachCell((cell, column) => {
        const { value } = cell;
        if (typeof value === "number") cell.value = value === 0 ? 0 : value + 1_111;
        else if (at <= 7 && column > 1) cell.value = `made up ${at}`;
        else if (at > 9 && column <= 2 && !isLabel(String(value ?? ""))) cell.value = `thing ${at}`;
      });
    });
    const bytes = await book.xlsx.writeBuffer();
    return new File([new Uint8Array(bytes as ArrayBuffer)], "example.xlsx");
  }
  const isLabel = (text: string) =>
    /^(total|per trial balance|unreconciled difference|tick mark legend|conclusion)$/i.test(text);
});

describe("rule health", () => {
  type Health = { rules: { id: string; findings: number | null; missed: number | null }[] };
  const missed = async (id = RULE) => {
    const { rules } = await ok<Health>(await firm.call("admin", "GET", "/admin/rules/health"));
    return rules.find((rule) => rule.id === id)?.missed;
  };
  /** This many more juniors with a check in which the rule applied. */
  async function others(count: number) {
    const [version] = await db
      .select({ id: s.ruleVersions.id, engagementId: s.engagements.id })
      .from(s.ruleVersions)
      .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
      .innerJoin(s.engagements, eq(s.engagements.organizationId, s.rules.organizationId))
      .where(and(eq(s.rules.organizationId, firm.organizationId), eq(s.rules.key, RULE)));
    const { organizationId } = firm;
    const { id: ruleVersionId, engagementId } = version as { id: string; engagementId: string };
    for (let i = 0; i < count; i++) {
      const name = `extra${i}`;
      const [user] = await db
        .insert(s.users)
        .values({ name, email: `${name}@missed-test.test` })
        .onConflictDoUpdate({ target: s.users.email, set: { name } })
        .returning();
      const own = { organizationId, juniorId: user?.id as string };
      const [item] = await db
        .insert(s.workItems)
        .values({ ...own, engagementId, type: "email" })
        .returning();
      const [revision] = await db
        .insert(s.workItemRevisions)
        .values({ ...own, workItemId: item?.id as string, number: 1, content: {} })
        .returning();
      const [check] = await db
        .insert(s.checks)
        .values({ ...own, revisionId: revision?.id as string, trigger: "check", status: "done" })
        .returning();
      await db
        .insert(s.opportunities)
        .values({ ...own, checkId: check?.id as string, ruleVersionId });
    }
  }

  it("counts pieces of work with an accepted report, and holds it back below 5 juniors", async () => {
    const { id, reportId } = await reported();
    await ok(await report(id), 201);
    await others(3);
    await ok(await accept(reportId));
    expect(await missed()).toBeNull();
    // One more than before: with the junior that makes 5.
    await others(4);
    expect(await missed()).toBe(1);
    // A second report about the same work.
    const [second] = await idsIn();
    await ok(await decide(second as string, { decision: "found_now", rule: RULE }));
    expect(await missed()).toBe(1);
    const rejected = await reported();
    await ok(await decide(rejected.reportId, { decision: "rejected" }));
    expect(await missed()).toBe(1);
    const more = await reported();
    await ok(await decide(more.reportId, { decision: "found_now", rule: RULE }));
    expect(await missed()).toBe(2);
    expect(await missed("COMM-STR-01")).toBeNull();
  });

  it("counts for the version that missed it, not for the one that is better now", async () => {
    const { reportId } = await reported();
    await others(4);
    const rule = ruleOf(RULE);
    const better = {
      ...rule,
      check: {
        ...rule.check,
        params: { phrases: ["between us"], ref_pattern: "\\b[A-Z]-\\d+\\b" },
      },
    };
    const path = `/admin/playbook/rules/${RULE}`;
    await ok(await firm.call("admin", "PUT", path, { version: 1, rule: better }));
    expect(await refusal(await accept(reportId))).toEqual([409, "checker_finds_it"]);
    await ok(await decide(reportId, { decision: "found_now", rule: RULE }));
    const [first] = await db
      .select({ version: s.ruleVersions.version })
      .from(s.missedProblems)
      .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.missedProblems.ruleVersionId))
      .where(eq(s.missedProblems.id, reportId));
    expect(first).toEqual({ version: 1 });
    // The new version starts at nothing, so with nobody checked it is held back.
    expect(await missed()).toBeNull();
  });
});
