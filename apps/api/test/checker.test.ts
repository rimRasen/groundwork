/** A check from the submitted work to the stored result (M4.1, AI-judged rules M4.4). */
import { readFileSync } from "node:fs";
import { type EmailContent, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AiUnavailableError } from "../src/ai/client.js";
import { runCheck } from "../src/checker/checker.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm } from "./firm.js";

type Answer = NonNullable<Parameters<typeof fakeJudge>[0]>;
const followsAll: Answer = () => ({});
let answer = followsAll;
beforeEach(() => {
  answer = followsAll;
});
const model = fakeJudge((prompt) => answer(prompt));
const firm = createTestFirm("checker-test", model.ai);
const file = new URL("../../../data/firm/playbook.yaml", import.meta.url);
const playbook = parsePlaybookYaml(readFileSync(file, "utf8"));
const RULE = "COMM-DIS-01";

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [
      { client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: { "C-1": "Cash" } },
      {
        client: "TWB",
        code: "SIGNED",
        period_end: "2020-12-31",
        workpapers: {},
        audit_report_signed_on: "2021-03-31",
      },
      {
        client: "TWB",
        code: "PLANNED",
        period_end: "2098-12-31",
        workpapers: {},
        audit_report_signed_on: "2099-03-31",
      },
    ],
    staff: { AT: "Aiko Tanaka" },
  });
});
afterAll(() => firm.tearDown());

async function submit(body: string, engagement = "TWB-FY26") {
  const content: EmailContent = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "",
    body,
    attachments: [],
  };
  const created = await firm.call("junior", "POST", "/work-items", {
    type: "email",
    engagement,
    content,
  });
  const { id } = (await created.json()) as { id: string };
  const res = await firm.call("junior", "POST", `/work-items/${id}/submit`);
  // Submitting doesn't wait for the model (M4.5), so this does.
  await firm.background.idle();
  return ((await res.json()) as { checkId: string }).checkId;
}
/** What was stored for the disclaimer rule. */
async function stored(checkId: string) {
  const { db } = firm.owner;
  const [check] = await db.select().from(s.checks).where(eq(s.checks.id, checkId));
  const ofRule = sql`rule_version_id in (
    select v.id from rule_versions v join rules r on r.id = v.rule_id where r.key = ${RULE})`;
  const applied = await db
    .select({ version: s.ruleVersions.version })
    .from(s.opportunities)
    .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.opportunities.ruleVersionId))
    .where(sql`check_id = ${checkId} and ${ofRule}`);
  const found = await db
    .select({ location: s.findings.location, kind: s.findings.kind })
    .from(s.findings)
    .where(sql`check_id = ${checkId} and ${ofRule}`);
  return { status: check?.status, versions: applied.map((a) => a.version), found };
}
const problem = { location: "email.body", kind: "problem" };
const runAgain = (checkId: string) =>
  runCheck(
    firm.main.db,
    model.ai,
    {
      user: { id: firm.ids.junior, name: "", email: "" },
      organization: { id: firm.organizationId, name: "" },
      role: "junior",
    },
    checkId,
  );

