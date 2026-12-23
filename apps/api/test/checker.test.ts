/** A check from the submitted email to the stored result (M4.1). */
import { readFileSync } from "node:fs";
import { type EmailContent, parsePlaybookYaml, type Rule } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCheck } from "../src/checker/checker.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm } from "./firm.js";

const firm = createTestFirm("checker-test");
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
    const person = {
      user: { id: firm.ids.junior, name: "", email: "" },
      organization: { id: firm.organizationId, name: "" },
      role: "junior" as const,
    };
    await runCheck(firm.main.db, person, checkId);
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
