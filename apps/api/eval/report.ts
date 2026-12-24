/**
 * The evaluation report as Markdown (M4.7). The same results always give the same text: no
 * date and no mode. On the held-out part it never says which items were wrong.
 */
import type { Judged, RuleResult } from "./run.js";
import {
  type AgainstTargets,
  type Example,
  FEWEST,
  isOffLimits,
  judgeAgainst,
  type Level,
  type Outcome,
  type Rate,
  RUNS_NEEDED,
  type Score,
  score,
} from "./score.js";

export type Part = "tuning" | "held-out";
export type Results = {
  part: Part;
  runs: number;
  rules: RuleResult[];
  /** Provider and model, with the number of answers. */
  answeredBy: Map<string, number>;
};
type Scored = RuleResult & { score: Score };

const isJudged = ({ rule }: RuleResult) => rule.check.type === "ai_judged";
const examplesOf = (judged: Judged[]): Example[] =>
  judged.map(({ label, answers }) => ({ label, verdicts: answers.map((a) => a.verdict) }));

export function renderReport(results: Results): string {
  const { part, runs } = results;
  const heldOut = part === "held-out";
  const scored = results.rules.map((r) => ({ ...r, score: score(examplesOf(r.judged)) }));
  const code = scored.filter((r) => !isJudged(r));
  const judged = scored.filter(isJudged);
  const against = (level: Level) => (r: Scored) => judgeAgainst(r.score, level, heldOut);

  return `${[
    `# Checker evaluation: ${part} part`,
    "",
    "> **The labels are provisional: an AI made them.** They show which rules are weak. They can't show that a target is met, so this report only says what *would* meet it (`docs/eval/targets.md`).",
    ...(heldOut
      ? []
      : [
          ">",
          "> **These are the items the prompts are tuned on.** Whether a rule would meet its target is decided on the held-out part only.",
        ]),
    "",
    "Made by `pnpm eval:checker`. Don't edit.",
    "",
    "## How to read it",
    "",
    `- AI-judged rules ran on the ${part} part, ${runs} time(s). Deterministic rules ran on all labelled items, ${RUNS_NEEDED} times.`,
    '- **Run 1 gives all rates and quotes. All runs together give only "same verdict"**, the share of items that got the same verdict in every run.',
    "- **Recall:** of the items that break the rule, the share found. **False alarms:** of the items that follow it, the share flagged. Ranges are 90% Wilson ranges.",
    "- **Uncertain** findings (below the confidence threshold) are neither hits nor false alarms. Their items stay in the totals, so an uncertain finding on a broken rule lowers recall, and one on a followed rule doesn't raise the false-alarm rate.",
    "- **No quote:** the rule was called broken twice without words from the work, so the checker reports nothing. On a broken rule that counts as not found.",
    "- **Precision** is calculated for work of which 10% has the problem. The number in brackets is for the bad ends of both ranges.",
    "- **Rule doesn't apply:** items the checker looked at although the labels say that the rule doesn't apply. They are in no rate.",
    "- The judge's own verdict is measured. In the app every finding of an unscored rule is a question.",
    "",
    "## Per rule",
    ...table(
      [
        "Rule",
        "Breaking / following",
        "Recall",
        "False alarms",
        "Precision at 10%",
        "Uncertain (breaking / following)",
        "Same verdict",
        "Quote found",
        "Rule doesn't apply: flagged / uncertain / looked at",
      ],
      scored.map((r) => [
        r.rule.id,
        `${r.score.breaking} / ${r.score.following}`,
        showRate(r.score.recall),
        showRate(r.score.falseAlarms),
        showPrecision(r.score),
        `${r.score.uncertain.breaking} / ${r.score.uncertain.following}`,
        r.score.agreement
          ? `${showRate(r.score.agreement)} in ${r.score.agreement.runs} runs`
          : "one run",
        r.score.quotes ? `${r.score.quotes.count}/${r.score.quotes.total}` : "–",
        `${r.score.outside.flagged} / ${r.score.outside.uncertain} / ${r.score.outside.total}`,
      ]),
    ),
    "",
    "## Per rule type",
    "",
    "All rules of a type added up. The ranges are too narrow: one item counts for several rules.",
    ...table(
      ["Type", "Rules", "Breaking / following", "Recall", "False alarms", "Precision at 10%"],
      [
        { name: "Deterministic", rules: code },
        { name: "AI-judged", rules: judged },
      ]
        .filter(({ rules }) => rules.length > 0)
        .map(({ name, rules }) => {
          const sum = score(rules.flatMap((r) => examplesOf(r.judged)));
          return [
            name,
            String(rules.length),
            `${sum.breaking} / ${sum.following}`,
            showRate(sum.recall),
            showRate(sum.falseAlarms),
            showPrecision(sum),
          ];
        }),
    ),
    "",
    "## Against the targets",
    "",
    `"not measured" is what these results can't tell. "Same verdict" needs ${RUNS_NEEDED} runs.`,
    ...targets("Deterministic: recall 100%, no false alarms", code, against("deterministic")),
    ...targets("AI-judged: state it as a problem", judged, against("state")),
    ...targets("AI-judged: also count it in skill rates", judged, against("count")),
    "",
    "## Rules below target",
    "",
    ...below(code, judged, against),
    "",
    "## Rules that would be scored",
    "",
    heldOut
      ? "Those that would meet the target for skill rates (D-019), if a person confirms the labels. Nothing is changed by this list."
      : "Those that would meet the target for skill rates (D-019), if this were the held-out part. Nothing is changed by this list.",
    "",
    ...scoring([
      ...code.map((r) => ({ id: r.rule.id, result: against("deterministic")(r).result })),
      ...judged.map((r) => ({ id: r.rule.id, result: against("count")(r).result })),
    ]),
    "",
    "## Who answered",
    "",
    ...(results.answeredBy.size === 0
      ? ["No model: only deterministic rules ran."]
      : [...results.answeredBy]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([who, count]) => `- ${who}: ${count} answers in ${runs} run(s)`)),
    "",
    ...(heldOut
      ? [
          "## Wrong items",
          "",
          "Not listed. Seeing which held-out items went wrong would leak into later tuning.",
        ]
      : wrongItems(scored, runs)),
  ].join("\n")}\n`;
}

function targets(title: string, rules: Scored[], check: (rule: Scored) => AgainstTargets) {
  if (rules.length === 0) return [];
  return [
    "",
    `### ${title}`,
    ...table(
      ["Rule", "Recall", "False alarms", "Examples", "Same verdict", "Quote found", "All together"],
      rules.map((rule) => {
        const { recall, falseAlarms, examples, agreement, quotes, result } = check(rule);
        const parts = [recall, falseAlarms, examples, agreement, quotes].map(showOutcome);
        return [rule.rule.id, ...parts, `**${showOutcome(result)}**`];
      }),
    ),
  ];
}