describe("runCheck", () => {
  it("stores the opportunity and the finding", async () => {
    const checkId = await submit("Draft revenue is €8.2 million.");
    expect(await stored(checkId)).toEqual({ status: "done", versions: [1], found: [problem] });
  });

  it("stores the opportunity without a finding when the rule was followed", async () => {
    const text = String(playbook.constants.draft_disclaimer);
    const checkId = await submit(`Draft revenue is €8.2 million.\n${text}`);
    expect(await stored(checkId)).toEqual({ status: "done", versions: [1], found: [] });
  });

  it("stores nothing when the rule doesn't apply", async () => {
    const checkId = await submit("Dear Ben, thank you for your time today.");
    expect(await stored(checkId)).toEqual({ status: "done", versions: [], found: [] });
  });

  it("stops asking for the draft disclaimer from the day the audit report is signed", async () => {
    const signed = await submit("Revenue is €8.2 million.", "SIGNED");
    expect(await stored(signed)).toEqual({ status: "done", versions: [], found: [] });
    const planned = await submit("Revenue is €8.2 million.", "PLANNED");
    expect(await stored(planned)).toEqual({ status: "done", versions: [1], found: [problem] });
  });

  it("stores where the problem is, using the client and sender from the register", async () => {
    const checkId = await submit("Tidewater Bakeries is fine.\n\nThx,\njunior");
    const found = await firm.owner.db
      .select({ quote: s.findings.quote, span: s.findings.span })
      .from(s.findings)
      .where(eq(s.findings.checkId, checkId));
    expect(found).toContainEqual({ quote: "Thx", span: { start: 29, end: 32 } });
    expect(found.map((f) => f.quote)).not.toContain("Tidewater Bakeries");
  });

  it("adds nothing when it runs twice", async () => {
    const checkId = await submit("Draft revenue is €8.2 million.");
    await runAgain(checkId);
    expect((await stored(checkId)).found).toHaveLength(1);
  });

  it("uses the newest version of a rule, and skips one that is switched off", async () => {
    const before = await submit("Draft revenue is €8.2 million.");
    const res = await firm.call("admin", "GET", `/playbook/rules/${RULE}`);
    const { rule } = (await res.json()) as { rule: Rule };
    await firm.call("admin", "PUT", `/admin/playbook/rules/${RULE}`, {
      version: 1,
      rule: { ...rule, title: "New title" },
    });
    expect((await stored(await submit("Revenue is €1."))).versions).toEqual([2]);
    expect((await stored(before)).versions).toEqual([1]);
    await firm.call("admin", "PUT", `/admin/playbook/rules/${RULE}/enabled`, { enabled: false });
    expect(await stored(await submit("Revenue is €1."))).toEqual({
      status: "done",
      versions: [],
      found: [],
    });
  });
});

