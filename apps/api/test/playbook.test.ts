/** The playbook in the database and over the API (M3.3). */
import { readFileSync } from "node:fs";
import { parsePlaybookYaml, type Rule, RuleSchema } from "@groundwork/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "../src/db/schema.js";
import { loadRegister, parseRegister } from "../src/firm/register.js";
import { reasons } from "../src/mentor/reasons.js";
import { hints } from "../src/mentor/words.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { createTestFirm } from "./firm.js";

const read = (file: string) =>
  readFileSync(new URL(`../../../data/firm/${file}`, import.meta.url), "utf8");
const playbook = parsePlaybookYaml(read("playbook.yaml"));
const standards = {
  CCS: read("client-communication-standard.md"),
  WPS: read("workpaper-standard.md"),
};
const firm = createTestFirm("playbook-test");
const versions = () =>
  firm.owner.db
    .select()
    .from(s.ruleVersions)
    .where(eq(s.ruleVersions.organizationId, firm.organizationId));

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook, standards);
});
afterAll(() => firm.tearDown());

type Listed = { id: string; version: number; enabled: boolean; scored: boolean; rule: Rule };
const list = async (who: "admin" | "junior" | "outsider") => {
  const res = await firm.call(who, "GET", "/playbook");
  expect(res.status).toBe(200);
  return (await res.json()) as { skills: { id: string }[]; rules: Listed[] };
};
const get = async (id: string) => {
  const res = await firm.call("admin", "GET", `/playbook/rules/${id}`);
  return (await res.json()) as Listed & { versions: { version: number; rule: Rule }[] };
};

describe("loading a playbook", () => {
  it("stores every rule as version 1, not scored yet (D-019)", async () => {
    const { rules, skills } = await list("junior");
    expect(rules.map((r) => r.id).sort()).toEqual(playbook.rules.map((r) => r.id).sort());
    expect(skills).toHaveLength(playbook.skills.length);
    expect(rules.every((r) => r.version === 1 && !r.scored)).toBe(true);
    const off = rules.filter((r) => !r.enabled).map((r) => r.id);
    expect(off).toEqual(["WP-CONC-04"]);
  });

  it("changes nothing the second time, and adds a version only for a changed rule", async () => {
    const before = (await versions()).length;
    await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
    expect(await versions()).toHaveLength(before);
    const [first, ...rest] = playbook.rules;
    if (!first) throw new Error("empty playbook");
    const changed = { ...playbook, rules: [{ ...first, title: "A new title" }, ...rest] };
    await loadPlaybook(firm.owner.db, firm.organizationId, changed);
    expect(await versions()).toHaveLength(before + 1);
    expect((await get(first.id)).rule.title).toBe("A new title");
  });
});

describe("rules stored when settings still named columns (M17.5)", () => {
  // As main stored them before: written past the column type, the way they lie in a database.
  const old: Record<string, object> = {
    "WP-ACC-01": { columns: ["C", "D", "E"], tolerance: 0.5 },
    "WP-ACC-03": { total_column: "D", tolerance: 0.5 },
  };

  it("read as naming parts, and stay the same version, also scored", async () => {
    for (const [key, params] of Object.entries(old)) {
      const { count } = await firm.owner.sql`
        update rule_versions set scored = true,
          content = jsonb_set(content, '{check,params}', ${JSON.stringify(params)}::text::jsonb)
        from rules where rules.id = rule_versions.rule_id and rules.key = ${key}
          and rules.organization_id = ${firm.organizationId}`;
      expect(count).toBe(1);
    }
    const before = (await versions()).length;
    // Only these two: the test above changed the title of another rule.
    const same = playbook.rules.filter(({ id }) => id in old);
    await loadPlaybook(firm.owner.db, firm.organizationId, { ...playbook, rules: same });
    expect(await versions()).toHaveLength(before);
    for (const id of Object.keys(old)) {
      const now = await get(id);
      expect([now.version, now.scored]).toEqual([1, true]);
      expect(now.rule).toEqual({ ...playbook.rules.find((rule) => rule.id === id), enabled: true });
      expect(now.versions[0]?.rule.check).toEqual(now.rule.check);
    }
  });

  it("can still be saved by a page that was open before", async () => {
    const { rule } = await get("WP-ACC-01");
    const sent = { ...rule, check: { ...rule.check, params: old["WP-ACC-01"] } };
    const res = await firm.call("admin", "PUT", "/admin/playbook/rules/WP-ACC-01", {
      ...{ version: 1, rule: sent },
    });
    expect(await res.json()).toEqual({ id: "WP-ACC-01", version: 1 });
  });
});

