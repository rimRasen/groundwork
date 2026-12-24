/**
 * The skill estimate (docs/design/skill-model.md, D-012 and D-018): from counts of first
 * drafts to a rate, its likely range, a label and a trend. Nothing here is rounded, and
 * whatever can be decided with whole numbers is, so that 40% to 50% is exactly 10 points.
 */
import { addMonths, type Day, type Days, type Month, wholeMonths } from "./periods.js";

/** Below this many opportunities there is no rate, range, band or trend. */
export const MIN_OPPORTUNITIES = 5;
/** With fewer in either month, longer periods are compared. */
const ENOUGH_FOR_MONTHS = 20;
/** How many months the longer comparison covers, and how many are listed. */
const MONTHS = 6;
/** The likely range of a rate is a 90% range. */
const Z_RATE = 1.645;
/** A trend has to be more certain: 95%, or an unchanged junior gets one too often (D-018). */
const Z_CHANGE = 1.96;

/** How often rules applied to first drafts, and how often those had a problem. */
export type Counts = { opportunities: number; problems: number };
export type Range = { low: number; high: number };
export type SkillLabel =
  | "strong"
  | "strong_or_developing"
  | "developing"
  | "developing_or_needs_work"
  | "needs_work"
  | "early_signal"
  | "not_enough_evidence";
export type TrendLabel = "improving" | "slipping" | "no_clear_change" | "not_enough_evidence";
/** From the first to the last month, both included. */
export type Period = Counts & { from: Month; to: Month; rate: number };
/** A period is null when it has too few opportunities for a rate. */
export type Trend = { label: TrendLabel; now: Period | null; before: Period | null };
export type MonthNumbers = Counts & { month: Month; rate: number | null; range: Range | null };
export type SkillNumbers = Counts & {
  rate: number | null;
  range: Range | null;
  label: SkillLabel;
  trend: Trend;
  months: MonthNumbers[];
};

export const rateOf = ({ opportunities, problems }: Counts): number | null =>
  opportunities < MIN_OPPORTUNITIES ? null : problems / opportunities;

/** The Wilson score interval; `z` is how certain it is. */
function wilson({ opportunities: n, problems }: Counts, z: number): Range {
  const rate = problems / n;
  const scale = 1 + z ** 2 / n;
  const centre = (rate + z ** 2 / (2 * n)) / scale;
  const half = (z * Math.sqrt((rate * (1 - rate)) / n + z ** 2 / (4 * n ** 2))) / scale;
  // With no problems the lower end is exactly 0, and with only problems the upper end is 1.
  return {
    low: problems === 0 ? 0 : centre - half,
    high: problems === n ? 1 : centre + half,
  };
}

/** The likely range of a share of 1 or more, however few they are. */
export const likelyRange = (counts: Counts): Range => wilson(counts, Z_RATE);

export const rangeOf = (counts: Counts): Range | null =>
  counts.opportunities < MIN_OPPORTUNITIES ? null : likelyRange(counts);

/** The one or two neighbouring bands the likely range touches (D-018). */
export function labelOf(counts: Counts): SkillLabel {
  const range = rangeOf(counts);
  if (!range) return "not_enough_evidence";
  const strong = range.low <= 0.1;
  const needsWork = range.high > 0.3;
  if (strong && needsWork) return "early_signal";
  if (strong) return range.high > 0.1 ? "strong_or_developing" : "strong";
  if (needsWork) return range.low <= 0.3 ? "developing_or_needs_work" : "needs_work";
  return "developing";
}

/** The 95% range of the change of a rate: Newcombe's method. */
export function changeRange(before: Counts, now: Counts): Range {
  const b = before.problems / before.opportunities;
  const a = now.problems / now.opportunities;
  const ofB = wilson(before, Z_CHANGE);
  const ofA = wilson(now, Z_CHANGE);
  return {
    low: a - b - Math.hypot(a - ofA.low, ofB.high - b),
    high: a - b + Math.hypot(ofA.high - a, b - ofB.low),
  };
}

