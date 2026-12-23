/** Saves real model answers for test/judge-replay.test.ts. Answers already saved are kept. */
import { setTimeout as sleep } from "node:timers/promises";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { judge } from "../src/checker/judge.js";
import { judgedCases } from "../test/judged-cases.js";

const settings = loadAiSettings();
if (settings.LLM_MODE !== "record") throw new Error("Set LLM_MODE=record to save answers.");
let replayed = false;
const ai = createAiClientFromSettings(settings, (call) => {
  replayed = call.answeredBy.replayed === true;
});

for (const { name, work, rules } of await judgedCases()) {
  for (const rule of rules) {
    console.log(name, rule.id, JSON.stringify(await judge(ai, rule, work)));
    // A free key allows about 16 requests a minute.
    if (!replayed) await sleep(4_000);
  }
}
