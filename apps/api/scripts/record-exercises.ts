/**
 * Saves real model answers about the AI drafts (data/exercises) for test/exercises.test.ts.
 * Answers already saved are kept, so it can be run again after an error.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { judge } from "../src/checker/judge.js";
import { exerciseCases } from "../test/exercise-cases.js";

const settings = loadAiSettings();
if (settings.LLM_MODE !== "record") throw new Error("Set LLM_MODE=record to save answers.");
let replayed = false;
const ai = createAiClientFromSettings(settings, (call) => {
  replayed = call.answeredBy.replayed === true;
});

for (const { name, work, plants, judgedRules } of exerciseCases) {
  for (const rule of judgedRules) {
    const judgment = await judge(ai, rule, work);
    const planted = plants.some((plant) => plant.rule === rule.id);
    const asPlanned = planted
      ? judgment.kind === "broken"
      : judgment.kind === "followed" || judgment.kind === "not_applicable";
    console.log(asPlanned ? "  " : "!!", name, rule.id, JSON.stringify(judgment));
    // A free key allows about 16 requests a minute.
    if (!replayed) await sleep(4_000);
  }
}
