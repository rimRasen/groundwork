/** Choosing one's own password at the first sign-in, and again after an admin's reset (D-031),
 * which names the admin (D-032). */
import { expect, type Page, test } from "@playwright/test";

const RESET =
  /^Priya Nair \(admin\) set a new first password for you on \d+ \w+ \d{4}, \d\d:\d\d\.$/;
/** The same as in apps/api/scripts/demo-password.ts, for people who don't exist. */
const DEMO_PASSWORD = "groundwork-demo";
const [FIRST, OWN, SECOND_FIRST] = ["first-from-admin", "chosen-by-myself", "second-from-admin"];

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function choose(page: Page, current: string, own: string) {
  await expect(page.getByRole("heading", { name: "Choose your own password" })).toBeFocused();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("Password from your admin").fill(current);
  await page.getByLabel("New password, at least 12 characters").fill(own);
  await page.getByLabel("New password again").fill(own);
  await page.keyboard.press("Enter");
}

test("a new junior chooses a password, and again after an admin set a new first one", async ({
  page: admin,
  browser,
}, { retry }) => {
  const name = `New Junior ${Date.now()}-${retry}`;
  const email = `${name.replaceAll(" ", ".").toLowerCase()}@quillmont.example`;
  await admin.goto("/people");
  await signIn(admin, "priya@quillmont.example", DEMO_PASSWORD);
  await admin.getByRole("button", { name: "Add a person" }).click();
  await admin.getByLabel("Name").fill(name);
  await admin.getByLabel("Email").fill(email);
  await admin.getByRole("dialog").getByLabel("First password").fill(FIRST);
  await admin.getByRole("button", { name: "Add", exact: true }).click();
  await expect(admin.getByText(`${name} was added.`)).toBeFocused();

  const context = await browser.newContext();
  const junior = await context.newPage();
  await junior.goto("/");
  await signIn(junior, email, FIRST);
  await expect(junior.getByRole("heading", { name: "Choose your own password" })).toBeFocused();
  await expect(junior.getByText(RESET)).toHaveCount(0);
  await choose(junior, FIRST, OWN);
  await expect(junior.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
  // The session goes on with the cookie that the change gave.
  await junior.reload();
  await expect(junior.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();

  const row = admin.getByRole("row", { name });
  await row.getByRole("button", { name: "Set a new first password" }).click();
  await admin.getByRole("dialog").getByLabel("New first password").fill(SECOND_FIRST);
  await admin.getByRole("button", { name: "Set password" }).click();
  await expect(admin.getByText(`${name} has a new first password.`)).toBeFocused();

  await junior.getByRole("link", { name: "My progress" }).click();
  await expect(junior.getByText("Your session has ended.")).toBeVisible();
  await signIn(junior, email, OWN);
  await expect(junior.getByRole("alert")).toHaveText("That email or password isn't right.");
  await signIn(junior, email, SECOND_FIRST);
  await expect(junior.getByText(RESET)).toBeVisible();
  await expect(junior.getByText("talk to somebody you trust at your firm")).toBeVisible();
  await choose(junior, SECOND_FIRST, OWN);
  await expect(junior.getByRole("heading", { level: 1, name: "My progress" })).toBeVisible();
  await junior.getByRole("link", { name: "Change password" }).click();
  const resets = junior.getByRole("region", { name: "New first passwords from an admin" });
  await expect(resets.getByRole("listitem")).toHaveText([RESET]);
  await context.close();

  await row.getByRole("button", { name: "Delete" }).click();
  await admin.getByLabel(`Type ${name} to confirm`).fill(name);
  await admin.getByRole("button", { name: "Delete everything" }).click();
  await expect(admin.getByText(`${name} was deleted`)).toBeFocused();
});
