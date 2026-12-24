/**
 * Does the coaching stick (M6.8, docs/eval/coaching.md)? After each coached problem: did the
 * same junior break the same rule again, in the next first draft it applied to, and in the
 * first one after two and after six weeks? Everything here is about one junior and one rule
 * at a time; `summarize` adds up any number of them. For the junior and the project's owner
 * only: how coaching went is never shown to a manager (D-013).
 */
import { type Counts, compare, type Range, rangeOf, rateOf } from "./estimate.js";

const DAY = 24 * 60 * 60 * 1000;

/** In days after the conversation was closed: from the first, up to but without the second. */
const HORIZONS = {
  next: [0, Number.POSITIVE_INFINITY],
  twoWeeks: [14, 28],
  sixWeeks: [42, 70],
} as const;
export type Horizon = keyof typeof HORIZONS;
export const horizons = Object.keys(HORIZONS) as Horizon[];

/** How a coached problem can end. Disputed ones aren't here: whether it was one is open. */
export const COACHED_OUTCOMES = [
  "fixed_after_flag",
  "fixed_after_question",
  "fixed_after_pointer",
  "revealed",
  "short_on_time",
  "overridden",
] as const;
export type CoachedOutcome = (typeof COACHED_OUTCOMES)[number];

/** A scored first draft that the rule applied to. `at` is when it was handed over. */
export type Draft = { at: Date; work: string; broken: boolean };
/** A scored problem whose conversation was closed `at` this time. */
export type Coached = { at: Date; work: string; outcome: CoachedOutcome };
/** One junior and one rule. */
export type RuleHistory<D extends Draft = Draft> = { coached: Coached[]; drafts: D[] };

/**
 * - `held`, `repeated`: the follow-up happened, without or with the problem.
 * - `waiting`: it can still happen. Not a success.
 * - `missed`: the rule didn't apply to any first draft in time.
 * - `shared`: the same first draft follows up on a problem that was closed later, and counts
 *   there. One draft is one observation, however many problems came before it.
 */
export type FollowUpState = "held" | "repeated" | "waiting" | "missed" | "shared";
export type FollowUp<D extends Draft = Draft> = {
  state: FollowUpState;
  /** The first draft that answers, also when it is shared. */
  draft: D | null;
  /** Another problem with this rule was closed in between, so more than one had a part. */
  coachedAgain: boolean;
};
export type Followed<D extends Draft = Draft> = {
  outcome: CoachedOutcome;
  /** The first drafts before the one with the problem. Without that one: it had to be broken. */
  before: Counts;
  checks: Record<Horizon, FollowUp<D>>;
};

/**
 * For "made stick" the drop has to be 99% certain, not 95% like a trend. It is looked for in
 * every rule at once and right after the last problem, where a clean stretch begins by
 * definition, so chance gets many tries. With 95%, a junior who never changed would have
 * up to 3 such rules in 100; with 99% it is at most about 6 in 1,000 (docs/eval/coaching.md).
 */
const Z_LASTING = 2.576;

const byTime = (a: { at: Date }, b: { at: Date }) => a.at.getTime() - b.at.getTime();
const countsOf = (drafts: readonly Draft[]): Counts => ({
  opportunities: drafts.length,
  problems: drafts.filter(({ broken }) => broken).length,
});

/** The first drafts handed over before the one with this problem. */
const draftsBefore = (problem: Coached, drafts: readonly Draft[]) => {
  const start = drafts.find(({ work }) => work === problem.work)?.at ?? problem.at;
  return drafts.filter(({ at }) => at < start);
};

