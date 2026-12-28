/**
 * Looking before the first check (M5.8): an email with three problems, two of them marked, and
 * a workpaper by keyboard. With a firm of its own in the test database.
 */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { loadRegister } from "../../api/src/firm/register.js";
import { playbook, register } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { signInAs } from "./firm-with-evidence.js";

const firm = createTestFirm("look-first-e2e");
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: register.staff,
  });
});
test.afterAll(() => firm.tearDown());

const OTHER_CLIENT = "We use the same layout with another client.";
/** No draft disclaimer, another client and an internal reference: all three equally severe. */
async function newEmail() {
  const notice = String(playbook.constants.confidentiality_notice).trim();
  const signature = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
  const text = `Dear Ben,\n\n${OTHER_CLIENT}\n\nThe total in C-2 is €4,200.`;
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "[TWB-FY26] Ledger",
    body: `${text}\n\n${signature}\n\n${notice}`,
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const created = await firm.call("junior", "POST", "/work-items", item);
  return ((await created.json()) as { id: string }).id;
}
const mentor = (page: Page) => page.getByRole("complementary", { name: "Mentor" });
const result = (page: Page) =>
  mentor(page).getByRole("region", { name: "What you marked before the check" });

test("two of three problems spotted: it says so, and the third is open", async ({ page }) => {
  const id = await newEmail();
  await signInAs(page, firm, "junior");
  await page.goto(`/work/${id}`);
  await page.getByRole("button", { name: "Mark places" }).click();
  await page.getByRole("button", { name: OTHER_CLIENT }).click();
  await page.getByRole("button", { name: "The message", exact: true }).click();
  // Marks survive a reload.
  await page.reload();
  await expect(mentor(page).getByText(`“${OTHER_CLIENT}”`)).toBeVisible();
  await page.getByRole("button", { name: "Check with my marks" }).click();

  await expect(result(page).getByText("You spotted 2 of 3 problems.")).toBeVisible();
  const missed = result(page).getByRole("list", { name: "You didn't mark" });
  await expect(missed.getByRole("listitem")).toHaveText(["“C-2” in the message"]);
  // Of the three conversations, the one about the missed problem is unfolded.
  const open = mentor(page)
    .locator("[data-thread]")
    .filter({ has: page.getByRole("button", { name: "Think it through" }) });
  await expect(open).toHaveCount(1);
  await expect(open).toContainText("“C-2” in the message");
  await expect(mentor(page).locator("[data-thread]")).toHaveCount(3);

  // The first time a rule comes up, the example is one of two ways to start (D-030).
  const whole = mentor(page).locator("[data-thread]").filter({ hasText: "haven't talked about" });
  await whole.getByRole("button").first().click();
  await expect(whole.getByRole("button", { name: "Think it through" })).toBeVisible();
  await page.reload();
  await whole.getByRole("button").first().click();
  await whole.getByRole("button", { name: "Show me an example" }).click();
  await expect(mentor(page).getByText("The rule: Draft figures carry")).toBeVisible();
  await expect(
    mentor(page).getByText("look for amounts that aren't final yet.").last(),
  ).toBeVisible();

  // The second check has nothing to compare.
  const box = page.getByLabel("Message");
  await box.fill((await box.inputValue()).replace("in C-2 ", ""));
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(mentor(page).getByText("That works now.").first()).toBeVisible();
  await expect(result(page)).toHaveCount(0);
});

test("a workpaper is marked with the keyboard", async ({ page }) => {
  const url = new URL("../../../data/labelled/workpapers/W10.xlsx", import.meta.url);
  const form = new FormData();
  form.set("engagement", "TWB-FY26");
  form.set("file", new File([new Uint8Array(readFileSync(url))], "workpaper.xlsx"));
  const created = await firm.call("junior", "POST", "/work-items/workpaper", form);
  const { id } = (await created.json()) as { id: string };
  await signInAs(page, firm, "junior");
  await page.goto(`/work/${id}`);
  await page.getByRole("button", { name: "Mark places" }).press("Enter");
  const cell = (name: string) => page.locator(`[data-cell="${name}"]`);
  await cell("B11").focus();
  await page.keyboard.press("ArrowDown");
  await expect(cell("B12")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Home");
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Check with my marks" }).press("Enter");

  await expect(result(page).getByText("You spotted 1 of 2 problems.")).toBeFocused();
  const notFlagged = result(page).getByRole("list", { name: "Marked only by you" });
  await expect(notFlagged.getByRole("listitem")).toHaveText(["Cell A12"]);
});
