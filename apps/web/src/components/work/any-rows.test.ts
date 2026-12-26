/** The cells of a sheet in any layout, each where it is in the file (M17.6). */
import { describe, expect, it } from "vitest";
import { rowsAsFound } from "./any-rows";
import { OTHER_CELLS, otherSheet } from "./other-sheet";

const cellsIn = (sheet = otherSheet()) => {
  const { rows } = rowsAsFound(sheet);
  return new Map(rows.flatMap(({ cells }) => cells.map((cell) => [cell.cell, cell] as const)));
};

describe("a sheet in any layout", () => {
  it("has every filled cell at its own address, with what stands in it", () => {
    const cells = cellsIn();
    const filled = OTHER_CELLS.flatMap((row, r) =>
      row.flatMap((value, c) => (value === null ? [] : [[`${"ABCDEFG"[c]}${r + 1}`, value]])),
    ) as [string, string | number][];
    expect(filled.length).toBe(49);
    expect(filled.map(([cell]) => [cell, cells.get(cell)?.value])).toEqual(
      // The reference is a text for us, also where Excel has a number.
      filled.map(([cell, value]) => [cell, cell === "G2" ? "2300.1" : value]),
    );
  });

  it("has the firm's columns in their order, and no empty row", () => {
    const { columns, rows } = rowsAsFound(otherSheet());
    expect(columns).toEqual(["A", "B", "C", "D", "E", "F", "G"]);
    expect(rows.map(({ row }) => row)).toEqual([
      ...[1, 2, 3, 5, 7, 8, 9, 10, 11, 13, 14, 15, 17, 18, 19],
    ]);
    expect(rows.filter(({ look }) => look === "heading").map(({ row }) => row)).toEqual([7]);
  });

  it("gives a long text the empty cells beside it, and never takes a filled one", () => {
    const cells = cellsIn();
    expect(cells.get("B2")?.span).toBe(4);
    expect(cells.get("A18")?.span).toBe(7);
    // The amounts of a line stay in their columns.
    expect(cells.get("B9")?.span).toBe(1);
    expect(cells.get("C9")).toMatchObject({ value: "", isPart: true });
  });

  it("says which cells are parts: only those can be pointed at", () => {
    const cells = cellsIn();
    expect(["A2", "B2", "G8", "G9", "B14"].map((cell) => cells.get(cell)?.isPart)).toEqual(
      Array(5).fill(true),
    );
    expect(["A1", "D7"].map((cell) => cells.get(cell)?.isPart)).toEqual([false, false]);
    expect(cells.get("A1")?.isLeftOver).toBe(true);
  });

  it("draws what it gets for others, without the cells that nobody could place", () => {
    const { layout, ...content } = otherSheet();
    const { answers: _, unused: __, ...others } = layout;
    const { rows } = rowsAsFound({ ...content, layout: others });
    expect(rows[0]?.row).toBe(2);
  });
});