describe("the playbook over the API", () => {
  it("belongs to one organization", async () => {
    expect((await list("outsider")).rules).toEqual([]);
    expect((await firm.call("outsider", "GET", "/playbook/rules/COMM-DIS-01")).status).toBe(404);
  });

  it("is changed by admins only", async () => {
    for (const who of ["junior", "manager"] as const) {
      expect((await firm.call(who, "POST", "/admin/playbook/rules", {})).status).toBe(403);
      expect((await firm.call(who, "PUT", "/admin/playbook/rules/COMM-DIS-01", {})).status).toBe(
        403,
      );
      const off = await firm.call(who, "PUT", "/admin/playbook/rules/COMM-DIS-01/enabled", {});
      expect(off.status).toBe(403);
    }
  });

  it("keeps the old version when a rule is edited", async () => {
    const { rule } = await get("COMM-DIS-01");
    const edited = { ...rule, statement: `${rule.statement} Always.` };
    const put = (version: number, body: unknown = edited) =>
      firm.call("admin", "PUT", "/admin/playbook/rules/COMM-DIS-01", { version, rule: body });
    const res = await put(1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "COMM-DIS-01", version: 2 });
    const after = await get("COMM-DIS-01");
    expect(after.version).toBe(2);
    expect(after.scored).toBe(false);
    expect(after.versions.map((v) => [v.version, v.rule.statement])).toEqual([
      [2, edited.statement],
      [1, rule.statement],
    ]);
    // Saving without a change makes no version; editing an old version is refused.
    expect(await (await put(2)).json()).toEqual({ id: "COMM-DIS-01", version: 2 });
    const stale = await put(1, rule);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: { code: "rule_changed" } });
  });

  it("stays scored when only the title, severity or source changes (D-019)", async () => {
    const id = "COMM-CONF-01";
    await firm.owner.db.execute(sql`
      update rule_versions set scored = true from rules
      where rules.id = rule_versions.rule_id and rules.key = ${id}
        and rules.organization_id = ${firm.organizationId}`);
    const { rule } = await get(id);
    const put = async (version: number, change: Partial<Rule>) => {
      const next = { version, rule: { ...rule, ...change } };
      await firm.call("admin", "PUT", `/admin/playbook/rules/${id}`, next);
      const { version: now, scored } = await get(id);
      return { now, scored };
    };
    expect(await put(1, { title: "Clearer title" })).toEqual({ now: 2, scored: true });
    expect(await put(2, { statement: "Something else is required now." })).toEqual({
      now: 3,
      scored: false,
    });
  });

  it("takes prepared questions, and stays scored when only they change (D-019, D-023)", async () => {
    const id = "COMM-CONF-02";
    await firm.owner.db.execute(sql`
      update rule_versions set scored = true from rules
      where rules.id = rule_versions.rule_id and rules.key = ${id}
        and rules.organization_id = ${firm.organizationId}`);
    const { questions: _, ...rule } = (await get(id)).rule;
    const put = (version: number, body: unknown) =>
      firm.call("admin", "PUT", `/admin/playbook/rules/${id}`, { version, rule: body });

    const questions = ["What could a competitor learn from this email?"];
    expect(await (await put(1, { ...rule, questions })).json()).toEqual({ id, version: 2 });
    const added = await get(id);
    expect(added.scored).toBe(true);
    expect(added.rule.questions).toEqual(questions);
    expect((await put(2, rule)).status).toBe(200);
    const removed = await get(id);
    expect([removed.version, removed.scored]).toEqual([3, true]);
    expect(removed.rule).not.toHaveProperty("questions");

    const refused = await put(3, { ...rule, questions: ["Name no other client."] });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({
      error: { code: "invalid_input", fields: ["questions.0"] },
    });
  });

  it("names every wrong field", async () => {
    const { rule } = await get("COMM-DIS-02");
    const put = (body: unknown) =>
      firm.call("admin", "PUT", "/admin/playbook/rules/COMM-DIS-02", { version: 1, rule: body });
    const wrongShape = await put({ ...rule, title: "", severity: "huge" });
    expect(wrongShape.status).toBe(422);
    expect(await wrongShape.json()).toEqual({
      error: { code: "invalid_input", fields: ["title", "severity"] },
    });
    // These need the whole playbook to notice.
    const wrongLinks = await put({ ...rule, skill: "comm.nothing", location: "wp.totals" });
    expect(await wrongLinks.json()).toEqual({
      error: { code: "invalid_input", fields: ["skill", "location"] },
    });
    expect(await (await put({ ...rule, id: "COMM-DIS-99" })).json()).toEqual({
      error: { code: "invalid_input", fields: ["id"] },
    });
  });

  it("refuses settings that the check can't run with, and names them (M3.4)", async () => {
    const refused = async (id: string, params: Record<string, unknown>) => {
      const { rule, version } = await get(id);
      const edited = { ...rule, check: { ...rule.check, params } };
      const path = `/admin/playbook/rules/${id}`;
      const res = await firm.call("admin", "PUT", path, { version, rule: edited });
      expect(res.status).toBe(422);
      expect((await get(id)).version).toBe(version);
      return ((await res.json()) as { error: { fields: string[] } }).error.fields;
    };
    expect(await refused("COMM-STR-01", { pattern: "([" })).toEqual(["check.params.pattern"]);
    expect(await refused("COMM-STR-01", { pattern: null })).toEqual(["check.params.pattern"]);
    expect(await refused("WP-ACC-01", { amounts: [], tolerance: null })).toEqual([
      "check.params.amounts",
      "check.params.tolerance",
    ]);
    // It looks like the name of a constant, which only a playbook file has.
    expect(await refused("COMM-CONF-01", { text: "$100 is draft." })).toEqual(["check"]);
  });

  it("adds a rule once", async () => {
    const { rule } = await get("COMM-TONE-01");
    const add = () =>
      firm.call("admin", "POST", "/admin/playbook/rules", { ...rule, id: "COMM-TONE-90" });
    expect((await add()).status).toBe(201);
    expect((await get("COMM-TONE-90")).version).toBe(1);
    const again = await add();
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: { code: "rule_exists" } });
  });

  it("switches a rule off and on, keeping its history, also when the file is loaded again", async () => {
    const { versions: before } = await get("COMM-STR-02");
    const set = (enabled: boolean) =>
      firm.call("admin", "PUT", "/admin/playbook/rules/COMM-STR-02/enabled", { enabled });
    expect((await set(false)).status).toBe(200);
    await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
    const off = await get("COMM-STR-02");
    expect(off.enabled).toBe(false);
    expect(off.versions).toHaveLength(before.length);
    await set(true);
    expect((await get("COMM-STR-02")).enabled).toBe(true);
  });
});