/** Whether a rate really changed: by 10 points or more, and by more than chance explains. */
export function compare(before: Counts, now: Counts): TrendLabel {
  if (Math.min(before.opportunities, now.opportunities) < MIN_OPPORTUNITIES) {
    return "not_enough_evidence";
  }
  // The change as a fraction, without dividing: 0.5 - 0.4 is less than 0.1 to a computer.
  const change = now.problems * before.opportunities - before.problems * now.opportunities;
  const whole = before.opportunities * now.opportunities;
  if (Math.abs(change) * 10 < whole) return "no_clear_change";
  const range = changeRange(before, now);
  if (range.high < 0) return "improving";
  return range.low > 0 ? "slipping" : "no_clear_change";
}

export type DayCounts = Counts & { day: Day };

function countIn(days: readonly DayCounts[], { from, to }: Days): Counts {
  const total = { opportunities: 0, problems: 0 };
  for (const { day, opportunities, problems } of days) {
    if (day < from || day > to) continue;
    total.opportunities += opportunities;
    total.problems += problems;
  }
  return total;
}

/**
 * Compares a month with the one before, or, when either is thin, three months with the three
 * before. That needs six months of history: `since` is the month of the junior's first
 * evidence for any skill. The choice looks at amounts only, never at problems.
 */
function trendOf(days: readonly DayCounts[], month: Month, since: Month | null): Trend {
  const period = (from: Month, to: Month) => ({
    from,
    to,
    ...countIn(days, wholeMonths(from, to)),
  });
  const back = (by: number) => addMonths(month, -by);
  let now = period(month, month);
  let before = period(back(1), back(1));
  const isThin = Math.min(now.opportunities, before.opportunities) < ENOUGH_FOR_MONTHS;
  if (isThin && since !== null && since <= back(MONTHS - 1)) {
    now = period(back(2), month);
    before = period(back(5), back(3));
  }
  const withRate = (one: typeof now): Period | null => {
    const rate = rateOf(one);
    return rate === null ? null : { ...one, rate };
  };
  return { label: compare(before, now), now: withRate(now), before: withRate(before) };
}

/**
 * One junior's numbers for one skill. `month` is the finished month the trend is about: the
 * window itself for a month, the last finished one for the live view.
 */
export function estimate(
  days: readonly DayCounts[],
  window: Days,
  month: Month,
  since: Month | null,
): SkillNumbers {
  const numbers = (counts: Counts) => ({
    ...counts,
    rate: rateOf(counts),
    range: rangeOf(counts),
  });
  const counts = countIn(days, window);
  return {
    ...numbers(counts),
    label: labelOf(counts),
    trend: trendOf(days, month, since),
    months: Array.from({ length: MONTHS }, (_, i) => {
      const one = addMonths(month, i + 1 - MONTHS);
      return { month: one, ...numbers(countIn(days, wholeMonths(one))) };
    }),
  };
}

const FIXED = ["fixed_after_flag", "fixed_after_question", "fixed_after_pointer"];
const SHOWN = ["revealed", "short_on_time"];
export type Independence = { fixedYourself: number; closed: number };

/**
 * How many coached problems the junior fixed without being shown the answer, of those that
 * ended one way or the other. A problem that was submitted as it was (`overridden`) or
 * disputed says nothing about that. For the junior only, never for a manager.
 */
export function independenceOf(
  outcomes: readonly { outcome: string; count: number }[],
): Independence {
  const total = (wanted: string[]) =>
    outcomes.reduce((sum, { outcome, count }) => sum + (wanted.includes(outcome) ? count : 0), 0);
  const fixedYourself = total(FIXED);
  return { fixedYourself, closed: fixedYourself + total(SHOWN) };
}

/** A junior counts from this many opportunities for the rule. */
const MIN_PER_JUNIOR = 3;
/** With fewer juniors, the answer would say something about a person. */
const MIN_JUNIORS = 3;

/**
 * Whether a rule is hard for everyone: at least half of the juniors with enough
 * opportunities had a problem more than half of the time. Takes one entry per junior and
 * answers only how many of them had enough; null when it isn't hard, or can't be said.
 */
export function hardForEveryone(juniors: readonly Counts[]): { juniors: number } | null {
  const enough = juniors.filter((one) => one.opportunities >= MIN_PER_JUNIOR);
  const struggling = enough.filter((one) => one.problems * 2 > one.opportunities);
  if (enough.length < MIN_JUNIORS || struggling.length * 2 < enough.length) return null;
  return { juniors: enough.length };
}
