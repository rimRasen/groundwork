/**
 * The numbers of the checker evaluation (M4.7): from verdicts and labels to rates, and from
 * rates to the targets in docs/eval/targets.md. Pure, and nothing here is rounded.
 */
import { likelyRange, type Range } from "@groundwork/core";

/** What the checker said about one rule on one item. */
export type Verdict =
  | "broken"
  /** Broken, but below the confidence threshold: the mentor asks. */
  | "uncertain"
  | "followed"
  | "not_applicable"
  /** Called broken without a quote from the work, so the checker reports nothing. */
  | "not_judged";
export type Label = "breaks" | "follows" | "does_not_apply";
/** One item for one rule, with one verdict per run. */
export type Example = { label: Label; verdicts: Verdict[] };

export type Rate = { count: number; total: number; rate: number; range: Range };
export type Score = {
  breaking: number;
  following: number;
  /** Of the items that break the rule, those found. Null without such items. */
  recall: Rate | null;
  /** Of the items that follow the rule, those flagged. Null without such items. */
  falseAlarms: Rate | null;
  /** In no count above, but the items stay in the totals. */
  uncertain: { breaking: number; following: number };
  /** Items the rule doesn't apply to, although the checker looked at them. In no rate. */
  outside: { total: number; flagged: number; uncertain: number };
  /** At a 10% problem rate. `low` is for the bad ends of both ranges. */
  precision: { value: number; low: number | null } | null;
  /** Items with the same verdict in every run. Null after one run. */
  agreement: (Rate & { runs: number }) | null;
  /** Of the answers "broken", those with a quote from the work. */
  quotes: Rate | null;
};

export const PROBLEM_RATE = 0.1;

const rateOf = (count: number, total: number): Rate | null =>
  total === 0
    ? null
    : {
        count,
        total,
        rate: count / total,
        range: likelyRange({ opportunities: total, problems: count }),
      };

/** Of all flags, the share that is right, when this share of the work has the problem. */
export function precisionAt(problemRate: number, recall: number, falseAlarmRate: number) {
  const right = problemRate * recall;
  const wrong = (1 - problemRate) * falseAlarmRate;
  return right + wrong === 0 ? null : right / (right + wrong);
}

/** Everything comes from the first run, except the agreement, which compares all runs. */
export function score(examples: Example[]): Score {
  const first = (label: Label, ...verdicts: Verdict[]) =>
    examples.filter(
      (e) => e.label === label && e.verdicts[0] !== undefined && verdicts.includes(e.verdicts[0]),
    ).length;
  const all = (label: Label) => examples.filter((e) => e.label === label).length;

  const breaking = all("breaks");
  const following = all("follows");
  const recall = rateOf(first("breaks", "broken"), breaking);
  const falseAlarms = rateOf(first("follows", "broken"), following);
  const precision =
    recall && falseAlarms && precisionAt(PROBLEM_RATE, recall.rate, falseAlarms.rate);

  const applied = examples.filter((e) => e.label !== "does_not_apply");
  const runs = Math.min(...applied.map((e) => e.verdicts.length));
  const same = applied.filter((e) => new Set(e.verdicts).size === 1).length;
  const agreement = applied.length > 0 && runs > 1 ? rateOf(same, applied.length) : null;

  const quoted = applied.filter((e) => e.verdicts[0] === "broken" || e.verdicts[0] === "uncertain");
  const unquoted = applied.filter((e) => e.verdicts[0] === "not_judged");
  return {
    breaking,
    following,
    recall,
    falseAlarms,
    uncertain: { breaking: first("breaks", "uncertain"), following: first("follows", "uncertain") },
    outside: {
      total: all("does_not_apply"),
      flagged: first("does_not_apply", "broken"),
      uncertain: first("does_not_apply", "uncertain"),
    },
    precision:
      recall && falseAlarms && precision !== null
        ? {
            value: precision,
            low: precisionAt(PROBLEM_RATE, recall.range.low, falseAlarms.range.high),
          }
        : null,
    agreement: agreement && { ...agreement, runs },
    quotes: rateOf(quoted.length, quoted.length + unquoted.length),
  };
}

/** What a rule is held to. An AI-judged rule has two: state problems, or also count them. */
export type Level = "deterministic" | "state" | "count";
export type Outcome = "meets" | "fails" | "unknown";
export type AgainstTargets = {
  recall: Outcome;
  falseAlarms: Outcome;
  examples: Outcome;
  agreement: Outcome;
  quotes: Outcome;
  /** All together. A rate that fails decides, also with few examples. */
  result: Outcome | "too_few";
};

type Target = {
  recall: number;
  /** The lowest the recall's range may start. */
  recallLow?: number;
  falseAlarms: number;
  /** The highest the false-alarm rate's range may end. */
  falseAlarmsHigh?: number;
  agreement: number;
};
/** docs/eval/targets.md, "Checker, per rule". */
const TARGETS: Record<Level, Target> = {
  deterministic: { recall: 1, falseAlarms: 0, agreement: 1 },
  state: { recall: 0.75, falseAlarms: 0.1, agreement: 0.9 },
  count: {
    recall: 0.75,
    recallLow: 0.5,
    falseAlarms: 0.05,
    falseAlarmsHigh: 0.15,
    agreement: 0.95,
  },
};
export const FEWEST = { breaking: 10, following: 20 };
export const RUNS_NEEDED = 3;

export function judgeAgainst(result: Score, level: Level, heldOut: boolean): AgainstTargets {
  const target = TARGETS[level];
  const check = (rate: Rate | null, met: (rate: Rate) => boolean): Outcome =>
    rate === null ? "unknown" : met(rate) ? "meets" : "fails";
  const enoughRuns = (result.agreement?.runs ?? 0) >= RUNS_NEEDED;

  const recall = check(
    result.recall,
    ({ rate, range }) => rate >= target.recall && range.low >= (target.recallLow ?? 0),
  );
  const falseAlarms = check(
    result.falseAlarms,
    ({ rate, range }) => rate <= target.falseAlarms && range.high <= (target.falseAlarmsHigh ?? 1),
  );
  const agreement = check(
    enoughRuns ? result.agreement : null,
    ({ rate }) => rate >= target.agreement,
  );
  const quotes = check(result.quotes, ({ count, total }) => count === total);

  // A deterministic rule runs on all labelled items, so it only needs some of each kind.
  const fewest = level === "deterministic" ? { breaking: 1, following: 1 } : FEWEST;
  const enough = result.breaking >= fewest.breaking && result.following >= fewest.following;
  // The minimum is about held-out examples, so the tuning part can't meet or fail it.
  const examples: Outcome =
    level !== "deterministic" && !heldOut ? "unknown" : enough ? "meets" : "fails";

  const outcomes = [recall, falseAlarms, agreement, quotes];
  return {
    recall,
    falseAlarms,
    examples,
    agreement,
    quotes,
    result: outcomes.includes("fails")
      ? "fails"
      : examples === "fails"
        ? "too_few"
        : outcomes.includes("unknown")
          ? "unknown"
          : "meets",
  };
}

/** targets.md, "When a rule misses", step 4: bad enough to switch the rule off. */
export const isOffLimits = ({ recall, falseAlarms }: Score): boolean =>
  (falseAlarms !== null && falseAlarms.rate > 0.3) || (recall !== null && recall.rate < 0.5);
