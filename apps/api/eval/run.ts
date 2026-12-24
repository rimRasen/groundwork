/**
 * Runs the checker on labelled items (M4.7). Deterministic rules run on all of them,
 * AI-judged rules on one part. It uses the judge's own verdict: checker.ts turns every
 * finding of an unscored rule into a question, and whether to score it is what we want to know.
 */
import { type Rule, ruleApplies, runRule, type Work } from "@groundwork/core";
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError } from "ai";
import { type AiClient, AiUnavailableError, type CallRecord } from "../src/ai/client.js";
import { CassetteMissingError, type LlmMode } from "../src/ai/record-replay.js";
import { type Judgment, judge } from "../src/checker/judge.js";
import { materialOf } from "../src/checker/material.js";
import { reasonOf } from "../src/errors.js";
import { loadHeldOut, loadLabelledEmails, loadLabelledWorkpapers } from "../src/labelled/format.js";
import { emailWork, workpaperWork } from "../src/labelled/work.js";
import { type Part, type Results, renderReport } from "./report.js";
import { type Label, RUNS_NEEDED, type Verdict } from "./score.js";

export type Item = {
  id: string;
  part: Part;
  work: Work;
  labels: {
    opportunities: string[];
    violations: { rule: string; quote?: string | undefined; detail?: string | undefined }[];
  };
};
/** What the checker answered about one rule on one item, in one run. */
export type Answer = { verdict: Verdict; quote?: string; reasoning?: string };
export type Judged = { item: Item; label: Label; answers: Answer[] };
export type RuleResult = { rule: Rule; judged: Judged[] };

export async function loadItems(): Promise<Item[]> {
  const heldOut = loadHeldOut();
  const part = (id: string): Part => (heldOut.has(id) ? "held-out" : "tuning");
  const items: Item[] = loadLabelledEmails().map((email) => ({
    id: email.id,
    part: part(email.id),
    work: emailWork(email),
    labels: email.labels,
  }));
  for (const paper of loadLabelledWorkpapers()) {
    const { id, labels } = paper;
    items.push({ id, part: part(id), work: await workpaperWork(paper), labels });
  }
  return items;
}

/** A free key allows about 16 requests a minute. */
const PAUSE_MS = 4_000;
/** With the pause: the median between the answers already in apps/api/cassettes. */
const SECONDS_PER_CALL = 5.5;
const PROGRESS_EVERY = 25;

export type Options = {
  part: Part;
  runs: number;
  /** Only these rules. All when empty. */
  rules: string[];
  dryRun: boolean;
  mode: LlmMode;
};
export type Deps = {
  items: Item[];
  rules: Rule[];
  /** A client with this run's own saved answers. */
  clientFor: (run: number, mode: LlmMode, onCall: (call: CallRecord) => void) => AiClient;
  pause: (ms: number) => Promise<unknown>;
  log: (line: string) => void;
};

/** The report, or nothing when there can't be one yet. `ok` is false when something is left. */
export async function evaluate(
  options: Options,
  deps: Deps,
): Promise<{ ok: boolean; report?: string }> {
  const { part, runs, dryRun } = options;
  const { log } = deps;
  if (options.mode === "live" && !dryRun) {
    throw new Error("LLM_MODE=live would save nothing. Use LLM_MODE=record or LLM_MODE=replay.");
  }
  const unknown = options.rules.filter((id) => !deps.rules.some((rule) => rule.id === id));
  if (unknown.length > 0) throw new Error(`No such rule: ${unknown.join(", ")}`);
  const rules = deps.rules.filter(
    (rule) => options.rules.length === 0 || options.rules.includes(rule.id),
  );

  const ofPart = deps.items.filter((item) => item.part === part);
  const judgedRules = rules.filter((rule) => rule.check.type === "ai_judged");
  const results: RuleResult[] = judgedRules.map((rule) => ({ rule, judged: seenBy(rule, ofPart) }));
  const asked = await ask(results, runs, dryRun ? "replay" : options.mode, deps);

  const { missing, invalid, done, total } = asked;
  const command = `LLM_MODE=record pnpm eval:checker --part ${part} --runs ${runs}${options.rules.map((id) => ` --rule ${id}`).join("")}`;
  if (dryRun) {
    log(`${total} answers needed (${runs} run(s)), ${total - missing} saved.`);
    log(`${missing} calls to make, about ${minutes(missing)} minutes with a free key.`);
    log("A few more are possible: a quote that isn't in the work leads to a second question.");
    if (missing > 0) log(`To record: ${command}`);
    return { ok: true };
  }
  if (asked.stopped !== undefined) {
    log(`Stopped: ${asked.stopped}`);
    log(`${done} of ${total} answers are done and saved. The same command goes on from there.`);
    return { ok: false };
  }
  if (missing > 0) {
    log(`${missing} of ${total} answers are not recorded, so there is no report.`);
    log(`To record them, about ${minutes(missing)} minutes: ${command}`);
    return { ok: false };
  }
  if (invalid.length > 0) {
    log(`${invalid.length} of ${total} answers didn't fit the format and were not saved:`);
    // Rule and run only: an id could tell something about a held-out item.
    for (const line of invalid) log(`  ${line}`);
    log("There is no report. The same command asks for them again.");
    return { ok: false };
  }

  const all: Results = {
    part,
    runs,
    rules: [
      ...rules
        .filter((rule) => rule.check.type === "deterministic")
        .map((rule) => ({ rule, judged: checkWithCode(rule, deps.items) })),
      ...results,
    ],
    answeredBy: asked.answeredBy,
  };
  return { ok: true, report: renderReport(all) };
}

