/** Help that fades (M6.7): what is held back, what never is, and that nothing else changes. */
import type { EmailContent, Rule, WorkpaperContent } from "@groundwork/core";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckView } from "../src/checker/check-view.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { playbook, register } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { replaceWorkpaper } from "../src/work/work-items.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm } from "./firm.js";
import { addDrafts, makeReliable } from "./reliable.js";

type Answer = NonNullable<Parameters<typeof fakeJudge>[0]>;
let answer: Answer;
const firm = createTestFirm("less-help-test", fakeJudge((prompt) => answer(prompt)).ai);
const { db } = firm.owner;
const statementOf = (id: string) => playbook.rules.find((rule) => rule.id === id)?.statement ?? "";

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

/** Structure is counted. About tone and confidentiality nothing is said. */
const STEPS = { "comm.structure": 2, "comm.tone": 3, "comm.confidentiality": 3 } as const;
let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  answer = () => ({});
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  await makeReliable(firm, STEPS);
});
afterEach(async () => {
  await firm.background.idle();
  log.mockRestore();
});

const NOTICE = String(playbook.constants.confidentiality_notice).trim();
const SIGNATURE = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
const GOOD_SUBJECT = "[TWB-FY26] Ledger";
/** No code in the subject (minor, structure), "Thx" (minor, tone), an internal reference
 * (critical, confidentiality) and no notice at the end (major, confidentiality). */
const FLAWED = `Dear Ben,\n\nThx for the ledger. Per C-2 it is complete.\n\n${SIGNATURE}`;
const CLEAN = `Dear Ben,\n\nThank you for the ledger.\n\n${SIGNATURE}\n\n${NOTICE}`;
const email = (body: string, subject: string): EmailContent => ({
  ...{ to: { type: "client", client: "TWB", name: "Ben Clarke" }, subject, body },
  attachments: [],
});

const call = (method: string, path: string, body?: unknown) =>
  firm.call("junior", method, path, body);
async function read<T>(res: Response, status = 200): Promise<T> {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
}
async function newEmail(body = FLAWED, subject = "Ledger") {
  const item = { type: "email", engagement: "TWB-FY26", content: email(body, subject) };
  return (await read<{ id: string }>(await call("POST", "/work-items", item), 201)).id;
}
const viewOf = async (id: string) => {
  await firm.background.idle();
  return read<CheckView>(await call("GET", `/work-items/${id}/check`));
};
async function check(id: string, body: object = {}) {
  await read(await call("POST", `/work-items/${id}/check`, body));
  return viewOf(id);
}
const itemOf = async (id: string) =>
  read<{ updatedAt: string; state: string }>(await call("GET", `/work-items/${id}`));
async function save(id: string, body: string, subject = "Ledger") {
  const { updatedAt } = await itemOf(id);
  await read(await call("PUT", `/work-items/${id}`, { content: email(body, subject), updatedAt }));
}
const showEverything = async (id: string) =>
  read<CheckView>(await call("POST", `/work-items/${id}/show-everything`));
async function submit(id: string, evenIfHeldBack?: boolean) {
  await read(await call("POST", `/work-items/${id}/submit`, { evenIfHeldBack }));
  return viewOf(id);
}
const quotesOf = ({ findings }: CheckView) => findings.map(({ quote }) => quote);
const changeRule = (id: string, change: Partial<Rule>, scored = true) =>
  loadPlaybook(db, firm.organizationId, {
    ...playbook,
    rules: playbook.rules.map((rule) => (rule.id === id ? { ...rule, ...change } : rule)),
  }).then(() =>
    db
      .update(s.ruleVersions)
      .set({ scored })
      .where(eq(s.ruleVersions.organizationId, firm.organizationId)),
  );

