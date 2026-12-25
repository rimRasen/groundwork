/**
 * An AI draft is reviewed, coached and closed without leaving its page (M15.2): one email and
 * one workpaper. Like progress.spec.ts it brings its own firm in the test database, so the
 * page talks to the real API in this process and never to the development database.
 */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { playbook } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";

test.describe.configure({ mode: "serial" });
const firm = createTestFirm("exercises-e2e");

const standard = (name: string) =>
  readFileSync(new URL(`../../../data/firm/${name}-standard.md`, import.meta.url), "utf8");

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook, {
    CCS: standard("client-communication"),
    WPS: standard("workpaper"),
  });
});
test.afterAll(() => firm.tearDown());

/** Sends the page's requests to the API, and collects what it answers. */
async function connect(page: Page) {
  const answers: string[] = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = request.url().replace(/^.*?\/api/, "");
    const body = request.postDataJSON() ?? undefined;
    const answer = await firm.call("junior", request.method(), path, body);
    const text = await answer.text();
    answers.push(text);
    await route.fulfill({ status: answer.status, contentType: "application/json", body: text });
  });
  return answers;
}

/** Fills in the form about a place that was just chosen. */
async function describeMark(page: Page, reason: string, sure: string) {
  const form = page.getByRole("dialog");
  await form.getByLabel("Why, in a few words").fill(reason);
  await form.getByLabel(sure).check();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toHaveCount(0);
}
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("an email: one problem found, one missed and coached to the end", async ({ page }) => {
  const answers = await connect(page);
  await page.goto("/work");
  await page.getByRole("link", { name: "Exercises" }).click();
  await page.getByRole("link", { name: "[TWB-FY26] Two proposed adjustments" }).click();
  await expect(page.getByText("Exercise · written by AI").first()).toBeVisible();
  await page.getByRole("button", { name: "Start reviewing" }).click();
  const { href } = new URL(page.url());

  // With the mouse: the weaker disclaimer. With the keyboard: a sentence that is fine.
  await page.getByRole("button", { name: /^These figures are draft/ }).click();
  await describeMark(page, "Not the firm's wording", "Very sure");
  await page.getByRole("button", { name: "Dear Rachel," }).press("Enter");
  await describeMark(page, "Should be Ms Moore", "Not sure");
  // So far nothing has told how many problems there are, or where.
  const consequence = "Rachel can't open the firm's workpapers";
  for (const words of ["COMM-", '"caught"', consequence]) {
    expect(answers.join("\n")).not.toContain(words);
  }
  // The marks are still there after a reload.
  await page.reload();
  await expect(page.getByText("Should be Ms Moore")).toBeVisible();
  await page.getByLabel(/^Fix it/).check();
  await page.getByRole("button", { name: "Finish the review" }).click();

  await expect(page.getByText("You found 1 problem. You missed 1 problem.")).toBeVisible();
  await expect(page.getByText(/1 problem that you didn't mark would still/)).toBeVisible();
  const found = region(page, "What you found");
  await expect(found).toContainText("Not the firm's wording");
  await expect(found).toContainText("The firm's disclaimer is agreed wording.");
  await expect(region(page, "Marked, but no problem planted")).toContainText("Should be Ms Moore");

  const missed = region(page, "What you missed");
  await expect(missed).not.toContainText("The problem:");
  await missed.getByRole("button", { name: "Another hint" }).click();
  await expect(missed).toContainText("What would the client understand from this sentence?");
  await missed.getByRole("button", { name: "Another hint" }).click();
  await expect(missed).toContainText("of the Client Communication Standard is about this.");
  await expect(missed.locator("details")).toHaveAttribute("open", "");
  expect(answers.join("\n")).not.toContain(consequence);
  await missed.getByRole("button", { name: "Show me what was wrong" }).click();
  await expect(missed).toContainText("is documented in E-2");
  await expect(missed).toContainText(consequence);
  expect(page.url()).toBe(href);

  await page.getByRole("link", { name: "Back to all exercises" }).first().click();
  await expect(page.getByRole("row", { name: /Two proposed adjustments/ })).toContainText(
    "Finished",
  );
  // The first numbers (M15.3): counts, and no rate yet.
  const numbers = region(page, "How you review AI drafts");
  await expect(numbers).toContainText("You found 1 of 2 planted problems. A rate is shown from 5");
  await expect(numbers).toContainText("In 1 of 1 draft you marked something where no problem");
});

test("a workpaper on a phone: found beside the wrong cell, missed, and again", async ({ page }) => {
  await connect(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/exercises/XW04");
  await page.getByRole("button", { name: "Start reviewing" }).click();

  // The difference says zero, although the trial balance doesn't agree with the total.
  const cell = (name: string) => page.locator(`[data-cell="${name}"]`);
  await cell("D15").focus();
  await page.keyboard.press("ArrowDown");
  await expect(cell("D16")).toBeFocused();
  await page.keyboard.press("Enter");
  await describeMark(page, "95,300 less 93,500 isn't zero", "Fairly sure");
  await expect(cell("D16")).toBeFocused();
  // Nothing explains the tick mark R.
  await page.getByRole("button", { name: "Something is missing" }).click();
  await page.getByLabel("Where is it missing?").selectOption("An entry in the legend");
  await describeMark(page, "What does R mean?", "Very sure");
  await page.getByLabel(/^Reject it/).check();
  await page.getByRole("button", { name: "Finish the review" }).click();

  await expect(page.getByText("You found 2 problems. You missed 1 problem.")).toBeVisible();
  await expect(page.getByText(/didn't have to be written again/)).toBeVisible();
  const missed = region(page, "What you missed");
  await missed.getByRole("button", { name: "Go to this place" }).click();
  await expect(cell("B7")).toBeFocused();
  for (const step of ["Another hint", "Another hint", "Show me what was wrong"]) {
    await missed.getByRole("button", { name: step }).click();
  }
  const consequence = "The sheet claims a second person has reviewed it";
  await expect(missed).toContainText(consequence);

  // Again: without the marks and without the answers.
  await page.getByRole("button", { name: "Review it again" }).click();
  await expect(page.getByText(/^Nothing marked so far/)).toBeVisible();
  await expect(page.getByText(consequence)).toHaveCount(0);
});
