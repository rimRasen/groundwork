/** Coaching from the first check to a fixed email (M5.6), against the real API. */
import { expect, type Page, test } from "@playwright/test";
import { loadLabelledEmails } from "../../api/src/labelled/format.js";
import { playbook } from "../../api/src/labelled/work.js";

const message = (page: Page) => page.getByLabel("Message");
const panel = (page: Page) => page.getByRole("complementary", { name: "Mentor" });
/** By its number, which stays the same. */
const conversation = (page: Page, name: string) =>
  panel(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name, expanded: true }) });
const unfold = (page: Page, name: string) => panel(page).getByRole("button", { name }).click();

/** A labelled email whose subject has a problem, with two more problems in its text. */
async function writeEmail(page: Page) {
  const email = loadLabelledEmails().find(({ id }) => id === "E26");
  if (!email) throw new Error("no E26");
  await page.goto("/work");
  await page.getByLabel("Email").fill("lena@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Write an email" }).click();
  const option = page
    .getByRole("dialog")
    .getByLabel("Engagement")
    .locator("option", { hasText: email.engagement });
  await page
    .getByRole("dialog")
    .getByLabel("Engagement")
    .selectOption(await option.textContent());
  await page.getByRole("button", { name: "Start writing" }).click();
  await page.getByLabel("Name", { exact: true }).fill(email.to.name);
  await page.getByLabel("Subject").fill(email.subject);
  const more = "Dear Ben,\n\nThx for your help. Northgate Logistics sent theirs last week.";
  await message(page).fill(email.body.replace("Dear Ben,", more));
}
const check = (page: Page) => page.getByRole("button", { name: "Check my work" }).click();

test("a three-problem email is fixed through the panel: hints, short on time, a dispute", async ({
  page,
}) => {
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/")) answers.push(response.text().catch(() => ""));
  });
  await writeEmail(page);
  await check(page);
  await expect(panel(page)).toContainText("3 open");

  // By hints: a question, an answer, the section, and then the junior's own change.
  const thx = "“Thx” in the message";
  await unfold(page, thx);
  // The first time this rule comes up for this person, the question is one of two choices.
  const think = { name: /^(Give me a hint|Think it through)$/ };
  await conversation(page, thx).getByRole("button", think).click();
  await expect(conversation(page, thx).locator("[aria-current=step]")).toHaveText("Question");
  await conversation(page, thx).getByLabel("Your reply").fill("Is it too short?");
  await page.keyboard.press("Enter");
  await expect(conversation(page, thx)).toContainText("Want the section to read?");
  await expect(conversation(page, thx).getByLabel("Your reply")).toBeFocused();
  // So far neither the page nor an answer has named a rule.
  answers.push(page.locator("body").evaluate((body) => body.textContent ?? ""));
  const seen = (await Promise.all(answers)).join("\n").toLowerCase();
  expect(seen).toContain("take another look");
  for (const { id, title, statement } of playbook.rules) {
    for (const words of [id, title, statement]) expect(seen).not.toContain(words.toLowerCase());
  }
  await conversation(page, thx).getByRole("button", { name: "Another hint" }).click();
  await expect(conversation(page, thx)).toContainText("no text abbreviations", {
    ignoreCase: true,
  });
  await conversation(page, thx).getByRole("button", { name: "Go to this place" }).click();
  await expect(message(page)).toBeFocused();
  await page.keyboard.type("Thank you");
  await expect(message(page)).toHaveValue(/Thank you for your help\./);
  await expect(conversation(page, thx)).toContainText("Check again to see if it's right.");

  // By short on time.
  const subject = "“Bank statements” in the subject";
  await unfold(page, subject);
  await conversation(page, subject)
    .getByRole("button", { name: /^Short on time/ })
    .click();
  await expect(conversation(page, subject)).toContainText("[TWB-FY26] December bank statements");
  await expect(conversation(page, subject)).toContainText("The rule: Subject starts with");
  await conversation(page, subject).getByRole("button", { name: "Go to this place" }).click();
  await expect(page.getByLabel("Subject")).toBeFocused();
  await page.keyboard.type("[TWB-FY26] Savings account statements");

  // By dispute.
  const client = /^\d“Northgate/;
  await unfold(page, "“Northgate");
  const disputed = conversation(page, "“Northgate");
  await disputed.getByRole("button", { name: "I think this is wrong" }).click();
  await page.keyboard.type("They told Ben themselves.");
  await disputed.getByRole("button", { name: "Send to an admin" }).click();
  await expect(disputed).toContainText(
    "An admin will look at this. You can carry on with your work.",
  );
  await expect(disputed).toContainText("With an admin");

  await check(page);
  await expect(panel(page)).toContainText("0 open");
  const lines = panel(page).locator("[data-thread]");
  await expect(lines.filter({ hasText: thx })).toContainText("Fixed");
  await expect(lines.filter({ hasText: subject })).toContainText("Fixed");
  await expect(lines.filter({ hasText: client })).toContainText("With an admin");
  // Nothing is left to look at again. The disputed place keeps a light mark.
  await expect(page.getByRole("list", { name: "Places to look at again" })).toHaveCount(0);
  await expect(page.locator("[data-layer] [data-mark]")).toHaveCount(1);
  await page.reload();
  await expect(lines).toHaveCount(3);
  await expect(lines.filter({ hasText: "Fixed" })).toHaveCount(2);
});