/** What followed each coached problem, in the order they were closed. */
export function followUps<D extends Draft>(history: RuleHistory<D>, now: Date): Followed<D>[] {
  const coached = [...history.coached].sort(byTime);
  const drafts = [...history.drafts].sort(byTime);
  const answerTo = (problem: Coached, horizon: Horizon) => {
    const [from, to] = HORIZONS[horizon];
    const closed = problem.at.getTime();
    // Strictly after the close: a draft of that very moment was written before it.
    const draft = drafts.find(({ at }) => at > problem.at && at.getTime() >= closed + from * DAY);
    return draft && draft.at.getTime() < closed + to * DAY ? draft : null;
  };
  const answersFor = (horizon: Horizon) => coached.map((one) => answerTo(one, horizon));
  const answers = {
    next: answersFor("next"),
    twoWeeks: answersFor("twoWeeks"),
    sixWeeks: answersFor("sixWeeks"),
  };
  return coached.map((problem, i) => {
    const next = coached[i + 1];
    const check = (horizon: Horizon): FollowUp<D> => {
      const draft = answers[horizon][i] ?? null;
      if (!draft) {
        const isOver = now.getTime() >= problem.at.getTime() + HORIZONS[horizon][1] * DAY;
        return { state: isOver ? "missed" : "waiting", draft, coachedAgain: false };
      }
      // If any later problem has the same answer, the next one does.
      const isShared = answers[horizon][i + 1] === draft;
      const state = isShared ? "shared" : draft.broken ? "repeated" : "held";
      return { state, draft, coachedAgain: next !== undefined && next.at < draft.at };
    };
    return {
      outcome: problem.outcome,
      before: countsOf(draftsBefore(problem, drafts)),
      checks: { next: check("next"), twoWeeks: check("twoWeeks"), sixWeeks: check("sixWeeks") },
    };
  });
}

export type RepeatNumbers = {
  coached: number;
  /** Problems with a follow-up. The rate and its range are about these only. */
  answered: number;
  repeated: number;
  /** Null below 5 answers, like every rate. */
  rate: number | null;
  range: Range | null;
  waiting: number;
  missed: number;
  shared: number;
  /**
   * Of the answered ones, those where the rule wasn't coached again in between. Only these
   * say how long one coaching lasts by itself, but they leave out whoever failed early.
   */
  alone: Counts & { range: Range | null };
  /**
   * The answered problems that have earlier first drafts: the average of the rates before
   * them, and how many of them were repeated. If coaching changed nothing and nobody learned,
   * the two would be equal on average. Null when there are none.
   */
  before: { compared: number; rate: number; repeated: number } | null;
};

/** The numbers of any group of coached problems for one horizon. */
export function summarize(problems: readonly Followed[], horizon: Horizon): RepeatNumbers {
  const count = (wanted: FollowUpState) =>
    problems.filter(({ checks }) => checks[horizon].state === wanted).length;
  const isRepeated = ({ checks }: Followed) => checks[horizon].state === "repeated";
  const isHeld = ({ checks }: Followed) => checks[horizon].state === "held";
  const answered = problems.filter((one) => isRepeated(one) || isHeld(one));
  const counts = { opportunities: answered.length, problems: answered.filter(isRepeated).length };
  const alone = answered.filter(({ checks }) => !checks[horizon].coachedAgain);
  const aloneCounts = { opportunities: alone.length, problems: alone.filter(isRepeated).length };
  const compared = answered.filter(({ before }) => before.opportunities > 0);
  const rates = compared.map(({ before }) => before.problems / before.opportunities);
  return {
    coached: problems.length,
    answered: counts.opportunities,
    repeated: counts.problems,
    rate: rateOf(counts),
    range: rangeOf(counts),
    waiting: count("waiting"),
    missed: count("missed"),
    shared: count("shared"),
    alone: { ...aloneCounts, range: rangeOf(aloneCounts) },
    before:
      compared.length === 0
        ? null
        : {
            compared: compared.length,
            rate: rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
            repeated: compared.filter(isRepeated).length,
          },
  };
}

/** `since` is when the last coaching ended, `latest` the last clean first draft. */
export type Lasting = { since: Date; latest: Date; before: Counts; after: Counts };

/**
 * Whether the junior has made this rule stick, with the evidence for it. All of:
 * - the last problem with it was coached to its end, not handed in as it was;
 * - no first draft since then broke it, at least 5 of them, the last after six weeks or more;
 * - in the first drafts before that problem it was broken clearly more often. So a rule that
 *   was seldom broken isn't here: a long time without a problem is what chance gives there.
 */
export function lastingOf({ coached, drafts }: RuleHistory): Lasting | null {
  const last = [...coached].sort(byTime).at(-1);
  if (!last || last.outcome === "overridden") return null;
  const since = drafts.filter(({ at }) => at > last.at).sort(byTime);
  const latest = since.at(-1);
  const after = countsOf(since);
  if (!latest || after.problems > 0) return null;
  if (latest.at.getTime() - last.at.getTime() < HORIZONS.sixWeeks[0] * DAY) return null;
  const before = countsOf(draftsBefore(last, drafts));
  // This also asks for 5 first drafts on either side.
  if (compare(before, after, Z_LASTING) !== "improving") return null;
  return { since: last.at, latest: latest.at, before, after };
}
