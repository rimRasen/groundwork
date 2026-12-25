/**
 * React shows every text as text. These are the ways around that, and nothing here uses one:
 * work, messages and the playbook are other people's words (M10.2).
 */
import { expect, it } from "vitest";

const WAYS_AROUND =
  /dangerouslySetInnerHTML|\.(?:inner|outer)HTML\b|insertAdjacentHTML|document\.write|srcDoc|createContextualFragment|\beval\(|new Function\(/;

it("nothing in the web app puts text into a page as HTML", () => {
  const files = import.meta.glob<string>(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"], {
    ...{ query: "?raw", import: "default", eager: true },
  });
  expect(Object.keys(files).length).toBeGreaterThan(80);
  const found = Object.entries(files).filter(([, source]) => WAYS_AROUND.test(source));
  expect(found.map(([name]) => name)).toEqual([]);
});
