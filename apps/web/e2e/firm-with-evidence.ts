/**
 * No rule is scored yet, so no junior has evidence. A test that needs some brings its own
 * firm in the test database: the page's requests go to the real API running in the test's
 * process, never to the development database.
 */
import type { Page } from "@playwright/test";
import { evidenceEvents, rules, ruleVersions } from "../../api/src/db/schema.js";
import { playbook } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import type { createTestFirm, Who } from "../../api/test/firm.js";

type Firm = ReturnType<typeof createTestFirm>;
type Event = typeof evidenceEvents.$inferInsert;

/** The 15th of the month this many months ago. Of the last two, always in the last 90 days. */
export const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 15, 12));
};

/**
 * Example 1 of the skill model: 10 of 20 in one month, then 3 of 20 from two rules, and three
 * coached problems.
 */
export async function writeEvidence(firm: Firm) {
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

/** Every request of the page is answered by the firm's API, for this person. */
export const signInAs = (page: Page, firm: Firm, who: Who) =>
  page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = request.url().replace(/^.*?\/api/, "");
    const body = request.postData() ? request.postDataJSON() : undefined;
    const answer = await firm.call(who, request.method(), path, body);
    await route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: await answer.text(),
    });
  });
