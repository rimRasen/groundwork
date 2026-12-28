/** The admin's wide tables on a small screen: nothing to scroll for, and every button in sight. */
import { expect, type Page, test } from "@playwright/test";

const PAGES = [
  { path: "/people", controls: "button" },
  { path: "/playbook/health", controls: "switch" },
] as const;

async function signIn(page: Page, path: string) {
  await page.goto(path);
  await page.getByLabel("Email").fill("priya@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Rules that give no reason to look at them are folded away.
  if (path === "/playbook/health") await page.getByText(/^\d+ other rules?$/).click();
  // Rule health has a second table once a rule gives a reason to look at it.
  await expect(page.getByRole("table").last()).toBeVisible();
}

for (const { path, controls } of PAGES) {
  test(`${path} fits a phone and a tablet, as a list of cards`, async ({ page }) => {
    await signIn(page, path);
    for (const width of [375, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const sizes = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll("[data-slot=table-container]")];
        return [
          ...boxes.map((box) => box.scrollWidth - box.clientWidth),
          document.body.scrollWidth - innerWidth,
        ];
      });
      for (const tooWide of sizes) expect(tooWide, `at ${width}`).toBeLessThanOrEqual(0);
      const all =
        controls === "switch"
          ? page.getByRole("table").getByRole("switch")
          : page.getByRole("table").getByRole("button");
      expect(await all.count()).toBeGreaterThan(3);
      for (const one of await all.all()) {
        const box = await one.boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= width, `at ${width}`).toBe(true);
      }
    }
  });

  test(`${path} still is a table for screen readers on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, path);
    const table = page.getByRole("table").last();
    await expect(table.getByRole("columnheader").first()).toBeAttached();
    await expect(table.getByRole("rowheader").first()).toBeVisible();
    // Each value says what it is, because the headings aren't above it.
    const label = await table
      .getByRole("cell")
      .first()
      .evaluate((cell) => getComputedStyle(cell, "::before").content);
    expect(label).toMatch(/Email|Used on/);
  });
}
