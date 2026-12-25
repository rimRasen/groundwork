/**
 * Someone reports a problem that the check missed, and an admin accepts it with a made-up
 * example that the current checker fails (M8.4). With a firm of its own in the test database.
 */
import { expect, type Page, test } from "@playwright/test";
import { checkerExamples } from "../../api/src/db/schema.js";
import { loadRegister } from "../../api/src/firm/register.js";
import { playbook } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { signInAs } from "./firm-with-evidence.js";

const firm = createTestFirm("missed-e2e");
// One firm, and each test expects its queue to be empty.
test.describe.configure({ mode: "serial" });
/** Its pattern knows "C-2", but not "C-12". */
const RULE = "COMM-CONF-03";
const { title } = playbook.rules.find(({ id }) => id === RULE) ?? { title: "" };
const NOTE = "This is the name of one of our workpapers.";

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await loadPlaybook(firm.owner.db, firm.organizationId, playbook);
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
test.afterAll(() => firm.tearDown());

async function emailAfter(action: "check" | "submit") {
  const notice = String(playbook.constants.confidentiality_notice).trim();
  const signature = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "[TWB-FY26] Ledger",
    body: `Dear Ben,\n\nPer C-12 there is a question about the ledger.\n\n${signature}\n\n${notice}`,
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const created = await firm.call("junior", "POST", "/work-items", item);
  const { id } = (await created.json()) as { id: string };
  await firm.call("junior", "POST", `/work-items/${id}/${action}`);
  await firm.background.idle();
  return id;
}

/** Marks "C-12" with the keyboard, as somebody without a mouse does. */
async function fillIn(page: Page) {
  const dialog = page.getByRole("dialog");
  const box = dialog.getByLabel("Select the words");
  await box.focus();
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect(dialog.getByRole("status")).toHaveText("Selected: “C-12”");
  await dialog.getByLabel("What is wrong?").fill(NOTE);
  return dialog;
}

test("a junior reports it, and an admin adds an example that the checker fails", async ({
  page,
  browser,
}) => {
  const id = await emailAfter("check");
  await signInAs(page, firm, "junior");
  await page.goto(`/work/${id}`);
  await page.getByRole("button", { name: "Report a missed problem" }).click();
  const form = await fillIn(page);
  await form.getByLabel("Which rule does it break?").selectOption({ label: title });
  await form.getByRole("button", { name: "Send to an admin" }).click();
  await expect(page.getByText("Sent. An admin will look at it.")).toBeFocused();
  const mine = page.getByRole("region", { name: "Did Groundwork miss something?" });
  await expect(mine.getByRole("listitem")).toContainText("With an admin");

  const admin = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(admin, firm, "admin");
  await admin.goto("/missed");
  const card = admin.getByRole("article", { name: title });
  await expect(card).toContainText(NOTE);
  await expect(card.locator("mark")).toHaveText(["C-12"]);
  await card.getByRole("button", { name: `Add an example: ${title}` }).click();
  const dialog = admin.getByRole("dialog");
  const send = dialog.getByRole("button", { name: "Try the checker and add it" });
  await dialog.getByLabel("Client (made up").fill("Harbour Lights Hotels Ltd");
  await dialog.getByLabel("Recipient (made up)").fill("Ben Clarke");
  await dialog.getByLabel("Sender (made up)").fill("Tom Reed");
  await dialog.getByLabel("Text", { exact: true }).fill("Dear Mia,\nWe compared it with D-4.");
  await dialog.getByLabel("Which words break the rule?").fill("D-4");

  // A name from the work, then a mistake that the checker finds, then one that it doesn't.
  await send.click();
  await expect(dialog.getByRole("alert")).toContainText("this repeats the work");
  await expect(dialog.getByText("“Ben Clarke”")).toBeVisible();
  await dialog.getByLabel("Recipient (made up)").fill("Mia Stone");
  await send.click();
  await expect(dialog.getByRole("alert")).toContainText("finds the problem in this example");
  await dialog.getByLabel("Text", { exact: true }).fill("Dear Mia,\nWe compared it with D-14.");
  await dialog.getByLabel("Which words break the rule?").fill("D-14");
  await send.click();
  await expect(admin.getByText(/The checker misses the problem in this example/)).toBeFocused();
  await expect(admin.getByText("Nothing to decide at the moment.")).toBeVisible();

  const all = await firm.owner.db.select().from(checkerExamples);
  const stored = all.filter(({ organizationId }) => organizationId === firm.organizationId);
  expect(stored).toMatchObject([{ expected: { quote: "D-14" }, ruleApplied: true }]);

  await page.reload();
  await expect(mine.getByRole("listitem")).toContainText("Accepted: the check missed it");
});

test("a manager reports it in shared work, and the junior reads who said what", async ({
  page,
  browser,
}) => {
  const workItemId = await emailAfter("submit");
  await firm.call("junior", "POST", "/me/shared-examples", { workItemId, note: "" });
  await signInAs(page, firm, "manager");
  await page.goto(`/team/${firm.ids.junior}`);
  const button = "Report a missed problem in “[TWB-FY26] Ledger”";
  await page.getByRole("button", { name: button }).click();
  const form = await fillIn(page);
  await form.getByRole("button", { name: "Send to an admin" }).click();
  await expect(page.getByText("Sent. An admin will look at it.")).toBeFocused();

  const junior = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(junior, firm, "junior");
  await junior.goto(`/work/${workItemId}`);
  const report = junior
    .getByRole("region", { name: "Did Groundwork miss something?" })
    .getByRole("listitem");
  await expect(report).toContainText("manager, your manager then");
  await expect(report).toContainText(NOTE);
});
