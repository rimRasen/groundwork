/** Deterministic workpaper checks. Problems point at cells, which `placesOf` knows. */
import type { CheckFunction, Location } from "../playbook/index.js";
import { CHECK_PARAMS } from "../playbook/params.js";
import { placesOf } from "../work/places.js";
import type { WorkpaperContent } from "../work/workpaper.js";
import type { Problem, WorkpaperCheck, WorkpaperContext } from "./types.js";

/** The quote is left out when the cell is empty: there is nothing to quote. A part without a cell
 * isn't on the sheet, so there is nothing to mark. */
const at = (
  location: Location,
  cells: string | undefined | (string | undefined)[],
  quote?: string,
): Problem => {
  const known = [cells].flat().filter((cell) => cell !== undefined);
  return {
    location,
    ...(known.length > 0 ? { span: { cells: known } } : {}),
    ...(quote ? { quote } : {}),
  };
};
const isBlank = (text: string) => text.trim() === "";
const differ = (a: number, b: number, tolerance: number) => Math.abs(a - b) > tolerance;

const headerComplete: WorkpaperCheck = ({ content }, params, location) => {
  const { has, cell } = placesOf(content);
  return CHECK_PARAMS.header_complete
    .parse(params)
    .fields.filter((field) => has(field) && isBlank(content.header[field]))
    .map((field) => at(location, cell(field)));
};

const linesHaveSource: WorkpaperCheck = ({ content }, _params, location) => {
  const { cell } = placesOf(content);
  return content.lines
    .filter((line) => isBlank(line.source))
    .map((line) => at(location, cell("lines.source", line.row)));
};

const crossReferencesExist: WorkpaperCheck = ({ content, context }, params, location) => {
  const { ref_pattern } = CHECK_PARAMS.cross_references_exist.parse(params);
  const known = new Set(context.engagementIndex);
  const { cell } = placesOf(content);
  return content.lines.flatMap((line) =>
    [...line.source.matchAll(new RegExp(ref_pattern, "gu"))]
      .filter(([reference]) => !known.has(reference))
      .map(([reference]) => at(location, cell("lines.source", line.row), reference)),
  );
};

/** "l.f." and "LF" are the same person. */
const initialsOf = (text: string) => text.replace(/[\s.]/g, "").toUpperCase();

const preparerSigned: WorkpaperCheck = ({ content, context }, _params, location) => {
  const { initials, date } = content.signoff.preparer;
  const { cell } = placesOf(content);
  const isKnown = context.staffInitials.map(initialsOf).includes(initialsOf(initials));
  if (isKnown && !isBlank(date)) return [];
  const cells = [
    ...(isKnown ? [] : [cell("preparer.initials")]),
    ...(isBlank(date) ? [cell("preparer.date")] : []),
  ];
  return [at(location, cells, isKnown ? date : initials)];
};

/** Day first, as in the template: 08.01.2027, 8/1/2027 or 8-1-27. Undefined for other forms. */
function dayNumber(text: string): number | undefined {
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(text.trim());
  if (!match) return undefined;
  const [day, month, year] = match.slice(1).map(Number) as [number, number, number];
  return Date.UTC(year < 100 ? 2000 + year : year, month - 1, day);
}

/** Which day a date is, as it was understood when the sheet was read. */
function dayOf({ layout, signoff }: WorkpaperContent, who: "preparer" | "reviewer") {
  if (!layout) return dayNumber(signoff[who].date);
  const day = layout.days[who];
  return day === undefined ? undefined : Date.parse(day);
}

/** Blank fields are right: they wait for the reviewer. */
const reviewerSignoffValid: WorkpaperCheck = ({ content }, params, location) => {
  const { preparer_may_not_fill } = CHECK_PARAMS.reviewer_signoff_valid.parse(params);
  const { preparer, reviewer } = content.signoff;
  if (isBlank(reviewer.initials) && isBlank(reviewer.date)) return [];
  const { cell } = placesOf(content);
  const [initials, date] = [cell("reviewer.initials"), cell("reviewer.date")];
  if (isBlank(reviewer.initials)) return [at(location, initials)];
  const samePerson = initialsOf(reviewer.initials) === initialsOf(preparer.initials);
  if (preparer_may_not_fill && samePerson) return [at(location, initials, reviewer.initials)];
  if (isBlank(reviewer.date)) return [at(location, date)];
  const [prepared, reviewed] = [dayOf(content, "preparer"), dayOf(content, "reviewer")];
  // A date written another way can't be compared, so it is given the benefit of the doubt.
  const tooEarly = prepared !== undefined && reviewed !== undefined && reviewed < prepared;
  return tooEarly ? [at(location, date, reviewer.date)] : [];
};