describe("the first answer after a check", () => {
  it("shows what is critical, counts one step, and doesn't mention the other", async () => {
    const view = await check(await newEmail());
    expect(quotesOf(view)).toEqual(["C-2"]);
    expect(view.threads).toHaveLength(1);
    expect(view.threads[0]?.state).toBe("open");
    // Only the subject. That two more are held back isn't said anywhere, only that it can be.
    expect(view.hidden).toBe(1);
    const numbers = { opportunities: 50, problems: 0 };
    expect(view.lessHelp).toEqual([
      { skill: { id: "comm.confidentiality", name: expect.any(String) }, step: 3, ...numbers },
      {
        skill: { id: "comm.structure", name: expect.any(String) },
        step: 2,
        opportunities: 25,
        problems: 0,
      },
      { skill: { id: "comm.tone", name: expect.any(String) }, step: 3, ...numbers },
    ]);
    expect(JSON.stringify(view)).not.toMatch(/Thx|email\.subject|email\.footer|COMM-/);
  });

  it("says the same about the last step whether there is a problem or not", async () => {
    const flawed = await check(await newEmail(CLEAN.replace("Thank you", "Thx"), GOOD_SUBJECT));
    // The first check is evidence for the second work, so it starts from the same again.
    await makeReliable(firm, STEPS);
    const clean = await check(await newEmail(CLEAN, GOOD_SUBJECT));
    const said = ({ findings, threads, lessHelp, hidden, selfReview, status }: CheckView) => ({
      ...{ findings, threads, lessHelp, hidden, selfReview, status },
    });
    expect(said(flawed)).toEqual(said(clean));
    expect(said(clean)).toMatchObject({ findings: [], threads: [], hidden: 0 });
    expect(clean.lessHelp).toHaveLength(3);
  });

  it("gives all help without enough evidence", async () => {
    await makeReliable(firm, {});
    const view = await check(await newEmail());
    expect(view).toMatchObject({ lessHelp: [], hidden: 0 });
    expect(view.threads).toHaveLength(4);
  });

  it("gives all help again once the evidence is worse", async () => {
    await addDrafts(firm, "comm.tone", [1, 1, 2, 2, 3, 3, 4], "error");
    const view = await check(await newEmail());
    expect(quotesOf(view)).toEqual(["Thx", "C-2"]);
    expect(view.lessHelp.map(({ skill }) => skill.id)).not.toContain("comm.tone");
  });

  it("holds nothing back for a rule that isn't scored", async () => {
    const [rule] = await db
      .select()
      .from(s.rules)
      .where(and(eq(s.rules.organizationId, firm.organizationId), eq(s.rules.key, "COMM-TONE-02")));
    await db
      .update(s.ruleVersions)
      .set({ scored: false })
      .where(eq(s.ruleVersions.ruleId, rule?.id ?? ""));
    const view = await check(await newEmail());
    expect(quotesOf(view)).toEqual(["Thx", "C-2"]);
  });

  it("asks about what the check isn't sure of", async () => {
    answer = (prompt) =>
      prompt.includes(statementOf("COMM-TONE-01"))
        ? { violated: true, quote: "Thank you for the ledger", confidence: "low" }
        : {};
    const view = await check(await newEmail(CLEAN, GOOD_SUBJECT));
    expect(view.findings).toEqual([expect.objectContaining({ kind: "question" })]);
  });
});

describe("a critical problem", () => {
  it("is never held back, at any check, whatever the steps", async () => {
    const all = Object.fromEntries(playbook.skills.map(({ id }) => [id, 3 as const]));
    await makeReliable(firm, all);
    const critical = playbook.rules.filter(({ severity }) => severity === "critical");
    // Every one that a model judges, and those that this text breaks.
    answer = (prompt) =>
      critical.some(({ statement }) => prompt.includes(statement))
        ? { violated: true, quote: "it is complete" }
        : {};
    const id = await newEmail(FLAWED.replace("complete.", "complete. We found €4,200."));
    const found = async () => {
      const { findings } = await viewOf(id);
      const rows = await db
        .select({ id: s.findings.id, rule: s.ruleVersions.content })
        .from(s.findings)
        .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.findings.ruleVersionId))
        .innerJoin(s.checks, eq(s.checks.id, s.findings.checkId))
        .innerJoin(s.workItemRevisions, eq(s.workItemRevisions.id, s.checks.revisionId))
        .where(eq(s.workItemRevisions.workItemId, id));
      const shown = new Set(findings.map((one) => one.id));
      return rows.filter((row) => shown.has(row.id)).map(({ rule }) => rule);
    };
    await check(id);
    const first = await found();
    expect(first.map((rule) => rule.id).sort()).toEqual([
      ...["COMM-CONF-03", "COMM-DIS-01", "COMM-DIS-02"],
    ]);
    await save(id, FLAWED.replace("complete.", "complete. We found €4,300."));
    await check(id);
    expect((await found()).map((rule) => rule.id).sort()).toEqual(first.map(({ id }) => id).sort());
    await submit(id, true);
    expect((await found()).length).toBeGreaterThan(first.length);
  });

  it("is shown also when its rule only became critical after the first check", async () => {
    const id = await newEmail();
    expect(quotesOf(await check(id))).toEqual(["C-2"]);
    await changeRule("COMM-TONE-02", { severity: "critical" });
    try {
      await save(id, FLAWED.replace("complete", "all there"));
      expect(quotesOf(await check(id))).toEqual(["Thx", "C-2"]);
    } finally {
      await changeRule("COMM-TONE-02", {});
    }
  });
});

