import { describe, expect, it } from "vitest";
import { normalizeWhitespace } from "./index.js";

describe("normalizeWhitespace", () => {
  it("collapses spaces, tabs and line breaks into single spaces", () => {
    expect(normalizeWhitespace("These figures\r\n are   draft,\tunaudited")).toBe(
      "These figures are draft, unaudited",
    );
  });

  it("trims leading and trailing whitespace", () => {
    expect(normalizeWhitespace("  \n text \n ")).toBe("text");
  });
});
