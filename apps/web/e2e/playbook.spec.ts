/** An admin edits a rule and switches it off (M3.4). */
import { expect, type Page, test } from "@playwright/test";

/** A rule for workpapers, because the other browser tests check only emails. */
const RULE = "WP-SIGN-01";
const PATH = `/api/admin/playbook/rules/${RULE}`;

async function read(page: Page) {
  const res = await page.request.get(`/api/playbook/rules/${RULE}`);
  expect(res.ok()).toBe(true);
  return res.json();
}

test("an admin edits a rule, sees the new version in the history, and switches the rule off", async ({
  page,
}) => {
  await page.goto("/playbook");
  await page.getByLabel("Email").fill("priya@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Playbook" })).toBeVisible();
  const before = await read(page);
  const next = before.version + 1;
  const title = `${before.rule.title} (edited)`;

  try {
    const group = page.getByRole("region", { name: "Sign-offs" });
    await group.getByRole("link", { name: before.rule.title }).click();
    await page.getByRole("button", { name: "Edit" }).click();

    await page.getByLabel("Title").fill(title);
    await page.getByLabel("First question").fill("This isn't a question.");
    await page.getByRole("button", { name: `Save as version ${next}` }).click();
    await expect(page.getByLabel("First question")).toBeFocused();
    await expect(page.getByLabel("First question")).toHaveAccessibleDescription(
      /ends with a question mark/,
    );
    await page.getByLabel("First question").fill("Who could a reviewer ask about this sheet?");
    await page.getByRole("button", { name: `Save as version ${next}` }).click();

    await expect(page.getByText(`Saved as version ${next}.`)).toBeFocused();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const versions = page.getByRole("region", { name: "Versions" });
    const newest = versions.locator("ol > li").first();
    await expect(newest).toContainText(`Version ${next}`);
    await expect(newest).toContainText("Now used");
    await expect(newest).toContainText("Changed: title and guiding questions");
    // Older runs left versions with the same title, so look only at the one before.
    const previous = versions.locator("ol > li").nth(1);
    await previous.getByText(`Read version ${before.version}`, { exact: true }).click();
    await expect(previous.getByText(before.rule.title, { exact: true })).toBeVisible();

    const toggle = page.getByRole("switch", { name: "Rule is on" });
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(page.getByRole("status")).toContainText("is off.");
    await page.reload();
    await expect(toggle).not.toBeChecked();
    expect((await read(page)).version).toBe(next);
  } finally {
    // The other tests, and the next run, need the firm's own playbook, switched on.
    const { version } = await read(page);
    const put = (path: string, data: object) =>
      page.request.put(path, { data }).then((res) => expect(res.ok()).toBe(true));
    await put(PATH, { version, rule: before.rule });
    await put(`${PATH}/enabled`, { enabled: true });
  }
  expect(await read(page)).toMatchObject({ enabled: true, rule: before.rule });
});

test("a junior reads a rule and its section, and the answer has no more than the page (D-036)", async ({
  page,
}) => {
  await page.goto("/playbook");
  await page.getByLabel("Email").fill("lena@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Playbook" })).toBeVisible();
  await page
    .getByRole("region", { name: "Confidentiality" })
    .getByRole("link", { name: "No other clients named" })
    .click();
  const details = page.getByRole("region", { name: "The rule in detail" });
  await expect(details.getByRole("term")).toHaveText([
    ...["Requirement", "Why it matters", "Skill", "Severity", "Source"],
  ]);
  await details.getByText("Read the section").click();
  await expect(details.locator("details p").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  const res = await page.request.get("/api/playbook/rules/COMM-CONF-02");
  const text = await res.text();
  for (const held of ["examples", "questions", "check", "applies_when", "location"]) {
    expect(text).not.toContain(`"${held}"`);
  }
});
