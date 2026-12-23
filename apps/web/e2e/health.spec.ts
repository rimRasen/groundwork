import { expect, test } from "@playwright/test";

test("the status page shows the API and database as OK", async ({ page }) => {
  await page.goto("/status");
  await expect(page.getByRole("heading", { name: "System status" })).toBeVisible();
  await expect(page.getByTestId("api-status")).toHaveText("OK");
  await expect(page.getByTestId("database-status")).toHaveText("OK");
});
