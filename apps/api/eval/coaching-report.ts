/**
 * The report on whether coaching sticks (M6.8), as Markdown. For the project's owner only. It
 * names no person, and what it can and can't show is in docs/eval/coaching.md.
 */
import {
  COACHED_OUTCOMES,
  type Counts,
  type Followed,
  followUps,
  type Horizon,
  horizons,
  likelyRange,
  MIN_OPPORTUNITIES,
  type RuleHistory,
  summarize,
} from "@groundwork/core";

/** Whose they are only matters for counting people. */
export type FirmHistory = RuleHistory & { juniorId: string; ruleId: string };
type Problem = Followed & { juniorId: string; ruleId: string };

const HEADINGS: Record<Horizon, string> = {
  next: "At the next opportunity",
  twoWeeks: "After 2 weeks (the first one from day 14, before day 28)",
  sixWeeks: "After 6 weeks (the first one from day 42, before day 70)",
};
/** At the next opportunity nothing can have happened in between, so that column is left out. */
const headOf = (horizon: Horizon) => [
  `| | Coached | Answered | Juniors | Repeated |${horizon === "next" ? "" : " Not coached again in between |"} Before → after | No answer yet | Too late | Shared |`,
  `|${"---|".repeat(horizon === "next" ? 9 : 10)}`,
];

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/** "12 of 40, 30% (20–43%)". Below 5 there are only the counts. */
export function sayCounts(counts: Counts): string {
  const { opportunities, problems } = counts;
  if (opportunities === 0) return "–";
  const said = `${problems} of ${opportunities}`;
  if (opportunities < MIN_OPPORTUNITIES) return `${said}, too few for a rate`;
  const { low, high } = likelyRange(counts);
  return `${said}, ${percent(problems / opportunities)} (${percent(low)}–${percent(high)})`;
}

function row(name: string, problems: Problem[], horizon: Horizon): string {
  const all = summarize(problems, horizon);
  const { before } = all;
  const people = new Set(
    problems
      .filter(({ checks }) => ["held", "repeated"].includes(checks[horizon].state))
      .map(({ juniorId }) => juniorId),
  );
  const compared =
    before && before.compared >= MIN_OPPORTUNITIES
      ? `${percent(before.rate)} → ${percent(before.repeated / before.compared)} (${before.compared} problems)`
      : "–";
  const cells = [
    ...[name, all.coached, all.answered, people.size],
    sayCounts({ opportunities: all.answered, problems: all.repeated }),
    ...(horizon === "next" ? [] : [sayCounts(all.alone)]),
    ...[compared, all.waiting, all.missed, all.shared],
  ];
  return `| ${cells.join(" | ")} |`;
}

export type ReportInput = {
  histories: readonly FirmHistory[];
  now: Date;
  /** Coached problems left out because their rule wasn't scored. */
  unscored: number;
  /** Only this rule. */
  rule?: string | undefined;
};

export function renderCoachingReport({ histories, now, unscored, rule }: ReportInput): string {
  const problems: Problem[] = histories
    .filter(({ ruleId }) => rule === undefined || ruleId === rule)
    .flatMap((history) =>
      followUps(history, now).map((one) => ({
        ...one,
        ...{ juniorId: history.juniorId, ruleId: history.ruleId },
      })),
    );
  const left = `${unscored} coached problem(s) are left out, because their rule wasn't scored or the finding was only a question.`;
  if (problems.length === 0) return `No coached problem of a scored rule yet. ${left}\n`;
  const ruleIds = [...new Set(problems.map(({ ruleId }) => ruleId))].sort();
  const table = (horizon: Horizon) => [
    ...headOf(horizon),
    row("**All**", problems, horizon),
    ...COACHED_OUTCOMES.map((outcome) =>
      row(
        outcome,
        problems.filter((one) => one.outcome === outcome),
        horizon,
      ),
    ),
    ...(rule === undefined ? ruleIds : []).map((id) =>
      row(
        id,
        problems.filter((one) => one.ruleId === id),
        horizon,
      ),
    ),
  ];
  return `${[
    rule === undefined ? "# Does the coaching stick?" : `# Does the coaching on ${rule} stick?`,
    "",
    "**This doesn't show that coaching works, or that one way to close a problem teaches more than another.** People who ask for the answer may differ from those who don't, and juniors also learn without coaching. More: `docs/eval/coaching.md`.",
    "",
    "- **Repeated:** of the coached problems with a follow-up, those where the same junior's first draft broke the same rule again, with the 90% likely range. The range is about these juniors' work. With few juniors it says little about others.",
    "- **Not coached again in between:** the same, without problems whose rule came up in coaching again first. It shows how long one coaching lasts, but looks too good: whoever failed early is missing.",
    "- **Before → after:** the average problem rate in the first drafts before each problem, and how many of the same problems came back. It has no range, because one draft can stand before many problems. A fall doesn't prove an effect.",
    "- **No answer yet** isn't a success. **Too late:** the rule didn't apply to a first draft in time. **Shared:** the same first draft already answers for a later problem.",
    `- ${left}`,
    "- With this many rows, about 1 range in 10 misses the truth by chance alone.",
    ...horizons.flatMap((horizon) => ["", `## ${HEADINGS[horizon]}`, "", ...table(horizon)]),
  ].join("\n")}\n`;
}