describe("prepared questions", () => {
  it("are left out of everything a junior can read", async () => {
    const id = "COMM-TONE-02";
    const questions = ["How would this read to someone who doesn't know you?"];
    const { rule, version } = await get(id);
    const saved = { version, rule: { ...rule, questions } };
    await firm.call("admin", "PUT", `/admin/playbook/rules/${id}`, saved);
    const text = async (who: "junior" | "manager" | "admin", path: string) => {
      const res = await firm.call(who, "GET", path);
      expect(res.status).toBe(200);
      return res.text();
    };
    // The firm's own playbook has them for most rules.
    const real = playbook.rules.flatMap((r) => r.questions ?? []);
    expect(real.length).toBeGreaterThan(20);
    const all = await text("junior", "/playbook");
    for (const question of real) expect(all).not.toContain(question);
    for (const path of ["/playbook", `/playbook/rules/${id}`]) {
      const forJunior = await text("junior", path);
      expect(forJunior).not.toContain("questions");
      expect(forJunior).not.toContain(questions[0]);
      expect(forJunior).toContain(rule.statement);
      expect(await text("manager", path)).toContain(questions[0]);
      expect(await text("admin", path)).toContain(questions[0]);
    }
  });
});

describe("what a junior reads of a rule (D-036)", () => {
  const RULE = ["applies_to", "id", "severity", "skill", "source", "statement", "title"];
  const HELD_BACK = ["applies_when", "check", "enabled", "examples", "location", "questions"];
  const NOW = ["enabled", "id", "reason", "rule", "scored", "version"];
  const VERSION = ["createdAt", "rule", "scored", "version"];
  const keys = (value: object) => Object.keys(value).sort();
  type ForJunior = Listed & { reason: string };
  type WithVersions = ForJunior & { versions: { version: number; rule: Rule }[] };
  const read = async <T>(who: "junior" | "manager" | "admin", path: string) => {
    const res = await firm.call(who, "GET", path);
    expect(res.status).toBe(200);
    return (await res.json()) as T;
  };

  // `enabled` is always true inside of a rule; whether it is on stands beside it.
  it("was decided for every field a rule can have: a new one fails here until it is", () => {
    expect(keys(RuleSchema.shape)).toEqual([...RULE, ...HELD_BACK].sort());
  });

  it("is a list of fields, for every rule and every version, whatever is stored", async () => {
    const id = "COMM-STR-03";
    const { rule, version } = await get(id);
    const examples = { good: "A good one of before.", bad: "A bad one of before." };
    const saved = { version, rule: { ...rule, examples } };
    expect((await firm.call("admin", "PUT", `/admin/playbook/rules/${id}`, saved)).status).toBe(
      200,
    );
    // Fields that nobody has decided on yet, in the rule and in its source.
    await firm.owner.db.execute(sql`
      update rule_versions
      set content = jsonb_set(content || '{"new_field": "secret"}', '{source,page}', '"secret"')
      from rules where rules.id = rule_versions.rule_id and rules.key = ${id}
        and rules.organization_id = ${firm.organizationId}`);

    const { rules } = await read<{ rules: ForJunior[] }>("junior", "/playbook");
    expect(rules.length).toBeGreaterThanOrEqual(playbook.rules.length);
    for (const one of rules) {
      expect(keys(one)).toEqual(NOW);
      expect(keys(one.rule)).toEqual(RULE);
      expect(keys(one.rule.source)).toEqual(["document", "section"]);
    }
    const one = await read<WithVersions>("junior", `/playbook/rules/${id}`);
    expect(keys(one)).toEqual([...NOW, "versions"].sort());
    expect(one.versions.map((v) => v.version)).toEqual([version + 1, version]);
    for (const old of [one, ...one.versions]) {
      expect(keys(old.rule)).toEqual(RULE);
      expect(keys(old.rule.source)).toEqual(["document", "section"]);
    }
    for (const old of one.versions) expect(keys(old)).toEqual(VERSION);
    const { title, statement, severity, source } = rule;
    expect(one.rule).toMatchObject({ title, statement, severity, source });
  });

  it("has no example and nothing of the check anywhere in the answer", async () => {
    const all = JSON.stringify(await read("junior", "/playbook"));
    for (const { examples, check } of playbook.rules) {
      const judged = check.type === "ai_judged" ? [check.criterion] : [check.function];
      for (const text of [examples.good, examples.bad, ...judged]) {
        expect(all).not.toContain(JSON.stringify(text).slice(1, -1));
      }
    }
  });

  it("says why the rule matters, in the mentor's words", async () => {
    const { rules } = await read<{ rules: ForJunior[] }>("junior", "/playbook");
    const reasonOf = (id: string) => rules.find((one) => one.id === id)?.reason;
    for (const { id } of playbook.rules) expect(reasonOf(id)).toBe(reasons[id]?.why);
    // An admin added this one, so nobody wrote a reason for it.
    expect(reasonOf("COMM-TONE-90")).toBe(hints.why.email);
  });

  it("says whether the rule is on", async () => {
    const set = (enabled: boolean) =>
      firm.call("admin", "PUT", "/admin/playbook/rules/WP-REF-01/enabled", { enabled });
    await set(false);
    const off = await read<WithVersions>("junior", "/playbook/rules/WP-REF-01");
    expect([off.enabled, off.versions.length]).toEqual([false, 1]);
    await set(true);
  });

  it("changes nothing for managers and admins", async () => {
    for (const who of ["manager", "admin"] as const) {
      const { rules } = await read<{ rules: Listed[] }>(who, "/playbook");
      const one = await read<WithVersions>(who, "/playbook/rules/WP-SIGN-01");
      const stored = playbook.rules.find(({ id }) => id === "WP-SIGN-01");
      expect(one.rule).toEqual({ ...stored, enabled: true });
      expect(one.versions[0]?.rule).toEqual(one.rule);
      expect(rules.find(({ id }) => id === "WP-SIGN-01")?.rule).toEqual(one.rule);
      expect(keys(one)).toEqual(["enabled", "id", "rule", "scored", "version", "versions"]);
    }
  });
});