describe("runCheck with AI-judged rules", () => {
  const { statement: TONE } = playbook.rules.find((r) => r.id === "COMM-TONE-01") as Rule;
  const { statement: ASSURANCE } = playbook.rules.find((r) => r.id === "COMM-DIS-02") as Rule;
  const TO_CLIENT = ["COMM-DIS-02", "COMM-STR-02", "COMM-STR-03", "COMM-TONE-01"];
  const BODY = "Dear Ben,\nHurry up with the ledger.";

  /** The check's status, and the AI-judged rules with an opportunity and their findings. */
  async function judged(checkId: string) {
    const { db } = firm.owner;
    const [check] = await db.select().from(s.checks).where(eq(s.checks.id, checkId));
    const rows = await db.execute<{ key: string; findings: unknown[] | null }>(sql`
      select r.key, (select json_agg(json_build_object('kind', f.kind, 'quote', f.quote,
          'span', f.span, 'confidence', round(f.confidence::numeric, 2))) from findings f
          where f.check_id = o.check_id and f.rule_version_id = o.rule_version_id) as findings
      from opportunities o
        join rule_versions v on v.id = o.rule_version_id
        join rules r on r.id = v.rule_id
      where o.check_id = ${checkId} and v.content -> 'check' ->> 'type' = 'ai_judged'
      order by r.key`);
    return {
      status: check?.status,
      finished: check?.finishedAt !== null,
      rules: rows.map((row) => row.key),
      findings: rows.flatMap((row) => row.findings ?? []),
    };
  }
  const breaks =
    (statement: string, verdict: Awaited<ReturnType<Answer>>): Answer =>
    (prompt) =>
      prompt.includes(statement) ? { violated: true, ...verdict } : {};

  it("stores opportunities, findings with their confidence, and questions", async () => {
    answer = breaks(TONE, { quote: "Hurry up", confidence: "medium" });
    expect(await judged(await submit(BODY))).toEqual({
      status: "done",
      finished: true,
      rules: TO_CLIENT,
      findings: [
        { kind: "question", quote: "Hurry up", span: { start: 10, end: 18 }, confidence: 0.6 },
      ],
    });
  });

  it("states a problem only for a rule that has met its accuracy target", async () => {
    answer = breaks(TONE, { quote: "Hurry up", confidence: "high" });
    const kinds = async () => (await judged(await submit(BODY))).findings;
    expect(await kinds()).toMatchObject([{ kind: "question", confidence: 0.9 }]);

    const { db } = firm.owner;
    const ofTone = sql`rule_id in (select id from rules where key = 'COMM-TONE-01'
      and organization_id = ${firm.organizationId})`;
    await db.update(s.ruleVersions).set({ scored: true }).where(ofTone);
    try {
      expect(await kinds()).toMatchObject([{ kind: "problem", confidence: 0.9 }]);
      answer = breaks(TONE, { quote: "Hurry up", confidence: "medium" });
      expect(await kinds()).toMatchObject([{ kind: "question", confidence: 0.6 }]);
    } finally {
      await db.update(s.ruleVersions).set({ scored: false }).where(ofTone);
    }
  });

  it("asks again when the quote isn't in the work, and stores the second answer", async () => {
    let asked = 0;
    answer = (prompt) => {
      if (!prompt.includes(TONE)) return {};
      return { violated: true, quote: ++asked === 1 ? "Hurry down" : "Hurry up" };
    };
    expect(await judged(await submit(BODY))).toMatchObject({
      status: "done",
      rules: TO_CLIENT,
      findings: [{ quote: "Hurry up" }],
    });
    expect(asked).toBe(2);
  });

  it("ends as failed, with the other results, when no quote is in the work", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    answer = breaks(TONE, { quote: "Hurry down" });
    const result = await judged(await submit(BODY));
    log.mockRestore();
    expect(result).toMatchObject({ status: "failed", findings: [] });
    expect(result.rules).toEqual(TO_CLIENT.filter((id) => id !== "COMM-TONE-01"));
  });

  it("asks nothing about a rule whose conditions don't hold", async () => {
    model.requests.length = 0;
    const content = { to: { type: "internal", name: "Maria" }, subject: "", body: BODY };
    const created = await firm.call("junior", "POST", "/work-items", {
      type: "email",
      engagement: "TWB-FY26",
      content: { ...content, attachments: [] },
    });
    const { id } = (await created.json()) as { id: string };
    const res = await firm.call("junior", "POST", `/work-items/${id}/submit`);
    const { checkId } = (await res.json()) as { checkId: string };
    expect(await judged(checkId)).toMatchObject({ status: "done", rules: [] });
    expect(model.requests).toEqual([]);
  });

  it("tells the model whether the audit report is signed", async () => {
    model.requests.length = 0;
    await submit(BODY, "SIGNED");
    expect(model.requests).toHaveLength(4);
    for (const { prompt } of model.requests) expect(prompt).not.toContain("not signed yet");
  });

  it("asks the model after the deterministic results are stored, with the check running", async () => {
    const seen: unknown[] = [];
    answer = async () => {
      const rows = await firm.owner.db.execute(sql`
        select c.status, count(o.id)::int > 0 as stored from checks c
          left join opportunities o on o.check_id = c.id
        where c.created_at = (select max(created_at) from checks
          where organization_id = ${firm.organizationId})
        group by c.id`);
      seen.push(rows[0]);
      return {};
    };
    await submit(BODY);
    expect(seen).toEqual(TO_CLIENT.map(() => ({ status: "running", stored: true })));
  });

  describe("when the model can't answer for one rule", () => {
    /** Submits while one rule can't be judged. The junior's submit still succeeds. */
    async function submitWithoutAnswer() {
      const log = vi.spyOn(console, "error").mockImplementationOnce(() => {});
      answer = (prompt) => {
        if (prompt.includes(ASSURANCE)) throw new AiUnavailableError([]);
        return prompt.includes(TONE) ? { violated: true, quote: "Hurry up" } : {};
      };
      const checkId = await submit(BODY);
      expect(checkId).toBeTruthy();
      expect(log).toHaveBeenCalledOnce();
      log.mockRestore();
      return checkId;
    }

    it("keeps every other result and ends as failed", async () => {
      const checkId = await submitWithoutAnswer();
      const result = await judged(checkId);
      expect(result).toMatchObject({ status: "failed", finished: true });
      expect(result.rules).toEqual(TO_CLIENT.filter((id) => id !== "COMM-DIS-02"));
      expect(result.findings).toHaveLength(1);
      const all = await firm.owner.db
        .select()
        .from(s.opportunities)
        .where(eq(s.opportunities.checkId, checkId));
      expect(all.length).toBeGreaterThan(result.rules.length);
    });

    it("can be run again for only the missing rule, even if other rules changed", async () => {
      const checkId = await submitWithoutAnswer();
      const res = await firm.call("admin", "GET", "/playbook/rules/COMM-TONE-01");
      const { rule, version } = (await res.json()) as { rule: Rule; version: number };
      await firm.call("admin", "PUT", "/admin/playbook/rules/COMM-TONE-01", {
        version,
        rule: { ...rule, title: "New title" },
      });
      answer = followsAll;
      model.requests.length = 0;
      await runAgain(checkId);
      expect(model.requests).toHaveLength(1);
      expect(model.requests[0]?.prompt).toContain(ASSURANCE);
      const result = await judged(checkId);
      expect(result).toMatchObject({ status: "done", rules: TO_CLIENT });
      expect(result.findings).toHaveLength(1);

      await runAgain(checkId);
      expect(model.requests).toHaveLength(1);
      expect(await judged(checkId)).toEqual(result);
    });
  });

  it("stores everything once when two runs overlap", async () => {
    let both = () => {};
    const arrived = new Promise<void>((resolve) => {
      both = resolve;
    });
    answer = () => {
      throw new AiUnavailableError([]);
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const checkId = await submit(BODY);
    log.mockRestore();
    let calls = 0;
    answer = async (prompt) => {
      if (++calls === 8) both();
      await arrived;
      return prompt.includes(TONE) ? { violated: true, quote: "Hurry up" } : {};
    };
    await Promise.all([runAgain(checkId), runAgain(checkId)]);
    const result = await judged(checkId);
    expect(result).toMatchObject({ status: "done", rules: TO_CLIENT });
    expect(result.findings).toHaveLength(1);
  });
});

