/** Signing in as the demo people that `pnpm seed people` creates (M3.2). */
import { expect, type Page, test } from "@playwright/test";

/** The same as in apps/api/scripts/demo-password.ts, for people who don't exist. */
const DEMO_PASSWORD = "groundwork-demo";

async function signIn(page: Page, who: string, password = DEMO_PASSWORD) {
  await page.getByLabel("Email").fill(`${who}@quillmont.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const roles = [
  {
    who: "lena",
    label: "Lena Fischer · Junior",
    pages: ["My work", "Exercises", "Playbook", "My progress", "What my manager sees", "Reports"],
    others: ["/people", "/team"],
  },
  {
    who: "maya",
    label: "Maya Okafor · Manager",
    pages: ["Team", "Playbook", "Reports"],
    others: ["/people", "/work"],
  },
  {
    who: "priya",
    label: "Priya Nair · Admin",
    pages: ["People", "Playbook", "Disputes", "Missed problems", "Workpaper words"],
    others: ["/team", "/work"],
  },
];

for (const { who, label, pages, others } of roles) {
  test(`${label} signs in, sees only their own navigation, and signs out`, async ({ page }) => {
    await page.goto("/");
    await signIn(page, who);
    await expect(page.getByText(label)).toBeVisible();
    const links = page.getByRole("navigation", { name: "Main" }).getByRole("link");
    await expect(links).toHaveText(pages);
    for (const name of pages) {
      await links.filter({ hasText: name }).click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    }
    // Typing the address of someone else's page leads back to their own first page.
    for (const path of others) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: pages[0] ?? "" })).toBeVisible();
    }
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL("/login");
  });
}

test("a wrong password is refused, and an ended session leads back to login", async ({
  page,
  context,
}) => {
  await page.goto("/playbook");
  await signIn(page, "priya", "not-the-password");
  await expect(page.getByRole("alert")).toHaveText("That email or password isn't right.");
  await signIn(page, "priya");
  await expect(page.getByRole("heading", { name: "Playbook" })).toBeVisible();

  await context.clearCookies();
  await page.getByRole("link", { name: "People" }).click();
  await expect(page.getByText("Your session has ended.")).toBeVisible();
  await signIn(page, "priya");
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
});

test("an admin adds a junior, assigns and removes a manager, and deletes the junior", async ({
  page,
}, { retry }) => {
  const name = `Test Junior ${Date.now()}-${retry}`;
  await page.goto("/people");
  await signIn(page, "priya");

  await page.getByRole("button", { name: "Add a person" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(`${name.replaceAll(" ", ".")}@quillmont.example`);
  await page.getByRole("dialog").getByLabel("First password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`${name} was added.`)).toBeFocused();

  const row = page.getByRole("row", { name });
  await row.getByRole("button", { name: "Assign" }).click();
  await page.getByLabel("Manager", { exact: true }).selectOption("Maya Okafor");
  await page.getByRole("dialog").getByRole("button", { name: "Assign" }).click();
  await expect(page.getByText(`Maya Okafor now manages ${name}.`)).toBeFocused();
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row.getByText("Nobody yet")).toBeVisible();

  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByLabel(`Type ${name} to confirm`).fill(name);
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText(`${name} was deleted`)).toBeFocused();
  await expect(row).toHaveCount(0);
});
