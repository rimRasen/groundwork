/** Which cells of a workpaper a finding marks. */
import type { Look } from "./conversations";
import type { Finding } from "./use-check";
import type { WorkpaperContent } from "./work-items";

export type MarkedCells = { id: string; kind: Finding["kind"]; cells: string[]; look?: Look };

export function markedCells(
  findings: Omit<Finding, "threadId">[],
  content: WorkpaperContent,
): MarkedCells[] {
  return findings.map(({ id, kind, location, span }) => ({
    id,
    kind,
    cells: span && "cells" in span ? span.cells : cellsOf(location, content),
  }));
}

/** For a finding without cells of its own: its whole part of the sheet. */
function cellsOf(location: string, sheet: WorkpaperContent): string[] {
  const { totals, lines, legend, conclusion } = sheet;
  const rows = (column: string, list: { row: number }[]) => list.map(({ row }) => column + row);
  switch (location) {
    case "wp.header":
      return ["B1", "B2", "B3", "B4", "B5"];
    case "wp.header.objective":
      return ["B5"];
    case "wp.signoff.preparer":
      return ["B6", "C6"];
    case "wp.signoff.reviewer":
      return ["B7", "C7"];
    case "wp.totals":
      return ["C", "D", "E"].map((column) => column + totals.row);
    case "wp.lines.tick":
      return rows("F", lines);
    case "wp.legend":
      return rows("A", legend);
    case "wp.conclusion":
      return [`A${conclusion.row}`];
    default:
      return rows("A", lines);
  }
}
