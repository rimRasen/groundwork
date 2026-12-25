/**
 * A readiness report from draft to final with a comment of the junior, on screen and on
 * paper (M7.6), and a draft that is deleted (D-030), with a firm, evidence and frozen months
 * of its own.
 */
import { expect, type Page, test } from "@playwright/test";
import { runSnapshots } from "../../api/src/evidence/snapshots.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { signInAs, writeEvidence } from "./firm-with-evidence.js";

const firm = createTestFirm("reports-e2e");
// One firm: a second worker would set it up again while the first one uses it.
test.describe.configure({ mode: "serial" });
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
  await expect(dialog.getByText(/You can delete it as long as nobody has shared it/)).toBeVisible();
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
  const waiting = page.getByText(/^junior hasn't said yet that they are done/);
  await expect(waiting).toBeVisible();

  await theirs.goto("/reports");
  await theirs.getByRole("link", { name: /^junior, / }).click();
  await theirs.getByLabel("On “All skills in these months”").fill(COMMENT);
  await theirs.getByRole("button", { name: "Save my comments" }).click();
  await expect(theirs.getByText(/^Saved\. Your managers can read/)).toBeFocused();
  // A comment alone ends nothing.
  await expect(theirs.getByText(/^Your comments are saved\. The report stays open/)).toBeVisible();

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
  await expect(waiting).toBeVisible();
  await expect(page.getByRole("button", { name: "Make final" })).toHaveCount(0);
  await theirs.getByRole("button", { name: "I'm done" }).click();
  await expect(theirs.getByText(/^You have said that you are done/)).toBeFocused();
  // This one comes after it: it doesn't hold the report back, and is in it without an answer.
  await theirs.getByRole("button", { name: "Question a number" }).click();
  await theirs.getByLabel("Your question").fill("And since when?");
  await theirs.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(theirs.getByText(/^Asked\. Your/)).toBeFocused();
  await page.reload();
  await expect(page.getByText(/^junior has said that they are done/)).toBeVisible();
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
  await expect(
    theirs.getByText(/^Asked on .* not answered by the time this report became final\.$/),
  ).toBeVisible();
  await expect(
    theirs.getByText(/^These skills are about how work is written up\. They say nothing/),
  ).toBeVisible();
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

test("a draft that is deleted leaves a line that both read", async ({ page, browser }) => {
  await signInAs(page, firm, "manager");
  await page.goto("/reports");
  await page.getByRole("button", { name: "Make a report" }).click();
  const dialog = page.getByRole("dialog");
  // Other months than in the test above: there can be only one report for the same ones.
  const from = dialog.getByLabel("From");
  await from.selectOption(await dialog.getByLabel("To").inputValue());
  await dialog.getByRole("button", { name: "Make the draft" }).click();
  await page.getByRole("button", { name: "Delete this draft" }).click();
  await dialog.getByRole("button", { name: "Delete this draft" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports");
  const line = /^junior: a draft for .* was deleted on .* It was never shared\.$/;
  await expect(page.getByText(line)).toBeVisible();

  const theirs = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(theirs, firm, "junior");
  await theirs.goto("/reports");
  await expect(theirs.getByText(line)).toHaveText((await page.getByText(line).textContent()) ?? "");
  await theirs.setViewportSize({ width: 360, height: 800 });
  expect(await tooWide(theirs)).toBeLessThanOrEqual(0);
  await theirs.close();
});
