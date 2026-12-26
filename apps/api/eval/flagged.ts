/**
 * Prints what AI-judged rules flag on the tuning part, to be read by a person. For rules that
 * have no labels yet (README.md). Saves nothing, and never looks at the held-out part.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { ruleApplies } from "@groundwork/core";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { judge } from "../src/checker/judge.js";
import { reasonOf } from "../src/errors.js";
import { playbook } from "../src/labelled/work.js";
import { loadItems } from "./run.js";

const { values } = parseArgs({
  options: { rule: { type: "string", multiple: true }, type: { type: "string" } },
});
const settings = loadAiSettings();
if (settings.LLM_MODE !== "live") throw new Error("Set LLM_MODE=live: nothing is saved.");
const ids = values.rule ?? [];
const rules = playbook.rules.filter((r) => ids.includes(r.id) && r.check.type === "ai_judged");
if (rules.length === 0 || rules.length < ids.length) {
  throw new Error("Name AI-judged rules with --rule.");
}
const ai = createAiClientFromSettings(settings);
const items = (await loadItems()).filter(
  ({ part, work }) => part === "tuning" && (!values.type || work.type === values.type),
);

for (const rule of rules) {
  const counts: Record<string, number> = {};
  for (const { id, work, labels } of items) {
    if (rule.applies_to !== work.type || !ruleApplies(rule, work)) continue;
    let said = "error";
    try {
      const judgment = await judge(ai, rule, work);
      said = judgment.kind;
      if (judgment.kind === "broken") {
        const others = labels.violations.map((violation) => violation.rule).join(" ") || "none";
        console.log(`${rule.id} ${id} [labelled: ${others}] ${judgment.finding.quote}`);
      }
    } catch (error) {
      console.log(`${rule.id} ${id} no answer: ${reasonOf(error)}`);
    }
    counts[said] = (counts[said] ?? 0) + 1;
    // A free key allows about 16 requests a minute.
    await sleep(4_000);
  }
  console.log(rule.id, JSON.stringify(counts));
}
