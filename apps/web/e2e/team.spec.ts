/**
 * The manager's team page (M7.2) with real frozen months: two juniors, of whom only one has
 * checks that counted, with a firm of its own in the test database.
 */
import { expect, test } from "@playwright/test";
import { managerAssignments } from "../../api/src/db/schema.js";
import { runSnapshots } from "../../api/src/evidence/snapshots.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { monthsAgo, signInAs, writeEvidence } from "./firm-with-evidence.js";

const firm = createTestFirm("team-e2e");
const nameOf = (date: Date) =>
  date.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

// Both tests read the same firm.
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await firm.owner.db.insert(managerAssignments).values({
    organizationId: firm.organizationId,
    managerId: firm.ids.manager,
    juniorId: firm.ids.otherJunior,
  });
  await writeEvidence(firm);
  await runSnapshots(firm.main.db, new Date());
});
test.afterAll(() => firm.tearDown());

test("a manager reads the month, explains a number, and opens a junior", async ({ page }) => {
  await signInAs(page, firm, "manager");
  await page.goto("/team");
  const [last, before] = [nameOf(monthsAgo(1)), nameOf(monthsAgo(2))];
  const table = page.getByRole("table", { name: `Skills in ${last}` });
  await expect(table.getByRole("columnheader")).toHaveText(["Skill", "junior", "otherJunior"]);
  const row = table.getByRole("row", { name: /^Disclaimers and assurance/ });
  const [junior, other] = [row.getByRole("cell").nth(0), row.getByRole("cell").nth(1)];
  await expect(junior.getByText("3 of 20 checks found a problem", { exact: true })).toBeVisible();
  await expect(junior.getByText("Improving", { exact: true })).toBeVisible();
  // This junior is new, so the month isn't one without checks.
  await expect(other).toHaveText("Not recorded");
  // Too few juniors in this firm to name a rule.
  await expect(page.getByText(/fewer than 5 juniors had enough checks/)).toBeVisible();

  // With the keyboard alone.
  await junior.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(junior.getByText(/^On first drafts, 3 of 20 checks/)).toBeVisible();

  await page.getByLabel("Month", { exact: true }).selectOption(before);
  await expect(page.getByRole("table", { name: `Skills in ${before}` })).toBeVisible();
  await page.getByRole("link", { name: "junior", exact: true }).click();
  await expect(page.getByRole("region", { name: `junior, ${before}` })).toBeVisible();
});

test("a narrow window scrolls the table, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signInAs(page, firm, "manager");
  // More juniors than this firm has, all like the first one.
  await page.route("**/api/team/overview*", async (route) => {
    const answer = await firm.call("manager", "GET", "/team/overview");
    const team = (await answer.json()) as { juniors: { id: string; name: string }[] };
    const juniors = ["a", "b", "c", "d", "e"].map((id) => ({ ...team.juniors[0], id, name: id }));
    await route.fulfill({ json: { ...team, juniors } });
  });
  await page.goto("/team");
  const scrolls = page.getByRole("region", { name: /^Skills in/ }).filter({
    has: page.getByRole("table"),
  });
  await scrolls.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scrolls.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const tooWide = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(tooWide).toBeLessThanOrEqual(0);
});

test("a phone shows one junior at a time, and nothing is cut off", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, firm, "manager");
  await page.goto("/team");
  const names = page.getByRole("table").getByRole("columnheader");
  await expect(names).toHaveText(["Skill", "junior"]);
  await page.getByLabel("Junior", { exact: true }).selectOption("otherJunior");
  await expect(names).toHaveText(["Skill", "otherJunior"]);
  const tooWide = await page
    .getByRole("region", { name: /^Skills in/ })
    .filter({ has: page.getByRole("table") })
    .evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(tooWide).toBe(0);
});
