/**
 * Until M17.5 the settings of some checks named the columns of our own sheet: C, D and E. Now
 * they name parts of a workpaper, which every firm's sheet can have in another place (D-038).
 * Rule versions stored before keep their letters, so they are translated whenever they are read.
 */
import type { Rule } from "./schema.js";
import type { CheckFunction } from "./vocabulary.js";

type Params = Record<string, unknown>;

const PART_OF_COLUMN: Record<string, string> = {
  C: "per_client",
  D: "per_audit",
  E: "difference",
};
const partOf = (column: unknown) =>
  typeof column === "string" ? (PART_OF_COLUMN[column] ?? column) : column;

/** Settings that could only ever have this value, so they said nothing. */
const SAID_NOTHING: Partial<Record<CheckFunction, Params>> = {
  lines_have_source: { column: "B" },
  tick_marks_in_legend: { column: "F" },
  lines_cross_foot: { client: "C", audit: "D", difference: "E" },
};

/** Anything that isn't an old setting is left as it is, for the check's schema to judge. */
function translate(name: CheckFunction, params: Params): Params {
  if (name === "totals_foot" && "columns" in params && !("amounts" in params)) {
    const { columns, ...rest } = params;
    return { amounts: Array.isArray(columns) ? columns.map(partOf) : columns, ...rest };
  }
  if (name === "agrees_to_trial_balance" && "total_column" in params && !("total" in params)) {
    const { total_column, ...rest } = params;
    return { total: partOf(total_column), ...rest };
  }
  const old = SAID_NOTHING[name];
  if (!old) return params;
  return Object.fromEntries(Object.entries(params).filter(([key, value]) => old[key] !== value));
}

/** The same rule, with settings that name parts. */
export function withPartNames<R extends Partial<Pick<Rule, "check">>>(rule: R): R {
  const { check } = rule;
  // What is stored was never checked again, so reading it must not fail on a missing part.
  if (check?.type !== "deterministic") return rule;
  return { ...rule, check: { ...check, params: translate(check.function, check.params) } };
}