const minutes = (calls: number) => Math.ceil((calls * SECONDS_PER_CALL) / 60);

/** The items the checker would look at for this rule, and those the labels say it should. */
function seenBy(rule: Rule, items: Item[]): Judged[] {
  return items
    .map((item) => ({ item, label: labelOf(rule, item), answers: [] }))
    .filter(({ item, label }) => label !== "does_not_apply" || ruleApplies(rule, item.work));
}

function labelOf(rule: Rule, { labels }: Item): Label {
  if (labels.violations.some((violation) => violation.rule === rule.id)) return "breaks";
  return labels.opportunities.includes(rule.id) ? "follows" : "does_not_apply";
}

function checkWithCode(rule: Rule, items: Item[]): Judged[] {
  return seenBy(rule, items).map((judged) => ({
    ...judged,
    answers: Array.from({ length: RUNS_NEEDED }, () => codeAnswer(rule, judged.item)),
  }));
}

function codeAnswer(rule: Rule, { id, work }: Item): Answer {
  const outcome = runRule(rule, work);
  if (outcome.kind === "not_applicable") return { verdict: "not_applicable" };
  if (outcome.kind === "unsupported") throw new Error(`${rule.id} can't be checked on ${id}`);
  const [problem] = outcome.problems;
  if (!problem) return { verdict: "followed" };
  const { original } = materialOf(work);
  // Something that is missing has no quote. A quote that isn't in the work is a bug.
  const found = outcome.problems.every(({ quote }) => !quote || original.includes(quote));
  return {
    verdict: found ? "broken" : "not_judged",
    ...(problem.quote ? { quote: problem.quote } : {}),
  };
}

/** Asks about every item in every run, and adds the answers to `results`. */
async function ask(results: RuleResult[], runs: number, mode: LlmMode, deps: Deps) {
  const questions = results.flatMap(({ rule, judged }) => judged.map((one) => ({ rule, one })));
  const total = questions.length * runs;
  const missing = new Set<string>();
  const invalid: string[] = [];
  const answeredBy = new Map<string, number>();
  let done = 0;
  let calls = 0;
  let stopped: string | undefined;

  everyRun: for (let run = 1; run <= runs; run++) {
    let fresh = 0;
    const said = remember(
      deps.clientFor(run, mode, ({ answeredBy: by }) => {
        const who = `${by.provider} ${by.modelId}`;
        answeredBy.set(who, (answeredBy.get(who) ?? 0) + 1);
        if (!by.replayed) fresh++;
      }),
    );
    for (const { rule, one } of questions) {
      fresh = 0;
      try {
        // The checker doesn't ask when a named condition doesn't hold.
        const judgment: Judgment = ruleApplies(rule, one.item.work)
          ? await judge(said.ai, rule, one.item.work)
          : { kind: "not_applicable" };
        one.answers.push({ verdict: verdictOf(judgment), ...said.take() });
        done++;
      } catch (error) {
        if (error instanceof CassetteMissingError) {
          missing.add(`${run} ${error.key}`);
        } else if (
          NoObjectGeneratedError.isInstance(error) ||
          NoOutputGeneratedError.isInstance(error)
        ) {
          invalid.push(`run ${run}, ${rule.id}: ${error.name}`);
          fresh++;
        } else if (error instanceof AiUnavailableError || APICallError.isInstance(error)) {
          stopped = reasonOf(error);
          break everyRun;
        } else throw error;
      }
      if (fresh === 0) continue;
      const before = calls;
      calls += fresh;
      if (Math.floor(calls / PROGRESS_EVERY) > Math.floor(before / PROGRESS_EVERY)) {
        deps.log(`run ${run}: ${calls} calls made, ${done} of ${total} answers done`);
      }
      await deps.pause(fresh * PAUSE_MS);
    }
  }
  return { total, done, missing: missing.size, invalid, stopped, answeredBy };
}

function verdictOf(judgment: Judgment): Verdict {
  if (judgment.kind === "broken") {
    return judgment.finding.kind === "problem" ? "broken" : "uncertain";
  }
  return judgment.kind === "rejected" ? "not_judged" : judgment.kind;
}

/** Keeps what the model said last: a judgment has no reasoning, and no quote that wasn't found. */
function remember(ai: AiClient): { ai: AiClient; take: () => Omit<Answer, "verdict"> } {
  let last: { quote?: string; reasoning?: string } = {};
  return {
    ai: {
      async generate(request) {
        const result = await ai.generate(request);
        last = result.output as typeof last;
        return result;
      },
    },
    take: () => {
      const { quote, reasoning } = last;
      last = {};
      return { ...(quote ? { quote } : {}), ...(reasoning ? { reasoning } : {}) };
    },
  };
}