describe("a section of a standard", () => {
  const section = (who: "junior" | "manager" | "admin" | "outsider", path = "CCS/2.2") =>
    firm.call(who, "GET", `/playbook/sections/${path}`);

  it("can be read by everyone in the firm, and by nobody else", async () => {
    for (const who of ["junior", "manager", "admin"] as const) {
      const res = await section(who);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        document: { id: "CCS", name: "Client Communication Standard" },
        section: "2.2",
        title: "Requests",
        text: expect.stringMatching(/^When an email asks the client for something/),
      });
    }
    expect((await section("outsider")).status).toBe(404);
    expect((await firm.app.request("/playbook/sections/CCS/2.2")).status).toBe(401);
  });

  it("is not found when the document has no such section", async () => {
    for (const path of ["CCS/9.9", "XXX/2.2"]) {
      const res = await section("junior", path);
      expect([res.status, await res.json()]).toEqual([
        404,
        { error: { code: "section_not_found" } },
      ]);
    }
  });

  it("exists for every rule, and follows the document when it is loaded again", async () => {
    for (const { source } of playbook.rules) {
      expect((await section("junior", `${source.document}/${source.section}`)).status).toBe(200);
    }
    const CCS = "# New Standard (CCS)\n\n### 2.2 Asking\nAsk.";
    const text = async () => (await section("junior")).json();
    await loadPlaybook(firm.owner.db, firm.organizationId, playbook, { CCS });
    expect(await text()).toMatchObject({ document: { name: "New Standard" }, text: "Ask." });
    expect((await section("junior", "CCS/3.1")).status).toBe(404);
    // Without the document's text nothing changes.
    await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
    expect(await text()).toMatchObject({ document: { name: "New Standard" }, text: "Ask." });
    expect((await section("junior", "WPS/2.1")).status).toBe(200);
  });
});

