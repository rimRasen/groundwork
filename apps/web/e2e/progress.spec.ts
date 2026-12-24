/**
 * The progress page shows the numbers of the skill model's first worked example (M6.4).
 * No rule is scored yet, so no junior has evidence. This test writes some, and therefore
 * brings its own firm in the test database: the page's requests go to the real API running
 * in this process, never to the development database.
 */
import { expect, test } from "@playwright/test";
import { evidenceEvents, rules, ruleVersions } from "../../api/src/db/schema.js";
import { playbook } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";

const firm = createTestFirm("progress-e2e");
type Event = typeof evidenceEvents.$inferInsert;

/** The 15th of the month this many months ago. Of the last two, always in the last 90 days. */
const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 15, 12));
};
const nameOf = (date: Date) => date.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

/** Example 1: 10 of 20 in one month, then 3 of 20 from two rules, and three coached problems. */
async function writeEvidence() {
  const { db } = firm.owner;
  await loadPlaybook(db, firm.organizationId, playbook);
  const ours = ({ organizationId }: { organizationId: string }) =>
    organizationId === firm.organizationId;
  const allRules = (await db.select().from(rules)).filter(ours);
  const versions = (await db.select().from(ruleVersions)).filter(ours);
  const events = (count: number, key: string, occurredAt: Date, over: Partial<Event>) => {
    const version = versions.find(
      ({ ruleId }) => ruleId === allRules.find((rule) => rule.key === key)?.id,
    );
    if (!version) throw new Error(`no ${key}`);
    return Array<Event>(count).fill({
      ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior },
      ...{ skillId: version.skillId, ruleId: version.ruleId, ruleVersionId: version.id },
      ...{ kind: "first_draft", occurredAt, ...over },
    });
  };
  const [before, last] = [monthsAgo(2), monthsAgo(1)];
  const error = { result: "error" } as const;
  const correct = { result: "correct" } as const;
  const coached = (outcome: NonNullable<Event["outcome"]>) =>
    events(1, "COMM-DIS-01", last, { kind: "coaching", outcome });
  await db
    .insert(evidenceEvents)
    .values([
      ...events(10, "COMM-DIS-01", before, error),
      ...events(10, "COMM-DIS-01", before, correct),
      ...events(2, "COMM-DIS-01", last, error),
      ...events(6, "COMM-DIS-01", last, correct),
      ...events(1, "COMM-DIS-02", last, error),
      ...events(11, "COMM-DIS-02", last, correct),
      ...coached("fixed_after_question"),
      ...coached("fixed_after_pointer"),
      ...coached("short_on_time"),
    ]);
}

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await writeEvidence();
});
test.afterAll(() => firm.tearDown());

test("a junior's page matches the worked example", async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = request.url().replace(/^.*?\/api/, "");
    const answer = await firm.call("junior", request.method(), path);
    await route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: await answer.text(),
    });
  });
  await page.goto("/progress");

  const skill = page.getByRole("region", { name: "Disclaimers and assurance" });
  // Both months are in the last 90 days: 13 of 40.
  await expect(skill).toContainText("13 of 40 checks found a problem (33%)");
  await expect(skill).toContainText("Developing or Needs work");
  await expect(skill.getByText("Improving", { exact: true })).toBeVisible();
  await skill.getByText("Explain this number").click();
  await expect(skill).toContainText(`Improving: down from 50% in ${nameOf(monthsAgo(2))}.`);
  await expect(skill.getByRole("row", { name: nameOf(monthsAgo(2)) })).toContainText(
    "10 of 20 checks found a problem (50%), likely between 33% and 67%",
  );
  await expect(skill.getByRole("row", { name: nameOf(monthsAgo(1)) })).toContainText(
    "3 of 20 checks found a problem (15%), likely between 6% and 32%",
  );
  await expect(page.getByText("You fixed 2 of 3 problems yourself.")).toBeVisible();
  const tone = page.getByRole("region", { name: "Professional tone" });
  await expect(tone).toContainText("Not enough evidence yet");
  await expect(tone).not.toContainText("%");
});
