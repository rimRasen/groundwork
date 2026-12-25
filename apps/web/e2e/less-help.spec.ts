/**
 * Help that fades (M6.7): a junior who is reliable in two skills. The critical problem is
 * marked, the others aren't, and submitting stops until they were shown.
 */
import { expect, type Page, test } from "@playwright/test";
import { loadRegister } from "../../api/src/firm/register.js";
import { playbook, register } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { makeReliable } from "../../api/test/reliable.js";
import { signInAs } from "./firm-with-evidence.js";

const firm = createTestFirm("less-help-e2e");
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
test.beforeEach(() => makeReliable(firm, { "comm.structure": 2, "comm.tone": 3 }));
test.afterAll(() => firm.tearDown());

/** No code in the subject (counted), "Thx" (not mentioned) and an internal reference (critical). */
async function newEmail() {
  const notice = String(playbook.constants.confidentiality_notice).trim();
  const signature = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "Ledger",
    body: `Dear Ben,\n\nThx for the ledger. Per C-2 it is complete.\n\n${signature}\n\n${notice}`,
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const created = await firm.call("junior", "POST", "/work-items", item);
  return ((await created.json()) as { id: string }).id;
}
const mentor = (page: Page) => page.getByRole("complementary", { name: "Mentor" });
const lessHelp = (page: Page) =>
  mentor(page).getByRole("region", { name: "You get less help here" });
const threads = (page: Page) => mentor(page).locator("[data-thread]");

test("less is shown, submitting stops, and one click shows everything", async ({ page }) => {
  await signInAs(page, firm, "junior");
  await page.goto("/progress");
  const help = page.getByRole("region", { name: "How much help you get" });
  await expect(help.getByRole("listitem")).toHaveText([
    /^Email structure: only how many problems there are\. 0 of your 25 checks/,
    /^Professional tone: nothing until you submit\. 0 of your 50 checks/,
  ]);

  await page.goto(`/work/${await newEmail()}`);
  await page.getByRole("button", { name: "Check my work" }).click();
  const count = "There is 1 more problem in this work that isn't marked.";
  await expect(lessHelp(page).getByText(count)).toBeVisible();
  await expect(threads(page)).toHaveCount(1);
  await expect(threads(page)).toContainText("“C-2” in the message");
  // The same after a reload, also when the evidence got worse meanwhile.
  await makeReliable(firm, {});
  await page.reload();
  await expect(lessHelp(page).getByText(count)).toBeVisible();
  await expect(threads(page)).toHaveCount(1);

  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Nothing was submitted");
  await dialog.getByRole("button", { name: "Show me everything first" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(threads(page)).toHaveCount(3);
  await expect(lessHelp(page)).toHaveCount(0);
  await page.reload();
  await expect(threads(page)).toHaveCount(3);
});

test("who submits anyway sees everything afterwards", async ({ page }) => {
  await signInAs(page, firm, "junior");
  await page.goto(`/work/${await newEmail()}`);
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(threads(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Submit", exact: true }).click();
  await dialog.getByRole("button", { name: "Submit anyway" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(threads(page)).toHaveCount(3);
  await expect(lessHelp(page)).toHaveCount(0);
});
