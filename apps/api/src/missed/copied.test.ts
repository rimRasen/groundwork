import { describe, expect, it } from "vitest";
import { copiedFrom, textsIn } from "./copied.js";

const NOTICE = "This email is intended only for the named recipient and may be confidential.";
const work = [
  "Dear Ben,\nPer C-12 the bank letter for March still has not come back to us.",
  "The balance is €48,350.75 at 31.12.2026.",
  NOTICE,
];
const copied = (...example: string[]) =>
  copiedFrom({
    ...{ example, work, playbook: [NOTICE, "for example 12,000"] },
    names: ["Ben Clarke", "Tidewater Bakeries Ltd", "TWB-FY26"],
  });

describe("an example that repeats the work", () => {
  it("is found from six words in a row on, whatever is between them", () => {
    expect(copied("The bank letter for March still")).toEqual(["The bank letter for March still"]);
    expect(copied("Hello. THE BANK\nletter, for (March) still. Bye")).toEqual([
      "THE BANK\nletter, for (March) still",
    ]);
    expect(copied("the bank letter for March")).toEqual([]);
    expect(copied("the bank letter for April still has not come")).toEqual([]);
  });

  it("is named by its whole stretch, once", () => {
    const stretch = "the bank letter for March still has not come back";
    expect(copied(`Well, ${stretch}. Anyway.`, stretch)).toEqual([stretch]);
    expect(copied(stretch, "Per C-12 the bank letter for")).toHaveLength(2);
  });

  it("may have the firm's own words", () => {
    expect(copied(`Per D-14 it is open.\n${NOTICE}`)).toEqual([]);
  });

  it.each(["48,350.75", "48350.75", "48.350,75", "48 350.75", "€48,350.75"])(
    "is found by an amount: %s",
    (amount) => expect(copied(`It is ${amount}.`)).toHaveLength(1),
  );
  it.each(["48,351.75", "350.75", "31.12.2026", "2026", "12,000", "48"])(
    "is not found by %s",
    (number) => expect(copied(`It is ${number}.`)).toEqual([]),
  );

  it("is found by a known name, but not by a part of one", () => {
    expect(copied("Dear ben  clarke,", "[TWB-FY26] Letter")).toEqual(["Ben Clarke", "TWB-FY26"]);
    expect(copied("Dear Ben, the bakeries")).toEqual([]);
    expect(copiedFrom({ example: ["Anything"], work: [], names: ["", " "], playbook: [] })).toEqual(
      [],
    );
  });

  it("is found in a workpaper by its figures", () => {
    const sheet = { lines: [{ description: "Current account", per_client: 120400, tick: "B" }] };
    const found = (per_client: number) =>
      copiedFrom({
        ...{ work: textsIn(sheet), names: [], playbook: [] },
        example: textsIn({ lines: [{ description: "Savings", per_client }] }),
      });
    expect(found(120400)).toEqual(["120400"]);
    expect(found(98100)).toEqual([]);
  });
});
