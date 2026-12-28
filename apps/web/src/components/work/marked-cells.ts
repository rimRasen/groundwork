/** Which cells of a workpaper a finding marks. */
import { placesOf } from "@groundwork/core";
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

/** For a finding without cells of its own: its whole part of the sheet. None if the sheet doesn't
 * have that part, which can be just what the finding is about. */
function cellsOf(location: string, sheet: WorkpaperContent): string[] {
  const { cell } = placesOf(sheet);
  const { lines, legend } = sheet;
  const parts = (...names: string[]) => names.flatMap((name) => cell(name) ?? []);
  const rows = (name: string, list: { row: number }[]) =>
    list.flatMap(({ row }) => cell(name, row) ?? []);
  switch (location) {
    case "wp.header":
      return parts("client", "period_end", "reference", "title", "objective");
    case "wp.header.objective":
      return parts("objective");
    case "wp.signoff.preparer":
      return parts("preparer.initials", "preparer.date");
    case "wp.signoff.reviewer":
      return parts("reviewer.initials", "reviewer.date");
    case "wp.totals":
      return parts("totals.per_client", "totals.per_audit", "totals.difference");
    case "wp.lines.tick":
      return rows("lines.tick", lines);
    case "wp.legend":
      return rows("legend.symbol", legend);
    case "wp.conclusion":
      return parts("conclusion");
    default:
      return rows("lines.description", lines);
  }
}