describe("the step of a check", () => {
  it("stays when the evidence or what is scored changes", async () => {
    const id = await newEmail();
    const before = await check(id);
    await addDrafts(firm, "comm.tone", [1, 1, 1, 1, 1, 1, 1, 1], "error");
    await makeReliable(firm, { "comm.disclaimers": 3 });
    await db
      .update(s.ruleVersions)
      .set({ scored: false })
      .where(eq(s.ruleVersions.organizationId, firm.organizationId));
    expect(await viewOf(id)).toEqual(before);
    // Asking for the same check again is no new check.
    expect(await check(id)).toEqual(before);
  });

  it("stays for the next check of the same work, and is decided anew for the next work", async () => {
    const id = await newEmail();
    const first = await check(id);
    await addDrafts(firm, "comm.tone", [1, 1, 1, 1, 1, 1, 1, 1], "error");
    await save(id, FLAWED.replace("Per C-2 it", "It"));
    const second = await check(id);
    expect(second.lessHelp).toEqual(first.lessHelp);
    expect(quotesOf(second)).toEqual([]);
    const other = await check(await newEmail());
    expect(other.lessHelp.map(({ skill }) => skill.id)).toEqual([
      ...["comm.confidentiality", "comm.structure"],
    ]);
  });
});

describe("results that come later", () => {
  it("are held back like the others, and no number is told before the end", async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    answer = async (prompt) => {
      await released;
      const isBroken = ["COMM-TONE-01", "COMM-STR-03"].some((id) =>
        prompt.includes(statementOf(id)),
      );
      return isBroken ? { violated: true, quote: "Thx for the ledger" } : {};
    };
    const id = await newEmail();
    const running = await read<CheckView>(await call("POST", `/work-items/${id}/check`));
    expect(running).toMatchObject({ status: "running", hidden: null });
    expect(quotesOf(running)).toEqual(["C-2"]);
    release();
    const done = await viewOf(id);
    expect(done).toMatchObject({ status: "done", hidden: 2 });
    expect(quotesOf(done)).toEqual(["C-2"]);
  });
});

describe("a second check", () => {
  it("counts what is left, and never speaks about what was held back", async () => {
    const id = await newEmail();
    await check(id);
    await save(id, FLAWED, GOOD_SUBJECT);
    const view = await check(id);
    expect(view).toMatchObject({ hidden: 0, threads: [{ state: "open" }] });
    // Fixed without a hint: the junior's own numbers say so.
    const events = await db
      .select({ outcome: s.evidenceEvents.outcome })
      .from(s.evidenceEvents)
      .where(and(eq(s.evidenceEvents.workItemId, id), eq(s.evidenceEvents.kind, "coaching")));
    expect(events).toEqual([{ outcome: "fixed_after_flag" }]);
  });
});

describe("“Show me everything”", () => {
  it("shows all of it at once, and stays after a reload and a new check", async () => {
    const id = await newEmail();
    await check(id);
    const all = await showEverything(id);
    expect(all).toMatchObject({ lessHelp: [], hidden: 0 });
    expect(all.findings).toHaveLength(4);
    // The critical one keeps its place; three can be open.
    expect(all.threads.map(({ state }) => state)).toEqual(["open", "open", "open", "waiting"]);
    expect(await viewOf(id)).toEqual(all);
    expect(await showEverything(id)).toEqual(all);
    await save(id, FLAWED.replace("complete", "all there"));
    expect((await check(id)).findings).toHaveLength(4);
  });

  it("leaves no trace, and changes neither evidence nor the next step", async () => {
    const id = await newEmail();
    await check(id);
    const events = () =>
      db
        .select()
        .from(s.evidenceEvents)
        .where(eq(s.evidenceEvents.organizationId, firm.organizationId))
        .orderBy(s.evidenceEvents.id);
    const now = async () => (await call("GET", "/me/less-help")).json();
    const before = [await events(), await now()];
    await showEverything(id);
    expect([await events(), await now()]).toEqual(before);
    expect(await db.select().from(s.lessHelp).where(eq(s.lessHelp.workItemId, id))).toEqual([]);
  });

  it("is for the junior's own work only", async () => {
    const id = await newEmail();
    await check(id);
    const path = `/work-items/${id}/show-everything`;
    expect((await firm.call("otherJunior", "POST", path)).status).toBe(404);
    expect((await firm.call("manager", "POST", path)).status).toBe(403);
    expect((await call("POST", "/work-items/nonsense/show-everything")).status).toBe(404);
    expect((await viewOf(id)).lessHelp).toHaveLength(3);
  });
});

