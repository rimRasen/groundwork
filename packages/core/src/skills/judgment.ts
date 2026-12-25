/**
 * How a junior judges AI drafts (M15.3, docs/design/judgment.md): the problems they caught,
 * their false alarms, and whether being sure meant being right. From reviews of drafts whose
 * problems are known; whoever calls this passes only the first finished review of each draft.
 * For the junior only, and never mixed with the numbers about their own work.
 */
import { type Counts, compare, type Range, rangeOf, rateOf } from "./estimate.js";

/** A place the junior marked. It is right if a planted problem is there. */
export type ReviewMark = {
  certainty: "not_sure" | "fairly_sure" | "very_sure";
  right: boolean;
};
export type ReviewedDraft = {
  /** Empty for a draft with nothing wrong. */
  planted: { rule: string; caught: boolean }[];
  marks: ReviewMark[];
};

/** `count` of `of`. Below 5 there is no rate and no range, as for a skill. */
export type Share = { count: number; of: number; rate: number | null; range: Range | null };

/** Whether very sure marks are right more often than the others. Null below 5 of either. */
export type SureIsRight = "more_often" | "less_often" | "no_clear_difference" | null;

export type JudgmentNumbers = {
  drafts: number;
  /** Problems caught, of the planted ones. */
  found: Share;
  /** Of the drafts, those with at least one mark where no problem was planted. */
  falseAlarms: Share;
  /**
   * Whether the share of problems caught is clearly higher than the share of false alarms.
   * Marking everything, nothing, or at random doesn't reach that: with more marks both go up,
   * and false alarms faster. Null while either has no rate.
   */
  tellsApart: boolean | null;
  certainty: { sure: Share; lessSure: Share; sureIsRight: SureIsRight };
};

const asCounts = ({ count, of }: Pick<Share, "count" | "of">): Counts => ({
  problems: count,
  opportunities: of,
});
function shareOf<T>(all: readonly T[], is: (one: T) => boolean): Share {
  const share = { count: all.filter(is).length, of: all.length };
  return { ...share, rate: rateOf(asCounts(share)), range: rangeOf(asCounts(share)) };
}

/** As certain as a trend: 10 points or more, and 95%. */
function difference(one: Share, other: Share): SureIsRight {
  // `compare` speaks of problems, where more is worse.
  switch (compare(asCounts(other), asCounts(one))) {
    case "slipping":
      return "more_often";
    case "improving":
      return "less_often";
    case "no_clear_change":
      return "no_clear_difference";
    case "not_enough_evidence":
      return null;
  }
}

export function judgmentOf(reviews: readonly ReviewedDraft[]): JudgmentNumbers {
  const planted = reviews.flatMap((review) => review.planted);
  const marks = reviews.flatMap((review) => review.marks);
  const found = shareOf(planted, (problem) => problem.caught);
  const falseAlarms = shareOf(reviews, (review) => review.marks.some(({ right }) => !right));
  const apart = difference(found, falseAlarms);
  const isSure = ({ certainty }: ReviewMark) => certainty === "very_sure";
  const isRight = ({ right }: ReviewMark) => right;
  const sure = shareOf(marks.filter(isSure), isRight);
  const lessSure = shareOf(
    marks.filter((mark) => !isSure(mark)),
    isRight,
  );
  return {
    drafts: reviews.length,
    found,
    falseAlarms,
    tellsApart: apart && apart === "more_often",
    certainty: { sure, lessSure, sureIsRight: difference(sure, lessSure) },
  };
}

/** How many rules the junior follows in their own work, and the planted problems against
 * those: how many they caught. */
export type Spotting = Share & { rules: number };

/**
 * Who can do it but not spot it? `writing` has the junior's own first drafts by rule. A rule
 * takes part when they follow it: 5 checks or more, with a problem in at most 10% of them, as
 * in the band "Strong". The planted problems are added up over these rules, because a single
 * rule is planted in one or two drafts only. Null below 5 of them.
 */
export function spottingOf(
  reviews: readonly ReviewedDraft[],
  writing: ReadonlyMap<string, Counts>,
): Spotting | null {
  const isFollowed = (rule: string) => {
    const own = writing.get(rule);
    return own !== undefined && rateOf(own) !== null && own.problems * 10 <= own.opportunities;
  };
  const planted = reviews
    .flatMap((review) => review.planted)
    .filter(({ rule }) => isFollowed(rule));
  const share = shareOf(planted, ({ caught }) => caught);
  if (share.rate === null) return null;
  return { rules: new Set(planted.map(({ rule }) => rule)).size, ...share };
}