describe("the firm's register", () => {
  const register = parseRegister(read("register.yaml"));

  it("agrees with the playbook's client names and engagement codes", () => {
    const names = playbook.constants.client_names as string[];
    expect(names.every((name) => register.clients.some((c) => c.name.startsWith(name)))).toBe(true);
    const pattern = String(playbook.constants.engagement_code_pattern);
    expect(register.engagements.every((e) => pattern.includes(e.code))).toBe(true);
  });

  it("loads clients, engagements, workpapers and staff, twice without a change", async () => {
    await loadRegister(firm.owner.db, firm.organizationId, register);
    await loadRegister(firm.owner.db, firm.organizationId, register);
    const count = async (
      table: "clients" | "engagements" | "engagement_workpapers" | "firm_staff",
    ) => {
      const rows = await firm.owner.db.execute<{ n: number }>(sql`
        select count(*)::int as n from ${sql.identifier(table)}
        where organization_id = ${firm.organizationId}`);
      return rows[0]?.n;
    };
    expect(await count("clients")).toBe(4);
    expect(await count("engagements")).toBe(4);
    expect(await count("engagement_workpapers")).toBe(13);
    expect(await count("firm_staff")).toBe(9);
    const signed = await firm.owner.db
      .select({ code: s.engagements.code, on: s.engagements.auditReportSignedOn })
      .from(s.engagements)
      .where(sql`organization_id = ${firm.organizationId} and audit_report_signed_on is not null`);
    expect(signed).toEqual([{ code: "HRC-FY26", on: "2026-09-30" }]);
  });
});
