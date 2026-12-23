/** Deterministic workpaper checks. Problems point at cells; the columns are the template's. */
import type { CheckFunction, Location } from "../playbook/index.js";
import { CHECK_PARAMS } from "../playbook/params.js";
import type { WorkpaperContent } from "../work/workpaper.js";
import type { Problem, WorkpaperCheck } from "./types.js";

/** The amount columns by their letter. */
const AMOUNTS = { C: "per_client", D: "per_audit", E: "difference" } as const;
/** Where each header field is filled in. */
const HEADER_CELLS = {
  client: "B1",
  period_end: "B2",
  reference: "B3",
  title: "B4",
  objective: "B5",
} as const;

/** The quote is left out when the cell is empty: there is nothing to quote. */
const at = (location: Location, cells: string[], quote?: string): Problem => ({
  location,
  span: { cells },
  ...(quote ? { quote } : {}),
});
const isBlank = (text: string) => text.trim() === "";
const differ = (a: number, b: number, tolerance: number) => Math.abs(a - b) > tolerance;

const headerComplete: WorkpaperCheck = ({ content }, params, location) =>
  CHECK_PARAMS.header_complete
    .parse(params)
    .fields.filter((field) => isBlank(content.header[field]))
    .map((field) => at(location, [HEADER_CELLS[field]]));

const linesHaveSource: WorkpaperCheck = ({ content }, _params, location) =>
  content.lines
    .filter((line) => isBlank(line.source))
    .map((line) => at(location, [`B${line.row}`]));

const crossReferencesExist: WorkpaperCheck = ({ content, context }, params, location) => {
  const { ref_pattern } = CHECK_PARAMS.cross_references_exist.parse(params);
  const known = new Set(context.engagementIndex);
  return content.lines.flatMap((line) =>
    [...line.source.matchAll(new RegExp(ref_pattern, "gu"))]
      .filter(([reference]) => !known.has(reference))
      .map(([reference]) => at(location, [`B${line.row}`], reference)),
  );
};

/** "l.f." and "LF" are the same person. */
const initialsOf = (text: string) => text.replace(/[\s.]/g, "").toUpperCase();

const preparerSigned: WorkpaperCheck = ({ content, context }, _params, location) => {
  const { initials, date } = content.signoff.preparer;
  const cells: string[] = [];
  if (!context.staffInitials.map(initialsOf).includes(initialsOf(initials))) cells.push("B6");
  if (isBlank(date)) cells.push("C6");
  return cells.length > 0 ? [at(location, cells, cells[0] === "B6" ? initials : date)] : [];
};

/** Day first, as in the template: 08.01.2027, 8/1/2027 or 8-1-27. Undefined for other forms. */
function dayNumber(text: string): number | undefined {
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(text.trim());
  if (!match) return undefined;
  const [day, month, year] = match.slice(1).map(Number) as [number, number, number];
  return Date.UTC(year < 100 ? 2000 + year : year, month - 1, day);
}

/** Blank fields are right: they wait for the reviewer. */
const reviewerSignoffValid: WorkpaperCheck = ({ content }, params, location) => {
  const { preparer_may_not_fill } = CHECK_PARAMS.reviewer_signoff_valid.parse(params);
  const { preparer, reviewer } = content.signoff;
  if (isBlank(reviewer.initials) && isBlank(reviewer.date)) return [];
  if (isBlank(reviewer.initials)) return [at(location, ["B7"])];
  const samePerson = initialsOf(reviewer.initials) === initialsOf(preparer.initials);
  if (preparer_may_not_fill && samePerson) return [at(location, ["B7"], reviewer.initials)];
  if (isBlank(reviewer.date)) return [at(location, ["C7"])];
  const [prepared, reviewed] = [dayNumber(preparer.date), dayNumber(reviewer.date)];
  // A date written another way can't be compared, so it is given the benefit of the doubt.
  const tooEarly = prepared !== undefined && reviewed !== undefined && reviewed < prepared;
  return tooEarly ? [at(location, ["C7"], reviewer.date)] : [];
};

