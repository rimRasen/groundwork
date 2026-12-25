/**
 * The progress page shows the numbers of the skill model's first worked example (M6.4), with
 * a firm and evidence of its own (`firm-with-evidence.ts`).
 */
import { expect, test } from "@playwright/test";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { monthsAgo, signInAs, writeEvidence } from "./firm-with-evidence.js";

const firm = createTestFirm("progress-e2e");
const nameOf = (date: Date) => date.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await writeEvidence(firm);
});
test.afterAll(() => firm.tearDown());

test("a junior's page matches the worked example", async ({ page }) => {
  await signInAs(page, firm, "junior");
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
  // Coached last month, so nothing can have lasted six weeks yet.
  await expect(page.getByRole("region", { name: "What you've made stick" })).toContainText(
    "No rule to name yet.",
  );
  const tone = page.getByRole("region", { name: "Professional tone" });
  await expect(tone).toContainText("Not enough evidence yet");
  await expect(tone).not.toContainText("%");
});
