/**
 * Which numbers of problems a manager may read. "1 of 1" is a single mistake, so below 5
 * checks only the number of checks is told. Neither may such a number follow from others:
 * 4 of 23 in three months, with 1 of 10 and 2 of 10 in two of them, says 1 of 3 for the third.
 *
 * So months with 1 to 4 checks are put together, from the oldest on, until a group has 5 or
 * more. A period's total is told only when it has every such group completely or not at all.
 * All that is told is then made of months and groups with 5 checks or more, and so is every
 * sum and difference of it, over all periods and pages. Groups depend only on amounts, which
 * managers see, and later months never change a complete one, so nothing told is taken back.
 */
import { type Counts, MIN_OPPORTUNITIES, type Range } from "./estimate.js";
import type { Month } from "./periods.js";

type Amount = { month: Month; opportunities: number };

/** Takes all months of one junior and skill, not only those of a period. */
export function tellablePeriods(months: readonly Amount[]) {
  const groups: Month[][] = [];
  let open: Month[] = [];
  let checks = 0;
  const small = months
    .filter((one) => one.opportunities > 0 && one.opportunities < MIN_OPPORTUNITIES)
    .sort((a, b) => (a.month < b.month ? -1 : 1));
  for (const { month, opportunities } of small) {
    open.push(month);
    checks += opportunities;
    if (checks < MIN_OPPORTUNITIES) continue;
    groups.push(open);
    [open, checks] = [[], 0];
  }
  return ({ from, to }: { from: Month; to: Month }): boolean => {
    const isIn = (month: Month) => month >= from && month <= to;
    const total = months.reduce(
      (sum, one) => sum + (isIn(one.month) ? one.opportunities : 0),
      0,
    );
    return (
      total >= MIN_OPPORTUNITIES &&
      !open.some(isIn) &&
      groups.every((group) => group.every(isIn) || !group.some(isIn))
    );
  };
}

type Numbers = Counts & { rate: number | null; range: Range | null };
/** `problems` is null when it isn't told. Then neither are the rate and range, which say it. */
export type Told<T extends Numbers> = Omit<T, "problems"> & { problems: number | null };

export const tellNumbers = <T extends Numbers>(numbers: T, isTold: boolean): Told<T> =>
  isTold ? numbers : { ...numbers, problems: null, rate: null, range: null };