function below(
  code: Scored[],
  judged: Scored[],
  against: (level: Level) => (rule: Scored) => AgainstTargets,
) {
  const failing = (rules: Scored[], level: Level) =>
    rules
      .filter((r) => against(level)(r).result === "fails")
      .map((r) =>
        level === "state" && isOffLimits(r.score)
          ? `${r.rule.id} (switch it off, says targets.md: under 50% found or over 30% flagged)`
          : r.rule.id,
      );
  const tooFew = judged
    .filter((r) => against("count")(r).result === "too_few")
    .map((r) => r.rule.id);
  return [
    `- Deterministic, a bug or a wrong label: ${list(failing(code, "deterministic"))}`,
    `- AI-judged, to state it as a problem: ${list(failing(judged, "state"))}`,
    `- AI-judged, to count it in skill rates: ${list(failing(judged, "count"))}`,
    `- Too few held-out examples to tell (${FEWEST.breaking} breaking, ${FEWEST.following} following): ${list(tooFew)}`,
  ];
}

function scoring(rules: { id: string; result: AgainstTargets["result"] }[]) {
  const ids = (wanted: AgainstTargets["result"]) =>
    list(rules.filter(({ result }) => result === wanted).map(({ id }) => id));
  return [
    `- Would be scored: ${ids("meets")}`,
    `- Would meet what was measured, but something wasn't: ${ids("unknown")}`,
  ];
}

