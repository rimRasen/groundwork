/** What a check shows in the work: the places, never the rules (M4.6). */
import { expect, type Page, test } from "@playwright/test";
import { loadLabelledEmails } from "../../api/src/labelled/format.js";
import { playbook } from "../../api/src/labelled/work.js";

const labelled = loadLabelledEmails();

const message = (page: Page) => page.getByLabel("Message");
const marks = (page: Page) => page.locator("[data-layer] [data-mark]");
const result = (page: Page) => page.getByRole("region", { name: "Check", exact: true });

async function signIn(page: Page) {
  await page.goto("/work");
  await page.getByLabel("Email").fill("lena@quillmont.example");
  await page.getByLabel("Password").fill("groundwork-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
}

/** Writes a labelled email and checks it. */
async function check(page: Page, id: string) {
  const email = labelled.find((one) => one.id === id);
  if (email?.to.type !== "client") throw new Error(`no client email ${id}`);
  await page.goto("/work");
  await page.getByRole("button", { name: "Write an email" }).click();
  const engagement = page.getByRole("dialog").getByLabel("Engagement");
  const option = engagement.locator("option", { hasText: email.engagement });
  await engagement.selectOption(await option.textContent());
  await page.getByRole("button", { name: "Start writing" }).click();
  await page.getByLabel("Name", { exact: true }).fill(email.to.name);
  await page.getByLabel("Subject").fill(email.subject);
  await message(page).fill(email.body);
  await page.getByLabel(/^Attachments/).fill(email.attachments.join("\n"));
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(result(page)).toContainText(/has been checked|didn't work/);
  return email;
}

/** The marked words with the field they are in, and whether they are a question. */
const marked = (page: Page) =>
  marks(page).evaluateAll((all) =>
    all.map((mark) => {
      const box = mark.closest("[data-layer]")?.parentElement?.querySelector("input, textarea");
      const words = [...mark.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      return {
        location: box?.tagName === "INPUT" ? "email.subject" : "email.body",
        kind: mark.getAttribute("data-kind"),
        words: words?.textContent ?? "",
      };
    }),
  );

test("a labelled flawed email shows marks in the right places, and no rule", async ({ page }) => {
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/")) answers.push(response.text().catch(() => ""));
  });
  await signIn(page);
  for (const id of ["E21", "E26", "E13"]) {
    const { labels } = await check(page, id);
    await expect(marks(page).first()).toBeVisible();
    const found = await marked(page);
    for (const { location, quote = "" } of labels.violations) {
      const here = found.filter((one) => one.location === location && quote.includes(one.words));
      expect(here, `${id}: ${quote}`).not.toEqual([]);
    }
    // Nothing else is marked.
    for (const { location, words } of found) {
      const isLabelled = labels.violations.some(
        (one) => one.location === location && one.quote?.includes(words),
      );
      expect(isLabelled, `${id}: ${words}`).toBe(true);
    }
    answers.push(page.locator("body").evaluate((body) => body.textContent ?? ""));
  }
  const seen = (await Promise.all(answers)).join("\n").toLowerCase();
  expect(seen).toContain("thx");
  for (const { id, title, statement } of playbook.rules) {
    for (const words of [id, title, statement]) expect(seen).not.toContain(words.toLowerCase());
  }
});

test("a question looks different from a problem, and each leads to its place", async ({ page }) => {
  await signIn(page);
  // Its AI answers are saved. Lena isn't its sender, so the end of the email is a problem.
  await check(page, "E19");
  await expect(result(page)).toContainText("Your email has been checked. There are 2 things");
  const pushy = "For the third time, we need the ledger.";
  expect(await marked(page)).toEqual([{ location: "email.body", kind: "question", words: pushy }]);
  await expect(page.locator("[data-line=below][data-kind=problem]")).toHaveCount(1);

  await result(page)
    .getByRole("button", { name: `“${pushy}” in the message` })
    .press("Enter");
  await expect(message(page)).toBeFocused();
  // The words are selected, so typing replaces them.
  await page.keyboard.type("May I ask for the ledger?");
  await expect(marks(page)).toHaveCount(0);
  await expect(result(page)).toContainText("1 marked place has changed since the check.");
});

test("marks stay on their words while the text and the box change", async ({ page }) => {
  await signIn(page);
  await check(page, "E21");
  const before = await marked(page);
  /** The hidden copy has to break its lines exactly like the box. */
  const fits = () =>
    message(page).evaluate((box: HTMLTextAreaElement) => {
      const layer = box.parentElement?.querySelector("[data-layer]") as HTMLElement;
      const [a, b] = [box.getBoundingClientRect(), layer.getBoundingClientRect()];
      const text = layer.firstElementChild as HTMLElement;
      const padding = Number.parseFloat(getComputedStyle(box).paddingTop) * 2;
      box.style.minHeight = "0";
      const lines = [box.scrollHeight, text.offsetHeight + padding].map(Math.round);
      box.style.minHeight = "";
      return {
        left: b.left - a.left - box.clientLeft,
        top: b.top - a.top - box.clientTop,
        width: layer.clientWidth - box.clientWidth,
        scroll: layer.scrollTop - box.scrollTop,
        lines: (lines[0] ?? 0) - (lines[1] ?? 0),
      };
    });
  const aligned = { left: 0, top: 0, width: 0, scroll: 0, lines: 0 };
  expect(await fits()).toEqual(aligned);

  await message(page).press("Control+Home");
  await page.keyboard.type("A longer first line that has to wrap at some point. ".repeat(8));
  await page.keyboard.press("Enter");
  expect(await marked(page)).toEqual(before);
  expect(await fits()).toEqual(aligned);
  await page.setViewportSize({ width: 420, height: 800 });
  await expect.poll(fits).toEqual(aligned);

  // A box that is too small for its text scrolls.
  await message(page).evaluate((box: HTMLTextAreaElement) => {
    box.style.maxHeight = "120px";
    box.style.minHeight = "0";
    box.scrollTop = 90;
  });
  await expect
    .poll(() =>
      message(page).evaluate((box) => [
        box.scrollTop,
        box.parentElement?.querySelector("[data-layer]")?.scrollTop,
      ]),
    )
    .toEqual([90, 90]);
});

test("a subject that is longer than its box takes its marks along", async ({ page }) => {
  await signIn(page);
  await check(page, "E26");
  const subject = page.getByLabel("Subject");
  await subject.fill(`${"Bank statements and more ".repeat(10)}thx`);
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(marks(page).first()).toBeAttached();
  const scrolls = () =>
    subject.evaluate((box) => [
      Math.round(box.scrollLeft),
      Math.round(box.parentElement?.querySelector("[data-layer]")?.scrollLeft ?? -1),
    ]);
  await subject.press("End");
  await expect.poll(async () => (await scrolls())[0]).toBeGreaterThan(100);
  await expect
    .poll(async () => {
      const [box = 0, layer = 0] = await scrolls();
      return Math.abs(box - layer);
    })
    .toBeLessThanOrEqual(1);
});

test("the numbers at marks in the subject aren't cut off, and the words stay in place", async ({
  page,
}) => {
  await signIn(page);
  await check(page, "E26");
  await page.getByLabel("Subject").fill("thx for the statements, asap");
  await page.getByRole("button", { name: "Check my work" }).click();
  const layer = page.locator("[data-layer]").first();
  await expect(layer.locator("[data-number]").first()).toBeAttached();
  const { numbers, words, box } = await layer.evaluate((el) => {
    const edge = el.getBoundingClientRect();
    const input = el.parentElement?.querySelector("input")?.getBoundingClientRect() as DOMRect;
    const all = [...el.querySelectorAll("[data-number]")];
    const text = el.firstElementChild?.getBoundingClientRect() as DOMRect;
    return {
      numbers: all.map((mark) => {
        const { top, left } = getComputedStyle(mark, "::before");
        const at = mark.getClientRects()[0] as DOMRect;
        return [
          at.top + Number.parseFloat(top) - edge.top,
          at.left + Number.parseFloat(left) - edge.left,
        ];
      }),
      words: text.top + text.height / 2,
      box: input.top + input.height / 2,
    };
  });
  expect(numbers.length).toBeGreaterThan(0);
  for (const room of numbers.flat()) expect(room).toBeGreaterThanOrEqual(0);
  // The hidden copy still lies exactly behind what was typed.
  expect(Math.abs(words - box)).toBeLessThan(1);
});
