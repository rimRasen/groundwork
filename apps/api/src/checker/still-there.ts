/**
 * Which problems of a check still stand in a newer version of the workpaper, and in which cells
 * they are now (M3.10). Pure.
 *
 * It compares what the two versions say and never runs a rule again: that a mark goes away says
 * that something changed, not that it was corrected. Whatever isn't clear lets the mark go,
 * because none until the next check is better than one at the wrong place. The mentor's own
 * comparison (mentor/match.ts) guesses instead, so it isn't used here.
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  type CheckFunction,
  type Rule,
  ruleApplies,
  type WorkpaperContent,
} from "@groundwork/core";
import { cellsOf } from "../draft-reviews/places.js";

type Sheet = WorkpaperContent;
export type Found = {
  id: string;
  /** As it was when the check ran. */
  rule: Rule;
  location: string;
  span: { start: number; end: number } | { cells: string[] } | null;
};

/** What a rule looks at besides the cells it marks: that has to say the same too. `cells` are
 * the marked ones, by their address in this version. */
type Sees = (sheet: Sheet, cells: string[], params: Record<string, unknown>) => unknown;

/** Nothing but the marked cells. */
const itsCells: Sees = () => null;
/** Everything the sheet says, wherever the rows are. For every rule without an entry below. */
const wholeSheet: Sees = (sheet) =>
  JSON.stringify(sheet, (key, value) => (key === "row" ? undefined : value));

const AMOUNTS = { C: "per_client", D: "per_audit", E: "difference" } as const;
const amountIn = (cell: string) => AMOUNTS[cell.charAt(0) as keyof typeof AMOUNTS];
const rowOf = (cell: string) => Number(cell.slice(1));

/** The rules that code checks, by their function (packages/core/src/checks/workpaper.ts). */
export const CHECKED_BY_CODE: Partial<Record<CheckFunction, Sees>> = {
  header_complete: itsCells,
  lines_have_source: itsCells,
  // The engagement's index isn't in the sheet: the next check looks at it.
  cross_references_exist: itsCells,
  preparer_signed: itsCells,
  // Who prepared it, and when, decides whether the reviewer's fields are right.
  reviewer_signoff_valid: ({ signoff }) => signoff,
  // A tick mark is explained by adding an entry to the legend.
  tick_marks_in_legend: ({ legend }) => legend.map(({ symbol }) => symbol),
  // A total is corrected by changing, adding or removing a line above it.
  totals_foot: ({ lines }, cells) =>
    cells.map((cell) => lines.map((line) => line[amountIn(cell)] ?? 0)),
  // Any of the three amounts can be the wrong one. The difference is the marked one.
  lines_cross_foot: ({ lines }, cells) =>
    cells.map((cell) => {
      const line = lines.find(({ row }) => row === rowOf(cell));
      return [line?.per_client, line?.per_audit];
    }),
  // Showing the difference is right too.
  agrees_to_trial_balance: ({ totals, trial_balance, unreconciled }, _cells, params) => {
    const total = params.total === "per_client" ? totals.per_client : totals.per_audit;
    return [total, trial_balance.amount, unreconciled.amount];
  },
  conclusion_present: itsCells,
};

/**
 * The rules that the model judges. It reads the whole sheet, so only a rule whose own words
 * limit it to a part of the sheet sees less. An entry holds for the words it was written for: a
 * firm can change them, and then the rule sees the whole sheet again.
 */
export const JUDGED_BY_MODEL: Record<string, { words?: string; sees: Sees }> = {
  // An objective that only repeats the title is wrong.
  "WP-REF-02": { words: "a0c4da690bd7", sees: ({ header }) => [header.title, header.objective] },
  // Each entry by itself: its symbol and its meaning.
  "WP-TICK-02": {
    words: "3fccf26e55ad",
    sees: ({ legend }, cells) =>
      cells.map((cell) => {
        const entry = legend.find(({ row }) => row === rowOf(cell));
        return [entry?.symbol, entry?.meaning];
      }),
  },
  // It has to answer the objective, and to give the amount concluded on.
  "WP-CONC-02": {
    words: "0695b040383a",
    sees: ({ header, totals, trial_balance, unreconciled }) => [
      ...[header.title, header.objective, totals.per_client, totals.per_audit, totals.difference],
      ...[trial_balance.amount, unreconciled.amount],
    ],
  },
  // An exception can be anywhere, and so can what the work rests on.
  "WP-CONC-03": { sees: wholeSheet },
  "WP-CONC-04": { sees: wholeSheet },
  "WP-EVID-01": { sees: wholeSheet },
  "WP-EVID-02": { sees: wholeSheet },
};

