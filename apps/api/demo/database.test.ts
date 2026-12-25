/** What the demo finds in a database, and the email it prepares. Needs the test database. */
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { installClock, removeClock } from "../simulation/clock.js";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { playbook, register } from "../src/labelled/work.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "../test/env.js";
import { createTestFirm } from "../test/firm.js";
import {
  addSampleEmail,
  hasFirm,
  historyState,
  probeDatabase,
  sampleEmail,
  sampleEmailState,
} from "./database.js";

const SLUG = "demo-test";
const JUNIOR = `junior@${SLUG}.test`;
const replay = createAiClientFromSettings(loadAiSettings({ LLM_MODE: "replay" }));
const firm = createTestFirm(SLUG, replay);
const { db } = firm.owner;

beforeAll(() => firm.setUp());
afterEach(() => removeClock(db));
afterAll(() => firm.tearDown());

it("tells apart why a database can't be used", async () => {
  const changed = (change: (url: URL) => void) => {
    const url = new URL(testDatabaseUrl);
    change(url);
    return url.href;
  };
  expect(await probeDatabase(testDatabaseOwnerUrl, testDatabaseUrl)).toBe("ready");
  const wrongPassword = changed((url) => (url.password = "wrong"));
  expect(await probeDatabase(testDatabaseOwnerUrl, wrongPassword)).toBe("refused");
  const missing = changed((url) => (url.pathname = "/groundwork_not_there"));
  expect(await probeDatabase(missing)).toBe("no_database");
  // Port 9 is for throwing data away; nothing listens there.
  expect(await probeDatabase(changed((url) => (url.port = "9")))).toBe("waiting");
}, 20_000);

it("counts the firm as there once its playbook is", async () => {
  expect(await hasFirm(db, SLUG)).toBe(false);
  await loadRegister(db, firm.organizationId, register);
  expect(await hasFirm(db, SLUG)).toBe(false);
  await loadPlaybook(db, firm.organizationId, playbook);
  expect(await hasFirm(db, SLUG)).toBe(true);
});

it("sees whether a simulated history was finished", async () => {
  expect(await historyState(db, "no-such-firm")).toBe("missing");
  expect(await historyState(db, SLUG)).toBe("unfinished");
  const [skill] = await db
    .select({ id: s.skills.id })
    .from(s.skills)
    .where(eq(s.skills.organizationId, firm.organizationId))
    .limit(1);
  await db.insert(s.skillSnapshots).values({
    organizationId: firm.organizationId,
    juniorId: firm.ids.junior,
    skillId: skill?.id as string,
    ...{ month: "2026-11-01", opportunities: 3, problems: 1, trend: "no_clear_change" },
  });
  expect(await historyState(db, SLUG)).toBe("complete");
  // Its clock is still there: the process was ended while it wrote.
  await installClock(db);
  expect(await historyState(db, SLUG)).toBe("unfinished");
});

it("prepares one email whose check is complete without a model", async () => {
  expect(await sampleEmailState(db, "nobody@demo-test.test")).toBe("no_junior");
  expect(await sampleEmailState(db, JUNIOR)).toBe("used");
  const { id } = await addSampleEmail(db, firm.main.db, JUNIOR);
  expect(await sampleEmailState(db, JUNIOR)).toBe("ready");

  await firm.call("junior", "POST", `/work-items/${id}/check`, {});
  await firm.background.idle();
  const [check] = await db
    .select({ status: s.checks.status })
    .from(s.checks)
    .where(eq(s.checks.juniorId, firm.ids.junior));
  expect(check?.status).toBe("done");
  const found = await db
    .select({ rule: s.rules.key })
    .from(s.findings)
    .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.findings.ruleVersionId))
    .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
    .where(eq(s.findings.juniorId, firm.ids.junior))
    .orderBy(s.rules.key);
  expect(found.map(({ rule }) => rule)).toEqual(["COMM-STR-05", "COMM-TONE-01"]);
});

it("counts a changed or submitted email as used, and adds a new one beside it", async () => {
  const { content } = sampleEmail();
  await db
    .update(s.workItemRevisions)
    .set({ content: { ...content, body: "Dear Hannah," } })
    .where(sql`${s.workItemRevisions.juniorId} = ${firm.ids.junior}`);
  expect(await sampleEmailState(db, JUNIOR)).toBe("used");
  await addSampleEmail(db, firm.main.db, JUNIOR);
  expect(await sampleEmailState(db, JUNIOR)).toBe("ready");
  await db
    .update(s.workItems)
    .set({ status: "submitted", submittedAt: sql`now()` })
    .where(eq(s.workItems.juniorId, firm.ids.junior));
  expect(await sampleEmailState(db, JUNIOR)).toBe("used");
  const texts = await db
    .select({ content: s.workItemRevisions.content })
    .from(s.workItemRevisions)
    .where(eq(s.workItemRevisions.juniorId, firm.ids.junior));
  expect(texts).toContainEqual({ content: { ...content, body: "Dear Hannah," } });
});
