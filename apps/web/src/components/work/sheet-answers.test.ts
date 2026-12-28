/** What a filled-in question becomes for the API (M17.6). */
import { SheetChoiceSchema } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { type AskedQuestion, answersIn, dateChoices, rowText, valuesBelow } from "./sheet-answers";

const ask = (about: string, wants: string, part = {}) =>
  ({
    ...{ about, wants, from: "any_cell", can_be_absent: true, isSignOff: false },
    ...part,
  }) as AskedQuestion["asks"][number];
const question = (asks: AskedQuestion["asks"], cells: string[] = []): AskedQuestion => ({
  ...{ about: asks.map(({ about }) => about), why: "unclear_value", asks },
  candidates: cells.map((cell) => ({ cell, value: cell })),
});
const filled = (values: Record<string, string | string[]>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const one of [value].flat()) form.append(name, one);
  }
  return form;
};

describe("answers", () => {
  const columns = question(
    [ask("per_client", "column"), ask("per_audit", "column")],
    ["D11", "E11"],
  );
  it("name the chosen cells", () => {
    expect(answersIn(columns, filled({ a0: "E11", a1: "D11" }))).toEqual([
      { about: "per_client", wants: "column", cells: ["E11"] },
      { about: "per_audit", wants: "column", cells: ["D11"] },
    ]);
  });

  it("never name one column for two amounts", () => {
    expect(answersIn(columns, filled({ a0: "E11", a1: "E11" }))).toEqual({ at: 1, why: "twice" });
    const typed = filled({ a0: "E11", a1: "other", "a1.other": "e14" });
    expect(answersIn(columns, typed)).toEqual({ at: 1, why: "twice" });
    // Two parts that aren't there are no conflict.
    expect(answersIn(columns, filled({ a0: "absent", a1: "absent" }))).toHaveLength(2);
  });

  it("say what is still open", () => {
    expect(answersIn(columns, filled({ a0: "E11" }))).toEqual({ at: 1, why: "missing" });
    for (const other of ["", "twelve", "D0", "D11, E11"]) {
      const form = filled({ a0: "E11", a1: "other", "a1.other": other });
      expect(answersIn(columns, form), other).toEqual({ at: 1, why: "address" });
    }
  });

  it("can be a text over several cells, a blank one, or a part that isn't there", () => {
    const text = question([ask("conclusion", "value")], ["A18", "A19"]);
    const cells = (values: Record<string, string>) => answersIn(text, filled(values));
    const answer = { about: "conclusion", wants: "value" };
    expect(cells({ a0: "all" })).toEqual([{ ...answer, cells: ["A18", "A19"] }]);
    expect(cells({ a0: "other", "a0.other": " a18, a19;A21 " })).toEqual([
      { ...answer, cells: ["A18", "A19", "A21"] },
    ]);
    expect(cells({ a0: "blank" })).toEqual([{ ...answer, cells: [] }]);
    expect(cells({ a0: "absent" })).toEqual([{ ...answer, absent: true }]);
  });

  it("have two cells for a sign-off, each of which can be blank", () => {
    const signed = question([ask("reviewer", "value", { isSignOff: true })], ["B14"]);
    const form = filled({ "a0.initials": "B14", "a0.date": "blank" });
    expect(answersIn(signed, form)).toEqual([
      { about: "reviewer", wants: "value", cells: ["B14", null] },
    ]);
    expect(answersIn(signed, filled({ "a0.initials": "B14" }))).toEqual({ at: 0, why: "missing" });
    expect(answersIn(signed, filled({ a0: "absent" }))).toEqual([
      { about: "reviewer", wants: "value", absent: true },
    ]);
  });

  it("say which rows are lines, also none", () => {
    const rows = question([ask("lines", "lines")], ["B9", "B12"]);
    const lines = { about: "lines", wants: "lines" };
    expect(answersIn(rows, filled({ a0: ["B9", "B12"] }))).toEqual([
      { ...lines, cells: ["B9", "B12"] },
    ]);
    expect(answersIn(rows, filled({}))).toEqual([{ ...lines, cells: [] }]);
  });

  it("are always ones the API can read", () => {
    const setting = question([ask("dates", "setting")]);
    const answers = answersIn(setting, filled({ a0: "day.month.year" }));
    expect(answers).toEqual([{ about: "dates", wants: "setting", option: "day.month.year" }]);
    for (const one of answers as unknown[]) expect(SheetChoiceSchema.safeParse(one).success);
  });
});

describe("what helps to recognise a place", () => {
  const around = [
    ...[["B11", "Item"] as const, ["D11", "Amount"] as const, ["B12", "Tents"] as const],
    ...[["D12", 92000] as const, ["D13", 61800] as const, ["D14", 1] as const],
    ["D15", 2] as const,
  ].map(([cell, value]) => ({ cell, value }));

  it("is the first values below a header, and all of a row", () => {
    expect(valuesBelow(around, "D11")).toEqual([92000, 61800, 1]);
    expect(rowText(around, "B12")).toEqual(["Tents", 92000]);
  });

  it("is what a date on the sheet would mean either way", () => {
    expect(dateChoices("03/04/2027")).toEqual([
      { option: "day/month/year", order: "day", means: "2027-04-03" },
      { option: "month/day/year", order: "month", means: "2027-03-04" },
    ]);
    expect(dateChoices("25.01.2027")).toEqual([
      { option: "day.month.year", order: "day", means: "2027-01-25" },
      { option: "month/day/year", order: "month", means: null },
    ]);
  });
});
