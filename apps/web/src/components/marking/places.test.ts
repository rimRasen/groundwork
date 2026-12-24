import { describe, expect, it } from "vitest";
import { isSamePlace, type Place, sentencesOf } from "./places";

const pieces = (text: string) => sentencesOf(text).map(({ start, end }) => text.slice(start, end));

describe("what can be chosen in a text", () => {
  it("is each sentence, and each line of a list or signature", () => {
    const text = "Dear Ben,\n\nThe list is here. Is it €1,284.50?\n- One\n\nLena\n+44 20 7946\n";
    expect(pieces(text)).toEqual([
      ...["Dear Ben,", "The list is here.", "Is it €1,284.50?", "- One", "Lena", "+44 20 7946"],
    ]);
  });

  it("leaves out spaces and empty lines", () => {
    expect(pieces("  A.  \n   \n B")).toEqual(["A.", "B"]);
    expect(pieces("")).toEqual([]);
  });
});

describe("the same place", () => {
  const words = (location: string, start: number, end: number): Place => ({
    location,
    span: { start, end },
  });
  const cell = (name: string, location = "wp.lines"): Place => ({
    location,
    span: { cells: [name] },
  });
  it("is the same words of the same field, cell, or missing part", () => {
    expect(isSamePlace(words("email.body", 1, 5), words("email.body", 1, 5))).toBe(true);
    expect(isSamePlace(words("email.body", 1, 5), words("email.subject", 1, 5))).toBe(false);
    expect(isSamePlace(words("email.body", 1, 5), words("email.body", 1, 6))).toBe(false);
    // Where a cell is in the sheet, only the server's answer knows.
    expect(isSamePlace(cell("C11"), cell("C11", "wp.totals"))).toBe(true);
    expect(isSamePlace(cell("C11"), cell("C12"))).toBe(false);
    const missing = { location: "email.body", span: null };
    expect(isSamePlace(missing, { ...missing })).toBe(true);
    expect(isSamePlace(missing, words("email.body", 0, 3))).toBe(false);
    expect(isSamePlace(missing, { location: "email.footer", span: null })).toBe(false);
  });
});
