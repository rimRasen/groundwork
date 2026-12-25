/**
 * Compares the checker with the labels (M4.7) and writes eval/results/checker-<part>.md.
 * What the options do and how to record: README.md here.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { reasonOf } from "../src/errors.js";
import { playbook, unlabelledRules } from "../src/labelled/work.js";
import { evaluate, loadItems } from "./run.js";

const cassettes = fileURLToPath(new URL("cassettes", import.meta.url));
const reports = fileURLToPath(new URL("../../../eval/results", import.meta.url));

async function main(): Promise<boolean> {
  const { values } = parseArgs({
    options: {
      part: { type: "string", default: "tuning" },
      runs: { type: "string", default: "1" },
      rule: { type: "string", multiple: true, default: [] },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { part, rule: rules } = values;
  if (part !== "tuning" && part !== "held-out") throw new Error("--part is tuning or held-out");
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs is a whole number from 1");
  const settings = loadAiSettings();

  const unlabelled = unlabelledRules(playbook.rules);
  const notMeasured =
    unlabelled.length > 0 &&
    `Not measured, because no item is labelled for them: ${unlabelled.map(({ id }) => id).join(", ")}.`;
  if (notMeasured) console.log(notMeasured);

  const { ok, report: measured } = await evaluate(
    { part, runs, rules, dryRun: values["dry-run"], mode: settings.LLM_MODE },
    {
      items: await loadItems(),
      rules: playbook.rules.filter((rule) => !unlabelled.includes(rule)),
      clientFor: (run, mode, onCall) =>
        createAiClientFromSettings(
          { ...settings, LLM_MODE: mode, LLM_CASSETTE_DIR: join(cassettes, part, `run-${run}`) },
          onCall,
        ),
      pause: sleep,
      log: console.log,
    },
  );
  const report = measured && notMeasured ? `${measured.trimEnd()}\n\n${notMeasured}\n` : measured;
  if (report && rules.length > 0) {
    // Some rules only: this must not replace the report about all of them.
    console.log(report);
  } else if (report) {
    await mkdir(reports, { recursive: true });
    const file = join(reports, `checker-${part}.md`);
    await writeFile(file, report, "utf8");
    console.log(`Written: ${file}`);
  }
  return ok;
}

try {
  if (!(await main())) process.exitCode = 1;
} catch (error) {
  console.error(reasonOf(error));
  process.exitCode = 1;
}
