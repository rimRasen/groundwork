/**
 * What a readiness report may say about a skill (M7.4, D-016): fixed rules over the frozen
 * months of the period. Every statement carries the counts behind it, and what the evidence
 * can't show isn't a statement. There is no total over skills, and no order of them.
 */
import {
  type Counts,
  compare,
  labelOf,
  type Period,
  type Range,
  rangeOf,
  rateOf,
  type SkillLabel,
} from "./estimate.js";
import type { Month } from "./periods.js";

/** A strength rests on at least this many checks: 0 of 7 could still be 28%. */
const ENOUGH_FOR_STRENGTH = 20;

export type MonthCounts = Counts & { month: Month };
/** A clear change from the first to the second half of the period. */
export type Change = { label: "improving" | "slipping"; before: Period; now: Period };
export type Readiness = Counts & {
  rate: number | null;
  range: Range | null;
  label: SkillLabel;
  /** `level`: the whole period. `change`: where it went within the period. */
  reason: "level" | "change";
  change: Change | null;
};
export type ReadinessList = "strengths" | "needsSupport";

const sum = (months: readonly Counts[]): Counts => ({
  opportunities: months.reduce((total, one) => total + one.opportunities, 0),
  problems: months.reduce((total, one) => total + one.problems, 0),
});

/** The later half has the fewer months when they can't be divided equally. */
function changeIn(months: readonly MonthCounts[]): Change | null {
  const middle = Math.ceil(months.length / 2);
  const period = (part: readonly MonthCounts[]): Period | null => {
    const [first, last, counts] = [part[0], part.at(-1), sum(part)];
    const rate = rateOf(counts);
    return first && last && rate !== null
      ? { from: first.month, to: last.month, ...counts, rate }
      : null;
  };
  const before = period(months.slice(0, middle));
  const now = period(months.slice(middle));
  if (!before || !now) return null;
  const label = compare(before, now);
  return label === "improving" || label === "slipping" ? { label, before, now } : null;
}

const CAN_BE_STRONG: SkillLabel[] = ["strong", "strong_or_developing", "early_signal"];
const CAN_NEED_WORK: SkillLabel[] = ["needs_work", "developing_or_needs_work", "early_signal"];

/**
 * The list a skill belongs in, or none. A clear change comes first, because the later months
 * say more about today than the average does, but only when they are clearly good (or not).
 * Otherwise the whole period decides: "needs work" only when the whole likely range is.
 */
export function readinessOf(unordered: readonly MonthCounts[]): {
  list: ReadinessList | null;
  statement: Readiness;
} {
  const months = [...unordered].sort((a, b) => (a.month < b.month ? -1 : 1));
  const counts = sum(months);
  const change = changeIn(months);
  const [rate, label] = [rateOf(counts), labelOf(counts)];
  const answer = (list: ReadinessList | null, reason: Readiness["reason"] = "level") => ({
    list,
    statement: { ...counts, rate, range: rangeOf(counts), label, reason, change },
  });

  const later = change && labelOf(change.now);
  if (change?.label === "improving" && later && !CAN_NEED_WORK.includes(later)) {
    return answer("strengths", "change");
  }
  if (change?.label === "slipping" && later && !CAN_BE_STRONG.includes(later)) {
    return answer("needsSupport", "change");
  }
  if (label === "needs_work") return answer("needsSupport");
  const isStrong =
    counts.opportunities >= ENOUGH_FOR_STRENGTH &&
    counts.problems * 10 <= counts.opportunities &&
    !CAN_NEED_WORK.includes(label);
  return answer(isStrong && change?.label !== "slipping" ? "strengths" : null);
}

/** The later months as a reader gets them (D-033). */
export type LaterMonths = Period & { range: Range | null; label: SkillLabel };
export type ToldChange = {
  label: Change["label"];
  before: Period | null;
  now: LaterMonths | null;
};

/**
 * A change as it may be told: a half is left out when its number of problems is. The later
 * months come with the label that put the skill in its list, because the one of the whole
 * period can say the opposite. The label and range follow from the numbers beside them, and go
 * with them: a label without its numbers would narrow down how a small month went.
 */
export function tellChange(
  { label, before, now }: Change,
  isTold: (period: Period) => boolean,
): ToldChange {
  return {
    label,
    before: isTold(before) ? before : null,
    now: isTold(now) ? { ...now, range: rangeOf(now), label: labelOf(now) } : null,
  };
}