/** Stands for what the model is told about a rule. */
export function wordsOf({ statement, applies_when, check }: Rule): string {
  if (check.type !== "ai_judged") return "";
  const hints = Object.entries(check.hints).sort(([a], [b]) => (a < b ? -1 : 1));
  const words = [statement, applies_when.judged ?? null, check.criterion, hints];
  return createHash("sha256").update(JSON.stringify(words)).digest("hex").slice(0, 12);
}

function whatItSees({ rule, location }: Found): Sees {
  if (rule.check.type === "deterministic") {
    return CHECKED_BY_CODE[rule.check.function] ?? wholeSheet;
  }
  const entry = JUDGED_BY_MODEL[rule.id];
  // The model may have found its evidence in another part of the sheet than the rule's own.
  const isAsWritten = entry?.words === wordsOf(rule) && location === rule.location;
  return entry && isAsWritten ? entry.sees : wholeSheet;
}

/** The problems that still stand, with their cells in `now`. */
export function stillThere(found: Found[], was: Sheet, now: Sheet) {
  const rows = followRows(was, now);
  const [before, after] = [cellsOf(was), cellsOf(now)];
  return found.flatMap((finding) => {
    const { id, rule, span } = finding;
    // Without cells of its own nobody can say which ones would show that it is still there.
    if (!span || !("cells" in span) || span.cells.length === 0) return [];
    const cells = span.cells.flatMap((cell) => {
      const row = rows.get(rowOf(cell));
      const moved = `${cell.charAt(0)}${row}`;
      const [old, current] = [before.get(cell), after.get(moved)];
      return row && old && current && old.value === current.value ? [moved] : [];
    });
    if (cells.length < span.cells.length || !stillApplies(rule, now)) return [];
    const params = rule.check.type === "deterministic" ? rule.check.params : {};
    const sees = whatItSees(finding);
    const isSame = isDeepStrictEqual(sees(was, span.cells, params), sees(now, cells, params));
    return isSame ? [{ findingId: id, cells }] : [];
  });
}

/** The rule's named conditions, such as "there are exceptions". What the firm's register knows
 * doesn't matter here: it isn't part of what changed. */
const stillApplies = (rule: Rule, content: Sheet) =>
  ruleApplies(rule, {
    type: "workpaper",
    content,
    context: { engagementIndex: [content.header.reference], staffInitials: [] },
  }) !== false;

/** Which row each row became. One that isn't in it is gone, or nobody can tell where it is. */
function followRows(was: Sheet, now: Sheet): Map<number, number> {
  const fixed = [1, 2, 3, 4, 5, 6, 7].map((row) => [row, row] as const);
  const single = (["totals", "trial_balance", "unreconciled", "conclusion"] as const).map(
    (part) => [was[part].row, now[part].row] as const,
  );
  const line = ({ row, description, ...rest }: Sheet["lines"][number]): Named => ({
    ...{ row, name: description, rest },
    // A line that was split in two keeps its name on one of them, with a part of the amount.
    amount: [rest.per_client, rest.per_audit],
  });
  const entry = ({ row, symbol, meaning }: Sheet["legend"][number]): Named => ({
    ...{ row, name: symbol, rest: meaning, amount: null },
  });
  return new Map([
    ...fixed,
    ...single,
    ...followNamed(was.lines.map(line), now.lines.map(line)),
    ...followNamed(was.legend.map(entry), now.legend.map(entry)),
  ]);
}

type Named = { row: number; name: string; amount: unknown; rest: unknown };

/**
 * A line is known by its description, a legend entry by its symbol. While the names and their
 * order are the same, each one is where it was. Otherwise a line was added, removed, split,
 * renamed or moved: then one with the same name and amounts is the same line. Names that are
 * there twice, or empty, only count if nothing at all changed in the line and its place.
 */
function followNamed(was: Named[], now: Named[]): [number, number][] {
  const isSameList = isDeepStrictEqual(
    was.map(({ name }) => name),
    now.map(({ name }) => name),
  );
  const withName = (list: Named[], name: string) => list.filter((one) => one.name === name);
  return was.flatMap((old, i): [number, number][] => {
    const isKnown =
      old.name !== "" &&
      withName(was, old.name).length === 1 &&
      withName(now, old.name).length === 1;
    const next = isSameList ? now[i] : isKnown ? withName(now, old.name)[0] : undefined;
    if (!next) return [];
    if (!isKnown && !isDeepStrictEqual(old.rest, next.rest)) return [];
    if (!isSameList && !isDeepStrictEqual(old.amount, next.amount)) return [];
    return [[old.row, next.row]];
  });
}
