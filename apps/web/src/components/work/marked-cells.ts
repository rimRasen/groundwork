/** Which cells of a workpaper a finding marks. */
import type { Look } from "./conversations";
import type { CheckView, Finding } from "./use-check";
import type { WorkpaperContent, WorkpaperItem } from "./work-items";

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

/** The page shows a newer version than the checked one. */
export const isNewer = (view: CheckView | undefined, item: WorkpaperItem) =>
  item.state === "draft" || view?.revision !== item.revision;

/** Whether the API compared this very version with the checked one. */
export const isCompared = (view: CheckView, item: WorkpaperItem) =>
  !isNewer(view, item) || view.newVersion?.updatedAt === item.updatedAt;

/**
 * The marks on the sheet of the page. In a newer version (M3.10) only those that still stand,
 * where they are now: the API says which. If its answer is about another version, none.
 */
export function marksOn(
  view: CheckView | undefined,
  item: WorkpaperItem,
  content: WorkpaperContent,
): MarkedCells[] {
  if (!view || !isCompared(view, item)) return [];
  if (!isNewer(view, item)) return markedCells(view.findings, content);
  const now = new Map(view.newVersion?.stillThere.map((one) => [one.findingId, one.cells]));
  return view.findings.flatMap(({ id, kind }) => {
    const cells = now.get(id);
    return cells ? [{ id, kind, cells }] : [];
  });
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
