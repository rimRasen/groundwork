/**
 * The user guide writes every button, link, page and label in bold, word for word as on the
 * screen, with "…" where the app puts a name or a number (M10.3). Renaming one in en.json
 * fails here until the guide follows.
 */
import { describe, expect, it } from "vitest";
import en from "./locales/en.json";

const pages = import.meta.glob<string>(
  ["../../../docs/USER_GUIDE.md", "../../../docs/user-guide/*.md"],
  { query: "?raw", import: "default", eager: true },
);

const texts = (value: unknown): string[] =>
  typeof value === "string" ? [value] : Object.values(value as object).flatMap(texts);
const onScreen = new Set(texts(en).map((text) => text.replace(/\{\{\w+\}\}/g, "…")));

/** Without the word "bold" itself, in the sentence that explains this. */
const boldIn = (page: string) =>
  [...page.matchAll(/\*\*(.+?)\*\*/g)].map(([, words]) => words).filter((w) => w !== "bold");

describe("the user guide", () => {
  it("has its index and a page for each role", () => {
    const names = Object.keys(pages).map((path) => path.split("/").pop());
    expect(names.sort()).toEqual(["USER_GUIDE.md", "admin.md", "junior.md", "manager.md"]);
  });

  it.each(Object.entries(pages))("%s names only what is on the screen", (_, page) => {
    const bold = boldIn(page);
    expect(bold.length).toBeGreaterThan(1);
    expect(bold.filter((words) => !onScreen.has(words ?? ""))).toEqual([]);
  });
});