describe("the evidence", () => {
  it("of a first draft is the same with and without less help", async () => {
    const firstDrafts = async (id: string) =>
      db
        .select({
          rule: s.rules.key,
          result: s.evidenceEvents.result,
          status: s.evidenceEvents.status,
        })
        .from(s.evidenceEvents)
        .innerJoin(s.rules, eq(s.rules.id, s.evidenceEvents.ruleId))
        .where(eq(s.evidenceEvents.workItemId, id))
        .orderBy(s.rules.key);
    const less = await newEmail();
    await check(less);
    const events = await firstDrafts(less);
    expect(events.filter(({ result }) => result === "error")).toHaveLength(4);
    await makeReliable(firm, {});
    const full = await newEmail();
    await check(full);
    expect(await firstDrafts(full)).toEqual(events);
  });
});

describe("submitting", () => {
  it("is refused while a problem is held back, and changes nothing", async () => {
    const id = await newEmail(CLEAN.replace("Thank you", "Thx"), GOOD_SUBJECT);
    const before = await check(id);
    expect(before.findings).toEqual([]);
    const refused = await call("POST", `/work-items/${id}/submit`);
    expect(await read(refused, 409)).toEqual({ error: { code: "problems_held_back" } });
    expect((await itemOf(id)).state).toBe("checked");
    expect(await viewOf(id)).toEqual(before);
    expect(quotesOf(await showEverything(id))).toEqual(["Thx"]);
    // Now they know.
    expect((await submit(id)).trigger).toBe("submit");
  });

  it("is refused too after a change that nobody has checked", async () => {
    const id = await newEmail(CLEAN.replace("Thank you", "Thx"), GOOD_SUBJECT);
    await check(id);
    await save(id, CLEAN.replace("Thank you", "Thx so much"), GOOD_SUBJECT);
    expect((await call("POST", `/work-items/${id}/submit`)).status).toBe(409);
  });

  it("goes on without a question when nothing is held back", async () => {
    const id = await newEmail(CLEAN, GOOD_SUBJECT);
    await check(id);
    expect(await submit(id)).toMatchObject({ trigger: "submit", findings: [], lessHelp: [] });
  });

  it("shows everything afterwards, whoever submits anyway", async () => {
    const id = await newEmail();
    await check(id);
    const view = await submit(id, true);
    expect(view.findings).toHaveLength(4);
    expect(view.threads).toHaveLength(4);
    expect(view).toMatchObject({ lessHelp: [], hidden: 0 });
  });

  it("holds nothing back when it is the first check", async () => {
    const view = await submit(await newEmail());
    expect(view.findings).toHaveLength(4);
    expect(view).toMatchObject({ lessHelp: [], hidden: 0 });
  });
});

describe("what the junior marked before the check", () => {
  const words = (text: string) => {
    const start = FLAWED.indexOf(text);
    return { location: "email.body", span: { start, end: start + text.length } };
  };
  const look = async (id: string, marks: object[]) => {
    const { updatedAt } = await itemOf(id);
    return check(id, { selfReview: { updatedAt, looksClean: marks.length === 0, marks } });
  };

  it("isn't held back: they know of it", async () => {
    const view = await look(await newEmail(), [words("Thx")]);
    expect(quotesOf(view)).toEqual(["Thx", "C-2"]);
    expect(view.selfReview?.marks[0]?.threadIds).toHaveLength(1);
    // Of "Thx", "C-2" and the subject. The notice isn't mentioned, not even in the number.
    const shown = view.threads.find(({ id }) => id !== view.selfReview?.marks[0]?.threadIds?.[0]);
    expect(view.selfReview?.result).toEqual({ spotted: 1, total: 3, missed: [shown?.id] });
    expect(view.hidden).toBe(1);
  });

  it("gets the whole result with everything shown", async () => {
    const id = await newEmail();
    await look(id, [words("Thx")]);
    const { selfReview } = await showEverything(id);
    expect(selfReview?.result).toMatchObject({ spotted: 1, total: 4 });
    expect(selfReview?.result?.missed).toHaveLength(3);
  });
});

