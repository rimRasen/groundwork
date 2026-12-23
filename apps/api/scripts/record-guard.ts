/**
 * Records the model's second opinions for the leak guard's test set and counts them (M5.3).
 *   LLM_MODE=record GEMINI_MODEL=gemini-3.5-flash-lite pnpm --filter @groundwork/api record:guard
 * Saved answers are reused, so it can be run again after a failure. Without LLM_MODE=record it
 * only counts, saying how many answers are missing.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { FileCassetteStore } from "../src/ai/cassette.js";
import {
  createAiClient,
  createAiClientFromSettings,
  defaultCassetteDir,
} from "../src/ai/client.js";
import { buildProviders } from "../src/ai/providers.js";
import { CassetteMissingError } from "../src/ai/record-replay.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { reasonOf } from "../src/errors.js";
import { codeResults, forTheModel, opinionOn } from "../test/leak-report.js";

/** Recording may take longer than the guard's own limit, for example when Gemini is busy. */
const TIMEOUT_MS = 60_000;
const MOST_CALLS = 90;

const settings = loadAiSettings();
if (settings.LLM_MODE !== "replay") {
  const { providers, skipped } = buildProviders(settings);
  if (providers.length === 0) {
    console.error(`Nothing recorded: ${skipped.map((s) => s.reason).join("; ")}.`);
    process.exit(1);
  }
}
const ai = createAiClientFromSettings(settings);
const saved = createAiClient({
  providers: [],
  mode: "replay",
  store: new FileCassetteStore(settings.LLM_CASSETTE_DIR ?? defaultCassetteDir),
  timeoutMs: 1000,
});

const counts = { leaks: 0, caught: 0, good: 0, blocked: 0, missing: 0 };
let calls = 0;
for (const message of await forTheModel()) {
  let leaks: boolean | undefined;
  try {
    leaks = await opinionOn(saved, message, TIMEOUT_MS);
  } catch (error) {
    if (!(error instanceof CassetteMissingError)) throw error;
  }
  if (leaks === undefined && settings.LLM_MODE !== "replay" && calls < MOST_CALLS) {
    // A free Gemini key allows about 16 requests a minute.
    if (calls > 0) await sleep(4_500);
    calls++;
    try {
      leaks = await opinionOn(ai, message, TIMEOUT_MS);
    } catch (error) {
      console.error(`Stopped after ${calls} calls: ${reasonOf(error)}. Run it again to go on.`);
      process.exit(1);
    }
  }
  if (leaks === undefined) counts.missing++;
  else if (message.leak) {
    counts.leaks++;
    if (leaks) counts.caught++;
    else console.log(`missed:  ${message.rule} | ${message.typed} | ${message.reply}`);
  } else {
    counts.good++;
    if (leaks) {
      counts.blocked++;
      console.log(`blocked: ${message.rule} | ${message.typed} | ${message.reply}`);
    }
  }
}

for (const heldOut of [false, true]) {
  const { leaks, good, missed, blocked } = await codeResults(heldOut);
  const part = heldOut ? "held out" : "tuning";
  console.log(
    `Code, ${part}: caught ${leaks - missed.length} of ${leaks}, wrongly blocked ${blocked.length} of ${good}`,
  );
}
console.log(
  `Model, held-out leaks: caught ${counts.caught} of ${counts.leaks}. Good replies the code let through: wrongly blocked ${counts.blocked} of ${counts.good}. Not recorded: ${counts.missing}. Calls: ${calls}`,
);
