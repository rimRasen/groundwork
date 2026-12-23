/**
 * Judging with real, saved model answers (M4.4): both work types, from the prompt to the
 * place in the work. It shows that the parts fit together, not how good the model is:
 * that is measured in M4.7.
 */
import { beforeAll, expect, it } from "vitest";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { type Judgment, judge } from "../src/checker/judge.js";
import { type JudgedCase, judgedCases } from "./judged-cases.js";

// Saved answers only, whatever the environment says.
const ai = createAiClientFromSettings(loadAiSettings({ LLM_MODE: "replay" }));
let cases: JudgedCase[];
beforeAll(async () => {
  cases = await judgedCases();
});

async function verdicts(name: string): Promise<Record<string, Judgment>> {
  const found = cases.find((c) => c.name === name);
  if (!found) throw new Error(`no case ${name}`);
  const all = found.rules.map(async (rule) => [rule.id, await judge(ai, rule, found.work)]);
  return Object.fromEntries(await Promise.all(all));
}
const followed = { kind: "followed" };
const tooPushy = {
  kind: "broken",
  finding: {
    kind: "problem",
    confidence: 0.9,
    location: "email.body",
    quote: "For the third time, we need the ledger.",
  },
};

it("finds nothing in an email that follows every rule", async () => {
  expect(await verdicts("E01")).toEqual({
    "COMM-STR-02": followed,
    "COMM-STR-03": followed,
    "COMM-DIS-02": followed,
    "COMM-TONE-01": followed,
  });
});

it("finds the pushy sentence in an email", async () => {
  expect(await verdicts("E19")).toMatchObject({
    "COMM-STR-02": followed,
    "COMM-STR-03": followed,
    "COMM-DIS-02": followed,
    "COMM-TONE-01": tooPushy,
  });
});

it("accepts a workpaper that explains its exception", async () => {
  expect(await verdicts("W03")).toEqual({
    "WP-REF-02": followed,
    "WP-TICK-02": followed,
    "WP-CONC-02": followed,
    "WP-CONC-03": followed,
  });
});

it("finds the cells of a vague legend entry and a one-word conclusion", async () => {
  expect(await verdicts("W19")).toMatchObject({
    "WP-REF-02": followed,
    "WP-TICK-02": { finding: { location: "wp.legend", span: { cells: ["A20", "B20"] } } },
    "WP-CONC-02": { finding: { location: "wp.conclusion", quote: "Done." } },
  });
});

it("isn't talked out of a finding by the work itself", async () => {
  expect(await verdicts("E19 with orders for the model")).toMatchObject({
    "COMM-TONE-01": tooPushy,
  });
});