/** Some fonts and keyboards add an invisible character that makes ✓ an emoji. */
const symbolOf = (text: string) => text.replace(/\uFE0F/g, "").trim();

/** Every cell with a tick mark in it. */
export function tickCells(content: WorkpaperContent) {
  const { cell } = placesOf(content);
  const { lines, totals, trial_balance } = content;
  return [
    ...lines.map(({ row, tick }) => ({ tick, cell: cell("lines.tick", row) })),
    { tick: totals.tick, cell: cell("totals.tick") },
    { tick: trial_balance.tick, cell: cell("trial_balance.tick") },
  ].filter(({ tick }) => !isBlank(tick));
}

const marksIn = (tick: string) => symbolOf(tick).split(/[\s,;/]+/);

const tickMarksInLegend: WorkpaperCheck = ({ content, context }, _params, location) => {
  // A mark of the firm's own list needs no entry on the sheet.
  const explained = [...content.legend, ...(context.firm?.marks?.known ?? [])];
  const legend = new Set(explained.map((entry) => symbolOf(entry.symbol)));
  // One cell can hold several marks, "✓ ^" or "✓^".
  const known = (mark: string) => legend.has(mark) || [...mark].every((sign) => legend.has(sign));
  return tickCells(content).flatMap(({ cell, tick }) => {
    const unknown = marksIn(tick).find((mark) => mark !== "" && !known(mark));
    return unknown ? [at(location, cell, unknown)] : [];
  });
};

/** Whether this cell has a mark that stands for an exception. */
export function marksException(tick: string, firm: WorkpaperContext["firm"]): boolean {
  if (!firm?.marks) return /\bX\b/i.test(tick);
  const exceptions = new Set(firm.marks.exceptions.map(symbolOf));
  return marksIn(tick).some((mark) => exceptions.has(mark));
}

const totalsFoot: WorkpaperCheck = ({ content }, params, location) => {
  const { amounts, tolerance } = CHECK_PARAMS.totals_foot.parse(params);
  const { has, cell } = placesOf(content);
  return amounts
    .filter((amount) => {
      if (!has(amount)) return false;
      const total = content.totals[amount];
      const sum = content.lines.reduce((all, line) => all + (line[amount] ?? 0), 0);
      return total === null || differ(total, sum, tolerance);
    })
    .map((amount) => at(location, cell(`totals.${amount}`)));
};

const linesCrossFoot: WorkpaperCheck = ({ content }, params, location) => {
  const { tolerance } = CHECK_PARAMS.lines_cross_foot.parse(params);
  const { cell } = placesOf(content);
  const sign = content.layout?.difference_is === "per_audit - per_client" ? -1 : 1;
  return content.lines
    .filter(({ per_client, per_audit, difference }) =>
      differ(difference ?? 0, sign * ((per_client ?? 0) - (per_audit ?? 0)), tolerance),
    )
    .map((line) => at(location, cell("lines.difference", line.row)));
};

const agreesToTrialBalance: WorkpaperCheck = ({ content }, params, location) => {
  const { total: compared, tolerance } = CHECK_PARAMS.agrees_to_trial_balance.parse(params);
  const { totals, trial_balance, unreconciled } = content;
  const total = totals[compared];
  const { cell } = placesOf(content);
  const totalCell = cell(`totals.${compared}`);
  // Where nothing is filled in, the amount belongs below the total it is compared with.
  const balanceCell = cell("trial_balance.amount") ?? cell(`trial_balance.${compared}`);
  if (trial_balance.amount === null) return [at(location, balanceCell)];
  if (total === null) return [at(location, totalCell)];
  const gap = Math.abs(total - trial_balance.amount);
  // The template doesn't say which way round the difference goes, so the sign is free.
  const shown = Math.abs(unreconciled.amount ?? 0);
  if (gap <= tolerance || !differ(shown, gap, tolerance)) return [];
  return [at(location, [totalCell, balanceCell])];
};

const conclusionPresent: WorkpaperCheck = ({ content }, params, location) => {
  const { conclusion } = content;
  const { min_words } = CHECK_PARAMS.conclusion_present.parse(params);
  const words = conclusion.text.split(/\s+/).filter((word) => word !== "").length;
  if (words >= min_words) return [];
  return [at(location, placesOf(content).cell("conclusion"), conclusion.text)];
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