describe("a dispute", () => {
  it("and its decision leave what is held back alone", async () => {
    const id = await newEmail();
    const view = await check(id);
    const path = `/threads/${view.threads[0]?.id}/dispute`;
    const disputed = await read<CheckView>(await call("POST", path, {}));
    expect(disputed).toMatchObject({ hidden: 1, threads: [{ state: "disputed" }] });
    const [open] = await db
      .select()
      .from(s.disputes)
      .where(eq(s.disputes.organizationId, firm.organizationId));
    const decided = { decision: "rejected" };
    await read(await firm.call("admin", "PUT", `/admin/disputes/${open?.id}`, decided));
    const after = await viewOf(id);
    expect(after.threads).toHaveLength(1);
    expect(after).toMatchObject({ hidden: 1, threads: [{ state: "open" }] });
    expect(quotesOf(after)).toEqual(["C-2"]);
  });
});

describe("a workpaper", () => {
  it("follows the skills of workpapers only", async () => {
    await makeReliable(firm, { ...STEPS, "wp.tickmarks": 2, "wp.referencing": 3 });
    const { readFileSync } = await import("node:fs");
    const url = new URL("../../../data/labelled/workpapers/W10.xlsx", import.meta.url);
    const form = new FormData();
    form.set("engagement", "TWB-FY26");
    form.set("file", new File([new Uint8Array(readFileSync(url))], "workpaper.xlsx"));
    const { id } = await read<{ id: string }>(
      await call("POST", "/work-items/workpaper", form),
      201,
    );
    const view = await check(id);
    expect(view.lessHelp.map(({ skill, step }) => [skill.id, step])).toEqual([
      ["wp.referencing", 3],
      ["wp.tickmarks", 2],
    ]);
    // Its two problems: a reference in B12 and a tick mark in F12.
    expect(view).toMatchObject({ findings: [], hidden: 1 });

    // A new version doesn't tell either (M3.10).
    const { content } = await read<{ content: WorkpaperContent }>(
      await call("GET", `/work-items/${id}`),
    );
    content.header.client = "Tidewater";
    const junior = {
      user: { id: firm.ids.junior, name: "junior", email: "" },
      organization: { id: firm.organizationId, name: "" },
      role: "junior" as const,
    };
    await replaceWorkpaper(firm.main.db, junior, id, content);
    const later = await read<{ newVersion: { stillThere: unknown[] } }>(
      await call("GET", `/work-items/${id}/check`),
    );
    expect(later).toMatchObject({ findings: [], hidden: 1, newVersion: { stillThere: [] } });
    const all = await showEverything(id);
    expect(all.findings).toHaveLength(2);
    expect(all).toMatchObject({ newVersion: { stillThere: [{}, {}] } });
  });
});

describe("GET /me/less-help", () => {
  it("says where the next work gives less help, and from which numbers", async () => {
    const res = await read<{ skills: object[] }>(await call("GET", "/me/less-help"));
    expect(res.skills).toHaveLength(3);
    expect(res.skills[1]).toEqual({
      skill: { id: "comm.structure", name: expect.any(String) },
      ...{ step: 2, opportunities: 25, problems: 0 },
    });
  });

  it("leaves out a skill whose problems are always shown", async () => {
    // Both of its rules are critical.
    await makeReliable(firm, { "comm.disclaimers": 3 });
    expect(await read(await call("GET", "/me/less-help"))).toEqual({ skills: [] });
  });

  it("is the junior's alone", async () => {
    for (const who of ["manager", "admin"] as const) {
      expect((await firm.call(who, "GET", "/me/less-help")).status).toBe(403);
    }
    expect(await (await firm.call("otherJunior", "GET", "/me/less-help")).json()).toEqual({
      skills: [],
    });
  });
});