/** Some fonts and keyboards add an invisible character that makes ✓ an emoji. */
const symbolOf = (text: string) => text.replace(/\uFE0F/g, "").trim();

/** Every cell of column F with a tick mark in it. */
export function tickCells({ lines, totals, trial_balance }: WorkpaperContent) {
  return [...lines, totals, trial_balance].filter(({ tick }) => !isBlank(tick));
}

const tickMarksInLegend: WorkpaperCheck = ({ content }, _params, location) => {
  const legend = new Set(content.legend.map((entry) => symbolOf(entry.symbol)));
  // One cell can hold several marks, "✓ ^" or "✓^".
  const known = (mark: string) => legend.has(mark) || [...mark].every((sign) => legend.has(sign));
  return tickCells(content).flatMap(({ row, tick }) => {
    const unknown = symbolOf(tick)
      .split(/[\s,;/]+/)
      .find((mark) => mark !== "" && !known(mark));
    return unknown ? [at(location, [`F${row}`], unknown)] : [];
  });
};

const totalsFoot: WorkpaperCheck = ({ content }, params, location) => {
  const { columns, tolerance } = CHECK_PARAMS.totals_foot.parse(params);
  return columns
    .filter((column) => {
      const total = content.totals[AMOUNTS[column]];
      const sum = content.lines.reduce((all, line) => all + (line[AMOUNTS[column]] ?? 0), 0);
      return total === null || differ(total, sum, tolerance);
    })
    .map((column) => at(location, [`${column}${content.totals.row}`]));
};

const linesCrossFoot: WorkpaperCheck = ({ content }, params, location) => {
  const { tolerance } = CHECK_PARAMS.lines_cross_foot.parse(params);
  return content.lines
    .filter(({ per_client, per_audit, difference }) =>
      differ(difference ?? 0, (per_client ?? 0) - (per_audit ?? 0), tolerance),
    )
    .map((line) => at(location, [`E${line.row}`]));
};

const agreesToTrialBalance: WorkpaperCheck = ({ content }, params, location) => {
  const { total_column, tolerance } = CHECK_PARAMS.agrees_to_trial_balance.parse(params);
  const { totals, trial_balance, unreconciled } = content;
  const total = totals[AMOUNTS[total_column]];
  const totalCell = `${total_column}${totals.row}`;
  const balanceCell = `D${trial_balance.row}`;
  if (trial_balance.amount === null) return [at(location, [balanceCell])];
  if (total === null) return [at(location, [totalCell])];
  const gap = Math.abs(total - trial_balance.amount);
  // The template doesn't say which way round the difference goes, so the sign is free.
  const shown = Math.abs(unreconciled.amount ?? 0);
  if (gap <= tolerance || !differ(shown, gap, tolerance)) return [];
  return [at(location, [totalCell, balanceCell])];
};

const conclusionPresent: WorkpaperCheck = ({ content: { conclusion } }, params, location) => {
  const { min_words } = CHECK_PARAMS.conclusion_present.parse(params);
  const words = conclusion.text.split(/\s+/).filter((word) => word !== "").length;
  return words >= min_words ? [] : [at(location, [`A${conclusion.row}`], conclusion.text)];
};

export const workpaperChecks: Partial<Record<CheckFunction, WorkpaperCheck>> = {
  header_complete: headerComplete,
  lines_have_source: linesHaveSource,
  cross_references_exist: crossReferencesExist,
  preparer_signed: preparerSigned,
  reviewer_signoff_valid: reviewerSignoffValid,
  tick_marks_in_legend: tickMarksInLegend,
  totals_foot: totalsFoot,
  lines_cross_foot: linesCrossFoot,
  agrees_to_trial_balance: agreesToTrialBalance,
  conclusion_present: conclusionPresent,
};
