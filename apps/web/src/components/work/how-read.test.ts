/** What the page says about how a sheet was read (M17.6). */
import { describe, expect, it } from "vitest";
import { howRead } from "./how-read";
import { otherSheet } from "./other-sheet";

describe("how a sheet was read", () => {
  const { columns, parts } = howRead(otherSheet());

  it("has the columns in the sheet's order, by their headers, with the first line", () => {
    expect(columns).toEqual([
      { letter: "A", word: "Mark", name: "tick", first: "WP" },
      { letter: "B", word: "Item", name: "description", first: "Tents" },
      { letter: "C", word: "Support", name: "source", first: "2300.2" },
      { letter: "D", word: "Per support", name: "per_audit", first: 92000 },
      { letter: "E", word: "Per books", name: "per_client", first: 92500 },
      { letter: "F", word: "Adjustment needed", name: "difference", first: -500 },
      { letter: "G", word: "Follow-up", name: "follow_up", first: "Counted again." },
    ]);
  });

  it("has every other part where it stands, with its cells and what they say", () => {
    const byName = new Map(parts.map((part) => [part.name, part]));
    expect(parts.map(({ cells }) => cells[0])).toEqual([
      ...["B2", "G2", "B3", "G3", "B5", "G5", "D10", "E11", "B13", "B14", "B15", "A18"],
    ]);
    expect(byName.get("client")).toMatchObject({
      word: "Client",
      values: ["Brindlecove Outfitters"],
    });
    // How a date is read is the one thing a value doesn't show.
    expect(byName.get("period_end")).toMatchObject({ values: ["12/31/2026"], day: "2026-12-31" });
    expect(byName.get("preparer")).toMatchObject({ cells: ["B13", "C13"], day: "2027-01-20" });
    expect(byName.get("reviewer")?.values).toEqual([]);
    expect(byName.get("conclusion")).toMatchObject({
      ...{ cells: ["A18", "A19"], values: ["Inventory of $154,300 exists.\nOne count differed."] },
    });
    expect(byName.get("totals")?.values).toEqual([153800, 154300, -500]);
    expect(byName.get("sample_size")).toMatchObject({ word: "Sample size", values: [5] });
  });
});
