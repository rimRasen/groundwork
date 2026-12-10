/**
 * One tiny real LLM call, to check provider settings. Uses LLM_MODE from .env (set
 * LLM_MODE=live or record to reach a provider). Run: `pnpm --filter @groundwork/api ai:smoke`.
 */
import { z } from "zod";
import { createAiClientFromSettings } from "./client.js";
import { buildProviders } from "./providers.js";
import { loadAiSettings } from "./settings.js";

const settings = loadAiSettings();
const { providers, skipped } = buildProviders(settings);
console.log(`Mode: ${settings.LLM_MODE}`);
console.log(`Providers: ${providers.map((p) => p.name).join(", ") || "none"}`);
for (const s of skipped) console.log(`Skipped ${s.name}: ${s.reason}`);

const result = await createAiClientFromSettings(settings).generate({
  purpose: "smoke",
  instructions: "Answer with JSON only.",
  prompt: 'Return {"answer": 4} if 2 + 2 equals 4.',
  schema: z.object({ answer: z.number() }),
  temperature: 0,
});
console.log("Answer:", result.output);
console.log("Call:", result.call);