test("a mark and its conversation lead to each other", async ({ page }) => {
  await writeEmail(page);
  await check(page);
  await expect(panel(page)).toContainText("3 open");
  // The first words of the second paragraph: a real click in the box, on the mark behind it.
  const mark = page.locator("[data-layer] [data-mark]", { hasText: "Thx" });
  const at = await mark.boundingBox();
  if (!at) throw new Error("no mark");
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(conversation(page, "“Thx” in the message")).toBeInViewport();
  await expect(message(page)).toBeFocused();
  await unfold(page, "“Bank statements” in the subject");
  // The mark lies right behind the words: the box has its text 1 + 12 pixels from its edge.
  const inSubject = page.locator("[data-layer] [data-mark]", { hasText: "Bank" });
  const box = await page.getByLabel("Subject").boundingBox();
  const words = await inSubject.boundingBox();
  expect((words?.x ?? 0) - (box?.x ?? 0)).toBeCloseTo(13, 0);
  await expect(page.locator("[data-layer] [data-mark]", { hasText: "Bank" })).toBeInViewport();
});

test("on a phone: from a mark to its conversation, the example, and submitting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await writeEmail(page);
  await check(page);
  await expect(panel(page)).toContainText("3 open");
  // The panel is below the work. Choosing a mark doesn't move the page while someone may type.
  const at = await page.locator("[data-layer] [data-mark]", { hasText: "Thx" }).boundingBox();
  if (!at) throw new Error("no mark");
  await page.evaluate(
    (y) => window.scrollTo(0, y),
    at.y + (await page.evaluate(() => window.scrollY)) - 300,
  );
  const now = await page.locator("[data-layer] [data-mark]", { hasText: "Thx" }).boundingBox();
  if (!now) throw new Error("no mark");
  await page.mouse.click(now.x + now.width / 2, now.y + now.height / 2);
  const thx = "“Thx” in the message";
  await expect(conversation(page, thx)).not.toBeInViewport();
  await page.getByRole("button", { name: /^Go to conversation \d$/ }).click();
  const heading = conversation(page, thx).getByRole("button", { name: thx });
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();

  await conversation(page, thx)
    .getByRole("button", { name: /^Short on time/ })
    .click();
  await expect(conversation(page, thx)).toContainText("Now fix it in your work, then check again.");
  await page.getByRole("button", { name: "Submit" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("3 places are still marked.");
  await dialog.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(/^Submitted .* It can't be changed now\.$/)).toBeVisible();

  // Nobody is left without the help: it can still be read, and its button looks like one.
  const subject = "“Bank statements” in the subject";
  await unfold(page, subject);
  const next = conversation(page, subject).getByRole("button", {
    name: /^(Give me a hint|Think it through)$/,
  });
  await expect(next).toBeVisible();
  const colour = (element: Element) => getComputedStyle(element).color;
  expect(await next.evaluate(colour)).toBe(await page.locator("h1").evaluate(colour));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(over).toBeLessThanOrEqual(0);
});