/** Tuning part only. A deterministic rule also ran on held-out items: those are counted. */
function wrongItems(rules: Scored[], runs: number): string[] {
  const rows: string[][] = [];
  const changing: string[] = [];
  let hidden = 0;
  for (const { rule, judged } of rules) {
    for (const { item, label, answers } of judged) {
      const [first] = answers;
      const what = first && whatIsWrong(label, first.verdict);
      const verdicts = answers.map((answer) => answer.verdict.replaceAll("_", " "));
      const changes = new Set(verdicts).size > 1;
      if (!what && !changes) continue;
      if (item.part === "held-out") {
        hidden++;
        continue;
      }
      if (changes) changing.push(`- ${rule.id} on ${item.id}: ${verdicts.join(", ")}`);
      if (!what) continue;
      const labelled = item.labels.violations.find((violation) => violation.rule === rule.id);
      rows.push([
        rule.id,
        item.id,
        what,
        first.quote ?? "–",
        first.reasoning ?? "–",
        labelled?.quote ?? labelled?.detail ?? "–",
      ]);
    }
  }
  return [
    "## Wrong items (run 1)",
    ...(rows.length === 0
      ? ["", "None."]
      : table(["Rule", "Item", "What", "Its quote", "Its reasoning", "The label says"], rows)),
    ...(hidden > 0
      ? ["", `Also ${hidden} held-out item(s) of deterministic rules, not named here.`]
      : []),
    ...(runs > 1 ? ["", "## Items whose verdict changed", "", ...orNone(changing)] : []),
  ];
}

function whatIsWrong(label: Judged["label"], verdict: Example["verdicts"][number]) {
  if (verdict === "not_judged") return "no quote from the work";
  if (label === "does_not_apply") {
    if (verdict === "broken") return "flagged, but the rule doesn't apply";
    return verdict === "uncertain" ? "uncertain, but the rule doesn't apply" : undefined;
  }
  if (verdict === "uncertain")
    return `uncertain, the rule is ${label === "breaks" ? "broken" : "followed"}`;
  if (label === "breaks") {
    if (verdict === "broken") return undefined;
    return verdict === "followed" ? "missed" : "missed: said not to apply";
  }
  if (verdict === "broken") return "false alarm";
  return verdict === "not_applicable" ? "said not to apply, but it is followed" : undefined;
}

const OUTCOMES: Record<Outcome | "too_few", string> = {
  meets: "would meet",
  fails: "would not meet",
  unknown: "not measured",
  too_few: "too few examples",
};
const showOutcome = (outcome: Outcome | "too_few") => OUTCOMES[outcome];
const percent = (part: number) => `${(part * 100).toFixed(1)}%`;
const showRate = (rate: Rate | null) =>
  rate
    ? `${percent(rate.rate)} (${rate.count}/${rate.total}, ${percent(rate.range.low)} to ${percent(rate.range.high)})`
    : "no examples";
const showPrecision = ({ precision }: Score) =>
  precision
    ? `${percent(precision.value)}${precision.low === null ? "" : ` (${percent(precision.low)})`}`
    : "–";

const list = (ids: string[]) => ids.join(", ") || "none";
const orNone = (lines: string[]) => (lines.length > 0 ? lines : ["None."]);
/** Work text can hold anything, also what Markdown reads as a table or a tag. */
const cell = (text: string) =>
  text.replace(/\s+/g, " ").replace(/[\\|<]/g, (character) => `\\${character}`);
const table = (head: string[], rows: string[][]) => [
  "",
  ...[head, head.map(() => "---"), ...rows].map((row) => `| ${row.map(cell).join(" | ")} |`),
];
