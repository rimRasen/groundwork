/**
 * What each number says, in words (docs/design/skill-model.md, "What each number says").
 * The same for juniors and managers. This is the only place that rounds a number, and only
 * to show it: labels and trends come from the API.
 */

import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import type { api } from "../../api";
import { monthName, utcDay } from "../../dates";

export type Progress = InferResponseType<typeof api.me.progress.$get>;
/** As managers get it, where some numbers of problems are left out. The junior's own has all. */
export type Estimate = InferResponseType<
  (typeof api.me)["manager-view"]["$get"],
  200
>["skills"][number];
export type LastingRule = InferResponseType<typeof api.me.lasting.$get>["lasting"][number];
export type Judgment = InferResponseType<typeof api.me.judgment.$get>;
export type Month = Estimate["months"][number];
type Period = NonNullable<Estimate["trend"]["before"]>;

/** From this many checks on there is a rate (`MIN_OPPORTUNITIES` in packages/core). */
const FOR_A_RATE = 5;
const percent = (fraction: number) => Math.round(fraction * 100);
/** From the counts: 29 of 200 is 14.5%, but 0.145 * 100 is a little less. */
export const rateOf = ({ problems, opportunities }: { problems: number; opportunities: number }) =>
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
  // Enough checks, but with the number of problems a month of fewer than 5 could be calculated.
  if (problems === null && opportunities >= FOR_A_RATE) {
    return t("progress.short.leftOut", { count: opportunities });
  }
  if (!range || problems === null) return t("progress.short.tooFew", { count: opportunities });
  return t("progress.short.rate", {
    ...{ problems, opportunities, rate: rateOf({ problems, opportunities }) },
    ...{ low: percent(range.low), high: percent(range.high) },
  });
}

/** How often a rule is known to have been wrong, for admins (M8.3). `findings` is null when it
 * is held back, because it would be about too few people. */
export function sayFalseAlarms(
  t: TFunction,
  rule: {
    findings: number | null;
    upheld: number;
    falseAlarms: { range: { low: number; high: number } } | null;
  },
) {
  const { findings, upheld, falseAlarms } = rule;
  if (findings === null) return t("playbook.health.rate.heldBack");
  if (!falseAlarms) return t("playbook.health.rate.tooFew", { count: findings, upheld });
  const { low, high } = falseAlarms.range;
  return t("playbook.health.rate.known", {
    ...{ upheld, findings, rate: rateOf({ problems: upheld, opportunities: findings }) },
    ...{ low: percent(low), high: percent(high) },
  });
}

/**
 * The same for one month of a list. `recorded` has the months whose numbers were frozen: a
 * month outside it isn't a month without checks. The live page has no such list.
 */
export const sayMonth = (t: TFunction, month: Month, recorded?: readonly string[]) =>
  recorded && !recorded.includes(month.month)
    ? t("progress.short.notRecorded")
    : sayNumbers(t, month);

/** Whether a trend was named without the two periods it compares (`skillsIn`, `toldEstimate`). */
export const isWithoutPeriods = ({ label, before, now }: Estimate["trend"]) =>
  (label === "improving" || label === "slipping") && !(before && now);

export function trendSentence(t: TFunction, trend: Estimate["trend"]) {
  const { label, before } = trend;
  if (isWithoutPeriods(trend)) {
    return t("progress.trend.recorded", { label: t(`progress.trendLabel.${label}`) });
  }
  if ((label === "improving" || label === "slipping") && before) {
    return t(`progress.trend.${label}`, { rate: rateOf(before), period: monthsOf(t, before) });
  }
  return t(label === "not_enough_evidence" ? "progress.trend.unknown" : "progress.trend.unclear");
}

/** What a skill's estimate says. Without a rate there is only one sentence to say. */
export function explainEstimate(t: TFunction, estimate: Estimate) {
  const { label, range, opportunities, problems, skill, trend } = estimate;
  const name = t(`progress.label.${label}`);
  if (label === "not_enough_evidence" || !range || problems === null) {
    return { label: name, sentences: [t("progress.tooFew", { count: opportunities })] };
  }
  const rate = t("progress.rate", {
    ...{ problems, opportunities, skill: skill.name, rate: rateOf({ problems, opportunities }) },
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

/**
 * What a skill's numbers say about a month that is over. Its few checks aren't "so far", and
 * its trend can rest on three months, so it may be known although the month has no rate.
 */
export function explainFinishedMonth(t: TFunction, estimate: Estimate) {
  if (estimate.range) return explainEstimate(t, estimate);
  const { label, trend } = estimate;
  return {
    label: t(`progress.label.${label}`),
    sentences: [
      sayNumbers(t, estimate),
      ...(trend.label === "not_enough_evidence" ? [] : [trendSentence(t, trend)]),
    ],
  };
}

/** For the junior only. Null while there is nothing to say. */
export const explainCoaching = (t: TFunction, { fixedYourself, closed }: Progress["coaching"]) =>
  closed === 0 ? null : t("progress.coaching", { fixed: fixedYourself, count: closed });

/** The evidence that a rule stuck: the counts before and since, and no rate. */
export const explainLasting = (t: TFunction, { since, latest, before, after }: LastingRule) => [
  t("progress.lasting.before", { problems: before.problems, count: before.opportunities }),
  t("progress.lasting.after", {
    ...{ since: utcDay(since), latest: utcDay(latest), count: after.opportunities },
  }),
];

type Share = Judgment["found"];
const shareWords = ({ count, of, range }: Share) => ({
  ...{ part: count, count: of, rate: rateOf({ problems: count, opportunities: of }) },
  ...(range && { low: percent(range.low), high: percent(range.high) }),
});

/** Whether being sure means being right (M15.3), in one sentence. */
function sayCertainty(t: TFunction, { sure, lessSure, sureIsRight }: Judgment["certainty"]) {
  if (!sure.range) return t("exercises.judgment.sureFew", { count: sure.of });
  const words = {
    sure: t("exercises.judgment.outOf", shareWords(sure)),
    sureRate: t("exercises.judgment.likely", shareWords(sure)),
  };
  if (!sureIsRight) return t("exercises.judgment.sureOnly", words);
  const key = {
    ...({ more_often: "sureMore", less_often: "sureLess" } as const),
    ...({ no_clear_difference: "sureUnclear" } as const),
  }[sureIsRight];
  return t(`exercises.judgment.${key}`, {
    ...words,
    less: t("exercises.judgment.outOf", shareWords(lessSure)),
    lessRate: t("exercises.judgment.likely", shareWords(lessSure)),
  });
}

/** How the junior judges AI drafts (M15.3). For them only. The first two belong together:
 * either one alone would praise marking everything, or nothing. */
export function explainJudgment(t: TFunction, judgment: Judgment): string[] {
  const { found, falseAlarms, tellsApart, certainty, spotting } = judgment;
  const say = (what: "found" | "falseAlarms", share: Share) =>
    t(`exercises.judgment.${share.range ? what : (`${what}Few` as const)}`, shareWords(share));
  return [
    say("found", found),
    say("falseAlarms", falseAlarms),
    ...(tellsApart === null ? [] : [t(`exercises.judgment.${tellsApart ? "apart" : "notApart"}`)]),
    sayCertainty(t, certainty),
    ...(spotting
      ? [
          t("exercises.judgment.spotting", {
            ...{ count: spotting.rules, planted: spotting.of, part: spotting.count },
            rate: t("exercises.judgment.likely", shareWords(spotting)),
          }),
          t("exercises.judgment.spottingAbout"),
        ]
      : []),
  ];
}
