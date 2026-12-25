/**
 * Help that fades (M6.7, docs/design/fading.md): how much the first answer after a check shows
 * about a skill. For the junior only, and never part of a number.
 *
 * Giving less help needs certainty; giving more needs only a sign. A mistake in one direction
 * leaves someone alone with a problem, in the other it shows a mark that wasn't needed.
 */
import { type Counts, countIn, type DayCounts, MIN_OPPORTUNITIES, rangeOf } from "./estimate.js";
import { type Days, lastDays } from "./periods.js";

/** 1: problems are marked. 2: only how many there are. 3: nothing until submit. */
export type HelpStep = 1 | 2 | 3;
export type Help = Counts & { step: HelpStep };

/** What each step needs. Guesses, on the careful side: docs/design/fading.md. */
const NEEDS = {
  /** `highest`: the most that the upper end of the likely range may be, and the recent rate. */
  2: { highest: 0.2, opportunities: 20, weeks: 4 },
  /** 10% is where the band "Strong" ends. */
  3: { highest: 0.1, opportunities: 40, weeks: 8 },
} as const;
const RECENT_DAYS = 30;

/** From the junior's first drafts for one skill. `window` is that of the live numbers. */
export function helpStep(days: readonly DayCounts[], window: Days): Help {
  const counts = countIn(days, window);
  const recent = countIn(days, lastDays(new Date(window.to), RECENT_DAYS));
  const range = rangeOf(counts);
  const weeks = weeksWithEvidence(days, window);
  const isReached = (step: 2 | 3) => {
    const needs = NEEDS[step];
    return (
      range !== null &&
      range.high <= needs.highest &&
      counts.opportunities >= needs.opportunities &&
      weeks >= needs.weeks &&
      recent.opportunities >= MIN_OPPORTUNITIES &&
      recent.problems <= needs.highest * recent.opportunities
    );
  };
  return { step: isReached(3) ? 3 : isReached(2) ? 2 : 1, ...counts };
}

/** In how many of the weeks, counted back from the last day, the skill was checked. */
function weeksWithEvidence(days: readonly DayCounts[], { from, to }: Days): number {
  const weeks = new Set<number>();
  for (const { day, opportunities } of days) {
    if (day < from || day > to || opportunities === 0) continue;
    weeks.add(Math.floor((Date.parse(to) - Date.parse(day)) / (7 * 24 * 60 * 60 * 1000)));
  }
  return weeks.size;
}
