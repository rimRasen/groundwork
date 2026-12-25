/**
 * A readiness report from draft to final with a comment of the junior, on screen and on
 * paper (M7.6), with a firm, evidence and frozen months of its own.
 */
import { expect, type Page, test } from "@playwright/test";
import { runSnapshots } from "../../api/src/evidence/snapshots.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { signInAs, writeEvidence } from "./firm-with-evidence.js";

const firm = createTestFirm("reports-e2e");
const COMMENT = "Two of these clients were new to me.\nI have asked for a second example.";

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await writeEvidence(firm);
  await runSnapshots(firm.main.db, new Date());
});
test.afterAll(() => firm.tearDown());

/** What both read, without the ids that React makes up. */
async function bothRead(page: Page) {
  const report = page.getByRole("article", { name: /^junior, / });
  const html = await report.evaluate((element) => element.outerHTML);
  return html.replace(/_r_\w+_/g, "id");
}
const tooWide = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("a report goes from draft to final, with the junior's comment", async ({ page, browser }) => {
  await signInAs(page, firm, "manager");
  await page.goto("/reports");
  await page.getByRole("button", { name: "Make a report" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/^A draft can't be deleted/)).toBeVisible();
  await dialog.getByRole("button", { name: "Make the draft" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Readiness report: junior");
  const skill = page.getByRole("region", { name: "All skills in these months" });
  await expect(skill.getByText(/^13 of 40 checks found a problem \(33%\)/)).toBeVisible();

  const theirs = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(theirs, firm, "junior");
  await theirs.goto("/reports");
  await expect(theirs.getByText(/^No report has been shared with you/)).toBeVisible();
  await theirs.goto(page.url());
  await expect(theirs.getByRole("heading", { level: 1 })).toHaveText("This report isn't here");

  // With the keyboard alone.
  await page.getByRole("button", { name: "Share with junior" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByText(/You can't take this back/)).toBeVisible();
  await dialog.getByRole("button", { name: "Share with junior" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Shared\. junior can read/)).toBeFocused();
  await expect(page.getByText(/^You can make this report final once/)).toBeVisible();

  await theirs.goto("/reports");
  await theirs.getByRole("link", { name: /^junior, / }).click();
  await theirs.getByLabel("On “All skills in these months”").fill(COMMENT);
  await theirs.getByRole("button", { name: "Save my comments" }).click();
  await expect(theirs.getByText(/^Saved\. Your managers can read/)).toBeFocused();

  // A question holds the report back until it is answered.
  await theirs.getByRole("button", { name: "Question a number" }).click();
  await theirs.getByLabel("Your question").fill("Why 13?");
  await theirs.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(theirs.getByText(/^Asked\./)).toBeFocused();
  await page.reload();
  await expect(page.getByText(/^junior questions a number in these months/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Make final" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Answer the question about/ }).click();
  await dialog.getByLabel("Your answer").fill("Ten of them were in one month.");
  await dialog.getByRole("button", { name: "Send the answer" }).click();
  await expect(page.getByText(/^Answered\./)).toBeFocused();
  await theirs.reload();
  const seen = theirs.getByRole("region", { name: "Who opened this report" });
  await expect(seen.getByRole("listitem")).toHaveText([/^manager, on /]);

  await page.reload();
  await expect(page.getByRole("figure").first()).toContainText(
    "Two of these clients were new to me.",
  );
  expect(await bothRead(page)).toBe(await bothRead(theirs));
  await page.getByRole("button", { name: "Make final" }).click();
  await dialog.getByRole("button", { name: "Make final" }).click();
  await expect(page.getByText("This report is final now.")).toBeFocused();

  await theirs.reload();
  await expect(theirs.getByText(/^Final since/)).toBeVisible();
  await expect(theirs.getByRole("textbox")).toHaveCount(0);
  expect(await bothRead(page)).toBe(await bothRead(theirs));

  // On paper: the comment, the state and the date, and nothing to click.
  await theirs.emulateMedia({ media: "print" });
  await theirs.setViewportSize({ width: 680, height: 1000 });
  await expect(theirs.getByText(/^Printed from Groundwork/)).toBeVisible();
  await expect(theirs.getByText("Ten of them were in one month.")).toBeVisible();
  await expect(theirs.getByRole("figure").first()).toContainText(
    "I have asked for a second example.",
  );
  await expect(theirs.getByRole("navigation")).toBeHidden();
  await expect(theirs.getByRole("button")).toHaveCount(0);
  await expect(theirs.getByRole("link")).toHaveCount(0);
  expect(await tooWide(theirs)).toBeLessThanOrEqual(0);

  // On a phone.
  await theirs.emulateMedia({ media: "screen" });
  await theirs.setViewportSize({ width: 360, height: 800 });
  expect(await tooWide(theirs)).toBeLessThanOrEqual(0);
  await theirs.close();
});
