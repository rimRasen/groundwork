/** The marks of a workpaper after a new version, until the next check (M3.10). */
import { expect, type Page, test } from "@playwright/test";
import { buildWorkbook } from "../../api/scripts/build-workpapers.js";
import { loadLabelledWorkpapers, type WorkpaperSheet } from "../../api/src/labelled/format.js";

/** An unknown reference in B11, no source in B12, and a tick mark without an entry in F12. */
const W10 = loadLabelledWorkpapers().find(({ id }) => id === "W10");
if (!W10) throw new Error("no workpaper W10");
const { engagement, sheet } = W10;

const fileOf = async (sheet: WorkpaperSheet) => ({
  name: "payables.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: Buffer.from(await buildWorkbook(sheet).xlsx.writeBuffer()),
});
const result = (page: Page) => page.getByRole("region", { name: "Check", exact: true });
/** Only those the exact checks find: the model's part has no saved answers for every version. */
const marked = (page: Page) =>
  page
    .locator('[data-cell][data-kind="problem"]')
    .evaluateAll((all) => all.map((cell) => cell.getAttribute("data-cell")));

async function upload(page: Page, button: string, sheet: WorkpaperSheet) {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog");
  if (button === "Upload a workpaper") {
    const field = dialog.getByLabel("Engagement");
    const option = field.locator("option", { hasText: engagement });
    await field.selectOption(await option.textContent());
  }
  await dialog.getByLabel(/^File/).setInputFiles(await fileOf(sheet));
  await dialog.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("one corrected cell loses its mark, and the others stay until the next check", async ({
  page,
}) => {
  await page.goto("/work");
  await page.getByLabel("Email").fill("lena@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await upload(page, "Upload a workpaper", sheet);
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(result(page)).toContainText(/Workpaper checked|didn't finish/, { timeout: 15_000 });
  expect(await marked(page)).toEqual(["B11", "B12", "F12"]);

  const corrected = structuredClone(sheet);
  (corrected.lines[2] as WorkpaperSheet["lines"][number]).source = "Supplier statement 31.12.26";
  await upload(page, "Upload a new version", corrected);
  await expect(page.getByText("New version uploaded.")).toBeFocused();
  await expect(result(page)).toContainText("This version hasn't been checked yet.");
  await expect(result(page)).toContainText(
    "Marks show only where nothing has changed since your check",
  );
  await expect(result(page)).toContainText("Only a new check can say it's right");
  expect(await marked(page)).toEqual(["B11", "F12"]);

  // A line above the others: the marks move along with theirs.
  const longer = structuredClone(corrected);
  const [first] = longer.lines as [WorkpaperSheet["lines"][number]];
  const nothing = { per_client: 0, per_audit: 0, difference: 0 };
  longer.lines.unshift({ ...first, ...nothing, description: "Opening balance", source: "Ledger" });
  await upload(page, "Upload a new version", longer);
  await expect.poll(() => marked(page)).toEqual(["B12", "F13"]);
  await page.reload();
  await expect.poll(() => marked(page)).toEqual(["B12", "F13"]);
  await expect(page.locator('[data-cell="B12"]')).toContainText(
    (sheet.lines[1] as WorkpaperSheet["lines"][number]).source,
  );

  // The mark is still the way to its conversation.
  await page.locator('[data-cell="F13"]').click();
  const panel = page.getByRole("complementary");
  await expect(panel.getByRole("button", { name: /Cell F13/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(result(page)).toContainText(/Workpaper checked|didn't finish/, { timeout: 15_000 });
  await expect(result(page)).not.toContainText("nothing has changed since your check");
  expect(await marked(page)).toEqual(["B12", "F13"]);
});
