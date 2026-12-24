/**
 * What each number says, in words (docs/design/skill-model.md, "What each number says").
 * The same for juniors and managers. This is the only place that rounds a number, and only
 * to show it: labels and trends come from the API.
 */

import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import type { api } from "../../api";
import { monthName } from "../../dates";

export type Progress = InferResponseType<typeof api.me.progress.$get>;
export type Estimate = Progress["skills"][number];
export type Month = Estimate["months"][number];
type Period = NonNullable<Estimate["trend"]["before"]>;

const percent = (fraction: number) => Math.round(fraction * 100);
/** From the counts: 29 of 200 is 14.5%, but 0.145 * 100 is a little less. */
const rateOf = ({ problems, opportunities }: { problems: number; opportunities: number }) =>
  Math.round((problems * 100) / opportunities);

/** "October", or "June to August". A period is at most half a year back, so without a year. */
const monthsOf = (t: TFunction, { from, to }: Period) =>
  from === to
    ? monthName(from)
    : t("progress.months", { from: monthName(from), to: monthName(to) });

/** The numbers of a skill or of one month without their names, where those are beside them. */
export function sayNumbers(
  t: TFunction,
  numbers: Pick<Estimate, "opportunities" | "problems" | "range">,
) {
  const { opportunities, problems, range } = numbers;
  if (!range) return t("progress.short.tooFew", { count: opportunities });
  return t("progress.short.rate", {
    ...{ problems, opportunities, rate: rateOf(numbers) },
    ...{ low: percent(range.low), high: percent(range.high) },
  });
}

function trendSentence(t: TFunction, { label, before, now }: Estimate["trend"]) {
  if ((label === "improving" || label === "slipping") && before && now) {
    return t(`progress.trend.${label}`, { rate: rateOf(before), period: monthsOf(t, before) });
  }
  return t(label === "not_enough_evidence" ? "progress.trend.unknown" : "progress.trend.unclear");
}

/** What a skill's estimate says. Without a rate there is only one sentence to say. */
export function explainEstimate(t: TFunction, estimate: Estimate) {
  const { label, range, opportunities, problems, skill, trend } = estimate;
  const name = t(`progress.label.${label}`);
  if (label === "not_enough_evidence" || !range) {
    return { label: name, sentences: [t("progress.tooFew", { count: opportunities })] };
  }
  const rate = t("progress.rate", {
    ...{ problems, opportunities, skill: skill.name, rate: rateOf(estimate) },
    ...{ low: percent(range.low), high: percent(range.high) },
  });
  const isPair = label === "strong_or_developing" || label === "developing_or_needs_work";
  return {
    label: name,
    sentences: [
      rate,
      ...(isPair ? [t("progress.twoBands", { label: name })] : []),
      ...(label === "early_signal" ? [t("progress.noBand", { label: name })] : []),
      trendSentence(t, trend),
      t("progress.measured"),
    ],
  };
}

/** For the junior only. Null while there is nothing to say. */
export const explainCoaching = (t: TFunction, { fixedYourself, closed }: Progress["coaching"]) =>
  closed === 0 ? null : t("progress.coaching", { fixed: fixedYourself, count: closed });
