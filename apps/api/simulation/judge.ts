/**
 * The model of the simulation: no model at all. It answers through the project's AI client
 * interface, so checks and conversations run as they do for real, and it recognizes the
 * wrong parts that `work.ts` puts in. So this checker never makes a mistake and is never
 * unsure, which no real one manages: the simulation tests the skill model, not the checker.
 */
import type { Playbook } from "@groundwork/core";
import type { AiClient } from "../src/ai/client.js";
import type { Verdict } from "../src/checker/judge.js";
import type { AnswerKind } from "../src/mentor/reply.js";
import { ASKS, SELECTS, USES_LIST, VAGUE_OBJECTIVE, WRONG } from "./work.js";

/** What breaks each AI-judged rule. The match is what the judge quotes. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const broken = (words: string) => new RegExp(literal(words));
const PROBLEMS: Record<string, RegExp> = {
  "COMM-STR-02": broken(WRONG.vagueRequest),
  "COMM-STR-03": broken(WRONG.background),
  "COMM-DIS-02": broken(WRONG.assurance),
  "COMM-TONE-01": broken(WRONG.tone),
  "WP-REF-02": new RegExp(`(?<=Objective: ).* ${literal(VAGUE_OBJECTIVE)}`),
  "WP-TICK-02": new RegExp(`(?<=✓: )${WRONG.legend}$`, "m"),
  "WP-CONC-02": broken(WRONG.conclusion),
  "WP-CONC-03": broken(WRONG.exception),
  "WP-CONC-04": broken(WRONG.tooFar),
  "WP-EVID-01": broken(WRONG.selection),
  "WP-EVID-02": broken(WRONG.clientList),
};
/** Rules that the model has to say of whether they apply. */
const APPLIES: Record<string, RegExp> = {
  "COMM-STR-02": broken(ASKS),
  "WP-EVID-01": broken(SELECTS),
  "WP-EVID-02": broken(USES_LIST),
};

/** What a simulated junior types when they are stuck. */
export const STUCK = "I don't know";

export function scriptedAi(playbook: Playbook): AiClient {
  const judged = playbook.rules.filter((rule) => rule.check.type === "ai_judged");
  const verdict = (prompt: string): Verdict => {
    const rule = judged.find(({ statement }) => prompt.startsWith(`Rule: ${statement}\n`));
    const problem = rule && PROBLEMS[rule.id];
    const work = /<work>\n([\s\S]*)\n<\/work>/.exec(prompt)?.[1];
    if (!rule || !problem || work === undefined) {
      throw new Error(`the simulation cannot judge ${rule?.id ?? "this rule"}`);
    }
    const quote = problem.exec(work)?.[0] ?? "";
    return {
      reasoning: "Simulated.",
      applies: APPLIES[rule.id]?.test(work) ?? true,
      violated: quote !== "",
      quote,
      confidence: "high",
    };
  };
  const reply: { kind: AnswerKind; reply: string } = { kind: "doesnt_know", reply: "" };
  return {
    async generate({ purpose, prompt, schema }) {
      return {
        output: schema.parse(purpose === "checker.ai_judged" ? verdict(prompt) : reply),
        call: {
          purpose,
          answeredBy: { provider: "simulation", modelId: "scripted" },
          inputTokens: undefined,
          outputTokens: undefined,
          durationMs: 0,
          fallbacks: [],
        },
      };
    },
  };
}