describe("runCheck on a workpaper", () => {
  /** Uploads and submits W09: a line without a source, and the preparer signed as reviewer. */
  async function submitWorkpaper(engagement: string) {
    const bytes = readFileSync(
      new URL("../../../data/labelled/workpapers/W09.xlsx", import.meta.url),
    );
    const data = new FormData();
    data.set("engagement", engagement);
    data.set("file", new File([new Uint8Array(bytes)], "W09.xlsx"));
    const created = await firm.call("junior", "POST", "/work-items/workpaper", data);
    const { id } = (await created.json()) as { id: string };
    const res = await firm.call("junior", "POST", `/work-items/${id}/submit`);
    expect(res.status).toBe(200);
    const { checkId } = (await res.json()) as { checkId: string };
    const rows = await firm.owner.db.execute<Record<string, unknown>>(sql`
      select r.key, o.lines_total, o.lines_failed,
        (select json_agg(f.span -> 'cells') from findings f
          where f.check_id = o.check_id and f.rule_version_id = o.rule_version_id) as cells
      from opportunities o
        join rule_versions v on v.id = o.rule_version_id
        join rules r on r.id = v.rule_id
      where o.check_id = ${checkId} order by r.key`);
    return new Map(rows.map(({ key, ...row }) => [key, row]));
  }

  it("stores cells, and the line counts of a rule about every line", async () => {
    const results = await submitWorkpaper("TWB-FY26");
    expect(results.get("WP-REF-03")).toEqual({ lines_total: 3, lines_failed: 1, cells: [["B11"]] });
    expect(results.get("WP-SIGN-02")).toMatchObject({ lines_total: null, cells: [["B7"]] });
    // The initials are looked up in the firm's staff.
    expect(results.get("WP-SIGN-01")).toMatchObject({ cells: null });
    // F-2 isn't in this small test firm's index.
    expect(results.get("WP-REF-04")).toMatchObject({ cells: [["B12"]] });
  });

  it("leaves out the reference rule when the engagement has no index", async () => {
    const results = await submitWorkpaper("PLANNED");
    expect(results.has("WP-REF-04")).toBe(false);
    expect(results.has("WP-REF-03")).toBe(true);
  });
});
