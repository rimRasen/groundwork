import { describe, expect, it } from "vitest";
import { OUR_SETTINGS, type SheetSettings, SheetSettingsSchema } from "./settings.js";

const accepts = (change: (settings: SheetSettings) => unknown) =>
  SheetSettingsSchema.safeParse(change(OUR_SETTINGS)).success;

describe("what a firm stores about its sheets", () => {
  it("can be ours, or its own words without a legend", () => {
    expect(accepts((ours) => ours)).toBe(true);
    const marks = { known: [{ symbol: "BS", meaning: "Bank statement" }], exceptions: ["BS"] };
    expect(accepts((ours) => ({ ...ours, marks }))).toBe(true);
  });

  it.each<[string, (settings: SheetSettings) => unknown]>([
    [
      "one word for two parts",
      ({ words, ...s }) => ({
        ...{ ...s, words: { ...words, parts: { ...words.parts, title: ["Client"] } } },
      }),
    ],
    ["no word for the total", (s) => ({ ...s, required: [], words: { ...s.words, parts: {} } })],
    [
      "no word for an amount",
      ({ words, ...s }) => {
        const { per_client, per_audit, ...columns } = words.columns;
        return { ...s, required: [], words: { ...words, columns } };
      },
    ],
    [
      "a part that must be there and has no word",
      ({ words, ...s }) => {
        const { legend, ...parts } = words.parts;
        return { ...s, words: { ...words, parts } };
      },
    ],
    ["an exception nobody knows", (s) => ({ ...s, marks: { known: [], exceptions: ["N"] } })],
    [
      "a mark of two words",
      (s) => ({ ...s, marks: { known: [{ symbol: "see note", meaning: "" }], exceptions: [] } }),
    ],
  ])("is refused with %s", (_, change) => {
    expect(accepts(change)).toBe(false);
  });
});
