/**
 * A junior disputes a problem, an admin decides, and the junior reads the answer (M8.3), with
 * a firm of its own in the test database.
 */
import { expect, test } from "@playwright/test";
import { loadRegister } from "../../api/src/firm/register.js";
import { playbook } from "../../api/src/labelled/work.js";
import { loadPlaybook } from "../../api/src/playbook/playbook.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { signInAs } from "./firm-with-evidence.js";

const firm = createTestFirm("disputes-e2e");
// One firm, and each test expects its queue to be empty.
test.describe.configure({ mode: "serial" });
const RULE = "COMM-CONF-03";
const { title } = playbook.rules.find(({ id }) => id === RULE) ?? { title: "" };
const REASON = "Ben asked about these by name in his own email.";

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

/** An email that is fine but for two workpaper names, checked. */
async function checkedEmail() {
  const notice = String(playbook.constants.confidentiality_notice).trim();
  const signature = "Kind regards,\njunior\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321";
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "[TWB-FY26] Ledger",
    body: `Dear Ben,\n\nPer C-2 and B-1 there is a question about the ledger.\n\n${signature}\n\n${notice}`,
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const created = await firm.call("junior", "POST", "/work-items", item);
  const { id } = (await created.json()) as { id: string };
  await firm.call("junior", "POST", `/work-items/${id}/check`);
  await firm.background.idle();
  return id;
}

for (const [decision, open, submit, answer] of [
  ["upheld", "The junior is right about", "Yes, the junior is right", /agrees with you/],
  ["rejected", "The rule applies here", "Yes, the rule applies", /It was fine to ask/],
] as const) {
  test(`a junior asks, an admin decides (${decision}), the junior reads it`, async ({
    page,
    browser,
  }) => {
    const id = await checkedEmail();
    await signInAs(page, firm, "junior");
    await page.goto(`/work/${id}`);
    const mentor = page.getByRole("complementary", { name: "Mentor" });
    await mentor.getByRole("button", { name: "I think this is wrong" }).click();
    await mentor.getByLabel(/^Why\?/).fill(REASON);
    await mentor.getByRole("button", { name: "Send to an admin" }).click();
    await expect(mentor.getByText("With an admin")).toBeVisible();

    const admin = await browser.newPage({ baseURL: new URL(page.url()).origin });
    await signInAs(admin, firm, "admin");
    await admin.goto("/disputes");
    const card = admin.getByRole("article", { name: title });
    await expect(card).toContainText(REASON);
    await expect(card.locator("mark")).toHaveText(["C-2", "B-1"]);
    await admin.screenshot({ path: test.info().outputPath("queue.png"), fullPage: true });
    await card.getByRole("button", { name: `${open}: ${title}` }).click();
    await admin.screenshot({ path: test.info().outputPath("dialog.png") });
    await admin.getByRole("dialog").getByRole("button", { name: submit }).click();
    await expect(admin.getByText(/^Decided:/)).toBeFocused();
    await expect(admin.getByText("Nothing to decide at the moment.")).toBeVisible();

    await admin.goto("/playbook");
    await admin.getByRole("link", { name: "See how each rule does" }).click();
    const row = admin.getByRole("row", { name: new RegExp(RULE) });
    // One junior's numbers are held back.
    await expect(row).toContainText("Fewer than 5 juniors");
    await admin.screenshot({ path: test.info().outputPath("health.png"), fullPage: true });

    await page.reload();
    await expect(mentor.getByText(answer)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("junior.png"), fullPage: true });
  });
}
