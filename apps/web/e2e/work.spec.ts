/** The junior's workspace against the real API and database (M3.7). */
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const WORKPAPER = fileURLToPath(
  new URL("../../../data/labelled/workpapers/W01.xlsx", import.meta.url),
);

async function signIn(page: Page, who = "omar") {
  await page.getByLabel("Email").fill(`${who}@quillmont.example`);
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function startEmail(page: Page, engagement = "TWB-FY26 · Tidewater Bakeries Ltd") {
  await page.getByRole("button", { name: "Write an email" }).click();
  await page.getByRole("dialog").getByLabel("Engagement").selectOption(engagement);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByLabel("Message")).toBeVisible();
}
const saved = (page: Page) => page.getByText("Saved", { exact: true });
/** Unique, because the database keeps what earlier runs wrote. */
const unique = (name: string) => `${name} ${Date.now()}-${test.info().retry}`;

test("a junior writes an email and uploads a workpaper, reloads, and both are still there", async ({
  page,
}) => {
  const subject = unique("Count sheets");
  const letter = "Dear Ben,\n\nThank you for your help.\n\nKind regards,\nOmar";
  await page.goto("/");
  await signIn(page);
  await startEmail(page);
  await page.getByLabel("Name", { exact: true }).fill("Ben Clarke");
  await page.getByLabel("Subject").fill(subject);
  await page.getByLabel("Message").fill(letter);
  await page.getByLabel(/^Attachments/).fill("sheets.pdf");
  await expect(saved(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: subject })).toBeVisible();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("TWB");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ben Clarke");
  await expect(page.getByLabel("Message")).toHaveValue(letter);
  await expect(page.getByLabel(/^Attachments/)).toHaveValue("sheets.pdf");

  await page.getByRole("link", { name: "Back to my work" }).click();
  await page.getByRole("button", { name: "Upload a workpaper" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Engagement")
    .selectOption("TWB-FY26 · Tidewater Bakeries Ltd");
  await page.getByLabel(/^File/).setInputFiles({
    name: "notes.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a spreadsheet"),
  });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("isn't an Excel file");
  await page.getByLabel(/^File/).setInputFiles(WORKPAPER);
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const sheet = page.getByRole("table", { name: "The workpaper, read-only" });
  await expect(sheet.locator('[data-cell="A9"]')).toHaveText("Description");
  const total = await sheet.locator('[data-cell^="C"]').allTextContents();
  await page.reload();
  await expect(sheet.locator('[data-cell="A9"]')).toHaveText("Description");
  expect(await sheet.locator('[data-cell^="C"]').allTextContents()).toEqual(total);
  const title = await page.getByRole("heading", { level: 1 }).textContent();

  await page.getByRole("link", { name: "Back to my work" }).click();
  await page.reload();
  const rows = page.getByRole("row");
  await expect(rows.filter({ hasText: subject })).toContainText("EmailTWB-FY26DraftToday");
  await expect(rows.filter({ hasText: "Workpaper" }).first()).toContainText(
    (title ?? "").replace(/^\S+ /, ""),
  );
});

test("text typed after the session ended is back after signing in", async ({ page, context }) => {
  await page.goto("/work");
  await signIn(page);
  await startEmail(page);
  await context.clearCookies();
  await page.getByLabel("Message").fill("Typed after the session ended");
  await page.getByRole("alert").getByText("Your session has ended").waitFor();
  await page.getByRole("button", { name: "Sign in" }).click();
  await signIn(page);
  await expect(page.getByLabel("Message")).toHaveValue("Typed after the session ended");
  await expect(saved(page)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Message")).toHaveValue("Typed after the session ended");
});

test("the same email in two tabs: neither text is lost without a choice", async ({
  page,
  context,
}) => {
  await page.goto("/work");
  await signIn(page);
  await startEmail(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel("Message").fill("From the second tab");
  await expect(saved(other)).toBeVisible();

  await page.getByLabel("Message").fill("From the first tab");
  await expect(page.getByRole("alert")).toContainText("changed somewhere else");
  await page.getByText("Show the other version").click();
  await expect(page.getByText("From the second tab")).toBeVisible();
  await page.getByRole("button", { name: "Keep what I have here" }).click();
  await expect(saved(page)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Message")).toHaveValue("From the first tab");
});
