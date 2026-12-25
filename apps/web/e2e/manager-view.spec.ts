/**
 * A junior shares an email, and the manager's page about them is then the same as the
 * junior's "What my manager sees" (M7.3), with a firm, evidence and frozen months of its own.
 */
import { expect, type Page, test } from "@playwright/test";
import { runSnapshots } from "../../api/src/evidence/snapshots.js";
import { loadRegister } from "../../api/src/firm/register.js";
import { createTestFirm } from "../../api/test/firm.js";
import migrateTestDatabase from "../../api/test/global-setup.js";
import { monthsAgo, signInAs, writeEvidence } from "./firm-with-evidence.js";

const firm = createTestFirm("manager-view-e2e");
const nameOf = (date: Date) =>
  date.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const NOTE = "I asked for the letters without sounding impatient.";
let emailId = "";

// Both tests change what one junior shares.
test.describe.configure({ mode: "serial" });

async function submitEmail() {
  const content = {
    to: { type: "client", client: "TWB", name: "Ben Clarke" },
    subject: "[TWB-FY26] Confirmation letters",
    body: "Dear Ben,\n\nThree confirmation letters are still missing.",
    attachments: [],
  };
  const item = { type: "email", engagement: "TWB-FY26", content };
  const created = await firm.call("junior", "POST", "/work-items", item);
  emailId = ((await created.json()) as { id: string }).id;
  await firm.call("junior", "POST", `/work-items/${emailId}/submit`);
  await firm.background.idle();
}

test.beforeAll(async () => {
  await migrateTestDatabase();
  await firm.setUp();
  await writeEvidence(firm);
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
  await runSnapshots(firm.main.db, new Date());
  await submitEmail();
});
test.afterAll(() => firm.tearDown());

/** The part both see, without the ids that React makes up. */
async function sharedPart(page: Page, month: string) {
  const part = page.getByRole("region", { name: `junior, ${month}` });
  await expect(part.getByText(/Someone at Tidewater Bakeries Ltd/)).toBeAttached();
  const html = await part.evaluate((element) => element.outerHTML);
  return html.replace(/_r_\w+_/g, "id");
}

test("the junior shares an email, and both see the same page", async ({ page, browser }) => {
  await signInAs(page, firm, "junior");
  await page.goto(`/work/${emailId}`);
  await page.getByRole("button", { name: "Share as an example" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Why this one? (optional)").fill(NOTE);
  await expect(dialog.getByRole("article")).toContainText(NOTE);
  await dialog.getByRole("button", { name: "Share with my manager" }).click();
  await expect(page.getByText("Shared. Your manager can read it now.")).toBeFocused();
  await page.getByRole("link", { name: "See what your manager sees" }).click();

  const theirs = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(theirs, firm, "manager");
  await theirs.goto("/team");
  await theirs.getByRole("link", { name: "junior", exact: true }).click();

  const [last, before] = [nameOf(monthsAgo(1)), nameOf(monthsAgo(2))];
  expect(await sharedPart(theirs, last)).toBe(await sharedPart(page, last));
  const skill = theirs.getByRole("region", { name: "Disclaimers and assurance" });
  await expect(skill.getByText(/^3 of 20 checks/).first()).toBeVisible();
  await expect(skill.getByText("Improving", { exact: true })).toBeVisible();
  const example = theirs.getByRole("article", { name: "[TWB-FY26] Confirmation letters" });
  await expect(example).toContainText(NOTE);
  await example.getByText("Read the submitted email").click();
  await expect(example.getByText(/Three confirmation letters/)).toBeVisible();
  await example.getByText("Read the submitted email").click();

  // Another month, for both.
  for (const one of [page, theirs])
    await one.getByLabel("Month", { exact: true }).selectOption(before);
  expect(await sharedPart(theirs, before)).toBe(await sharedPart(page, before));
  await expect(skill.getByText(/^10 of 20 checks/).first()).toBeVisible();
  await theirs.close();
});

test("work that is no longer shared is gone for the manager", async ({ page, browser }) => {
  const list = async () => {
    const answer = await firm.call("junior", "GET", "/me/shared-examples");
    return ((await answer.json()) as { examples: unknown[] }).examples;
  };
  if ((await list()).length === 0) {
    const body = { workItemId: emailId, note: "" };
    await firm.call("junior", "POST", "/me/shared-examples", body);
  }
  await signInAs(page, firm, "junior");
  await page.goto("/manager-view");
  await page.getByRole("button", { name: /^Stop sharing/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.getByText(/^No longer shared/)).toBeFocused();

  const theirs = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signInAs(theirs, firm, "manager");
  await theirs.goto(`/team/${firm.ids.junior}`);
  await expect(theirs.getByText(/^Nothing at the moment/)).toBeVisible();
  await expect(theirs.getByRole("article")).toHaveCount(0);
  await theirs.close();
});
