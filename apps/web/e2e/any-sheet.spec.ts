/**
 * Workpapers in a firm's own layout, in the browser (M17.6). The second firm brings its words and
 * rules into the test database, as `firm-with-evidence.ts` does, never the development one.
 */
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { secondFirmSettings } from "../../api/scripts/second-firm-settings.js";
import { fakeJudge } from "../../api/test/fakes.js";
import { createTestFirm } from "../../api/test/firm.js";
import { loadSecondFirm, signInAs } from "./firm-with-evidence";

const WHOLE_TEST_MS = 60_000;
test.describe.configure({ mode: "serial", timeout: WHOLE_TEST_MS });

const sheetFile = (name: string) =>
  fileURLToPath(new URL(`../../../data/second-firm/workpapers/${name}.xlsx`, import.meta.url));
/** Stands for the model. TQ01 and TQ10 are fine sheets, so it finds something in their results. */
const RESULT_RULE = "The result says whether the purpose was met";
const { ai } = fakeJudge((prompt) => {
  // The rule's own examples say something similar.
  const [, work = ""] = /<work>([\s\S]*)<\/work>/.exec(prompt) ?? [];
  const quote = ["Cash of $412,380", "One customer was billed twice"].find((words) =>
    work.includes(words),
  );
  return quote && prompt.includes(RESULT_RULE) ? { violated: true, quote } : {};
});
const firm = createTestFirm("any-sheet-e2e", ai);
test.beforeAll(async () => {
  await firm.setUp();
  await loadSecondFirm(firm);
});
test.afterAll(() => firm.tearDown());

async function upload(page: Page, name: string) {
  await signInAs(page, firm, "junior");
  await page.goto("/work");
  await page.getByRole("button", { name: "Upload a workpaper" }).click();
  await page.getByLabel(/^File/).setInputFiles(sheetFile(name));
  await page.getByRole("button", { name: "Upload", exact: true }).click();
}
const theSheet = (page: Page) => page.getByRole("table", { name: "The workpaper, read-only" });
const at = (sheet: Locator, cell: string) => sheet.locator(`[data-cell="${cell}"]`);
const reading = (page: Page) =>
  page.getByRole("region", { name: "How Groundwork read your workpaper" });
/** Checks it, and gives the cells with marks. */
async function check(page: Page): Promise<(string | undefined)[]> {
  await page.getByRole("button", { name: "Check my work" }).click();
  const marks = theSheet(page).locator("[data-kind]");
  await expect(marks.first()).toBeVisible();
  await expect(page.getByText("Checking your work…")).toHaveCount(0);
  return marks.evaluateAll((cells) => cells.map((cell) => (cell as HTMLElement).dataset.cell));
}

test("a sheet in the firm's own layout is read, checked and marked at its own cells", async ({
  page,
}) => {
  await upload(page, "TQ01");
  const sheet = theSheet(page);
  await expect(at(sheet, "B11")).toHaveText("Item");
  await expect(at(sheet, "D11")).toHaveText("Per support");
  const client = reading(page).getByRole("row", { name: /The client's amount/ });
  await expect(client).toContainText("E: Per books");
  // The result is at the top of this firm's sheets.
  expect(await check(page)).toEqual(["B5"]);
  // Folded now: the marks are what counts.
  await expect(reading(page).getByRole("table")).toBeHidden();
});

test("a sheet with two columns of the same name is asked about, and then checked", async ({
  page,
}) => {
  await upload(page, "TQ10");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /Which column is which/ })).toBeFocused();
  const choose = (what: RegExp, cell: string) =>
    dialog
      .getByRole("group", { name: what })
      .getByRole("radio", { name: `${cell}: Amount` })
      .check();
  await choose(/the client's amount/, "E11");
  await choose(/the amount from your own work/, "D11");
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(reading(page).getByRole("row", { name: /The client's amount/ })).toContainText(
    "E: Amount",
  );
  expect(await check(page)).toEqual(["B5"]);
});

test("what the rules by code find is marked in the firm's own cells too", async ({ page }) => {
  await upload(page, "TQ06");
  expect(await check(page)).toEqual(["G2", "B5", "B20"]);
});

test("an admin adds a word, and the next sheet is read with it", async ({ page }) => {
  await signInAs(page, firm, "admin");
  await page.goto("/");
  await page.getByRole("link", { name: "Workpaper words" }).click();
  await page.getByLabel("The client", { exact: true }).fill("Client\nCustomer");
  await page.getByRole("button", { name: "Save for the whole firm" }).click();
  await expect(page.getByText(/^Saved\. These words apply/)).toBeFocused();
  await page.reload();
  await expect(page.getByLabel("The client", { exact: true })).toHaveValue("Client\nCustomer");
  const stored = await (await firm.call("admin", "GET", "/admin/sheet-words")).json();
  expect(stored.words).toEqual({
    ...secondFirmSettings().words,
    parts: { ...secondFirmSettings().words.parts, client: ["Client", "Customer"] },
  });
});
