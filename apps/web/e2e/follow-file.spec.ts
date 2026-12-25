/**
 * Following a workpaper that is saved again and again (M3.9), with a real file on this disk and
 * the browser's real handle for it. The window for choosing a file can't be worked by a test, so
 * the file is dropped on the field, which gives the same kind of handle.
 */
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/** W01, W06 and W11 are the same workpaper, C-1, with other content. W03 is D-2. */
const labelled = (name: string) =>
  fileURLToPath(new URL(`../../../data/labelled/workpapers/${name}.xlsx`, import.meta.url));

/** Not in the system's folder for temporary files: Chrome lets no page read there. */
function newFile() {
  const dir = test.info().outputPath("files");
  mkdirSync(dir, { recursive: true });
  const path = `${dir}/lead.xlsx`;
  copyFileSync(labelled("W01"), path);
  return {
    path,
    /** As spreadsheet programs do it: a temporary file takes the place of the old one. */
    swap(name: string) {
      copyFileSync(labelled(name), `${dir}/~temporary.tmp`);
      renameSync(`${dir}/~temporary.tmp`, path);
    },
    write: (bytes: Buffer) => writeFileSync(path, bytes),
    remove: () => rmSync(path),
  };
}

async function drop(page: Page, path: string) {
  const box = await page.getByLabel(/^File/).boundingBox();
  if (!box) throw new Error("no field for the file");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const devTools = await page.context().newCDPSession(page);
  const data = { items: [], files: [path], dragOperationsMask: 1 };
  for (const type of ["dragEnter", "dragOver", "drop"] as const) {
    await devTools.send("Input.dispatchDragEvent", { type, ...at, data });
  }
}

const line = (page: Page) => page.locator("[data-follow]");
const text = async (page: Page) => (await page.locator("[data-cell]").allTextContents()).join("\n");
const SOON = { timeout: 15_000 };

/** `choose` puts the file in the field, after the junior asked to follow it. */
async function uploadAndFollow(page: Page, path: string, choose = () => drop(page, path)) {
  await page.goto("/work");
  await page.getByLabel("Email").fill("omar@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Upload a workpaper" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Engagement")
    .selectOption("TWB-FY26 · Tidewater Bakeries Ltd");
  await page.getByLabel(/^Follow this file/).check();
  await choose();
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(line(page)).toContainText("Groundwork follows lead.xlsx");
}

test("each save arrives by itself, however the program saves", async ({ page }) => {
  const file = newFile();
  await uploadAndFollow(page, file.path);
  const first = await text(page);

  file.swap("W06");
  await expect.poll(() => text(page), SOON).not.toBe(first);
  const second = await text(page);
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();

  // Half a file is never shown, nor called wrong while the rest is still coming.
  const whole = readFileSync(labelled("W11"));
  file.write(whole.subarray(0, 4_000));
  await page.waitForTimeout(4_000);
  expect(await text(page)).toBe(second);
  await expect(line(page)).not.toContainText("wasn't taken");
  file.write(whole);
  await expect.poll(() => text(page), SOON).not.toBe(second);

  // The handle outlives a visit to another page of ours.
  const third = await text(page);
  await page.getByRole("link", { name: "Back to my work" }).click();
  file.swap("W01");
  await page.goBack();
  await expect.poll(() => text(page), SOON).toBe(first);
  expect(third).not.toBe(first);

  // A check is about the newest save, also when it is pressed right after it.
  file.swap("W06");
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(page.getByText("Checked", { exact: true })).toBeVisible();
  const cells = page.getByRole("table", { name: "The workpaper, read-only" });
  await expect(cells).toContainText(changedLine(first, second));

  await page.getByRole("button", { name: "Stop following" }).click();
  await expect(line(page)).toContainText("doesn't follow lead.xlsx any more");
});

/** A piece of the second sheet that the first one doesn't have. */
function changedLine(first: string, second: string): string {
  const pieces = second.split("\n");
  const found = pieces.find((piece) => piece !== "" && !first.includes(piece));
  if (!found) throw new Error("the two sheets are the same");
  return found;
}

test("asks about another reference, and says when the file is gone", async ({ page }) => {
  const file = newFile();
  await uploadAndFollow(page, file.path);
  const heading = page.getByRole("heading", { level: 1 });
  file.swap("W03");
  await expect(line(page)).toContainText("now says D-2, but this work is C-1", SOON);
  await expect(heading).toContainText("C-1");
  await page.getByRole("button", { name: "Replace it anyway" }).click();
  await expect(heading).toContainText("D-2");
  file.remove();
  await expect(line(page)).toContainText("The file isn't there any more", { timeout: 25_000 });
  await expect(heading).toContainText("D-2");
});

test("a save doesn't take away the marks of a first look", async ({ page }) => {
  const file = newFile();
  await uploadAndFollow(page, file.path);
  const before = await text(page);
  await page.getByRole("button", { name: "Mark places" }).click();
  await page.locator('[data-cell="C10"]').click();
  file.swap("W06");
  await expect(line(page)).toContainText("the marks you made go away", SOON);
  await page.getByRole("button", { name: "Take the new version" }).click();
  await expect(line(page)).not.toContainText("go away");
  await expect(page.locator("[data-cell]").first()).toBeVisible();
  expect(before).not.toBe("");
});

test("another tab replaces the work: nothing is overwritten, and following ends", async ({
  page,
  context,
}) => {
  const file = newFile();
  await uploadAndFollow(page, file.path);
  const first = await text(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Upload a new version" }).click();
  await other.getByLabel(/^File/).setInputFiles(labelled("W11"));
  await other.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(other.getByText("This is the new version.")).toBeVisible();
  const theirs = await text(other);
  expect(theirs).not.toBe(first);

  await page.bringToFront();
  file.swap("W06");
  await expect(line(page)).toContainText("changed somewhere else", SOON);
  await expect.poll(() => text(page)).toBe(theirs);
});

test("a file chosen by clicking the field is followed too", async ({ page }) => {
  // Not the real window, and a file in the browser's own private storage: the rest is as real.
  await page.addInitScript(() => {
    const options: object[] = [];
    Object.assign(window, {
      asked: options,
      showOpenFilePicker: async (option: object) => {
        options.push(option);
        const root = await navigator.storage.getDirectory();
        return [await root.getFileHandle("lead.xlsx")];
      },
    });
  });
  const put = (name: string) =>
    page.evaluate(
      async (bytes) => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle("lead.xlsx", { create: true });
        const writer = await handle.createWritable();
        await writer.write(new Uint8Array(bytes));
        await writer.close();
      },
      [...readFileSync(labelled(name))],
    );
  await uploadAndFollow(page, "", async () => {
    await put("W01");
    await page.getByLabel(/^File/).click();
    await expect(page.getByLabel(/^File/)).toHaveValue(/lead\.xlsx$/);
  });
  const first = await text(page);
  await put("W06");
  await expect.poll(() => text(page), SOON).not.toBe(first);
  // Nothing asks for permission to write.
  const asked = await page.evaluate(() => (window as never as { asked: object[] }).asked);
  expect(JSON.stringify(asked)).not.toContain("write");
});
