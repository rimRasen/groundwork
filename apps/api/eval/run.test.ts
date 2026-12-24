/** The evaluation from recording to report, with a made-up model on a few made-up emails. */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FileCassetteStore } from "../src/ai/cassette.js";
import { createAiClient } from "../src/ai/client.js";
import { answer, apiError } from "../src/ai/test-helpers.js";
import type { Verdict } from "../src/checker/judge.js";
import { playbook } from "../src/labelled/work.js";
import { followed } from "../test/fakes.js";
import type { Part } from "./report.js";
import { type Deps, evaluate, type Item, type Options } from "./run.js";

const TONE = "COMM-TONE-01";
const SUBJECT = "COMM-STR-01";
const REQUEST = "COMM-STR-02";

/** `broken` names the rules the label says are broken. */
function email(id: string, part: Part, body: string, broken: string[] = []): Item {
  return {
    id,
    part,
    work: {
      type: "email",
      content: {
        to: { type: "client", client: "TWB", name: "Ben" },
        subject: broken.includes(SUBJECT) ? "Statements" : "[TWB-FY26] Statements",
        body,
        attachments: [],
      },
      context: {
        sender: "Lena Fischer",
        recipientClient: "Tidewater Bakeries",
        auditReportSigned: false,
      },
    },
    labels: { opportunities: [TONE, SUBJECT], violations: broken.map((rule) => ({ rule })) },
  };
}
const items = [
  email("E901", "tuning", "You are late | again.", [TONE]),
  email("E902", "tuning", "Kindly hurry up, please.", [TONE]),
  email("E903", "tuning", "Thank you for the statements."),
  email("E904", "tuning", "Many thanks for your quick help."),
  email("E951", "held-out", "This is the last time I ask.", [TONE]),
  email("E952", "held-out", "Lovely to meet you.", [SUBJECT]),
];

/** Finds E901, misses E902, is unsure about E903, wrongly flags E904 and E952. */
function verdict(prompt: string): Partial<Verdict> {
  if (prompt.includes("late | again"))
    return { violated: true, quote: "You are late | again.", reasoning: "It blames." };
  if (prompt.includes("hurry up")) return { reasoning: "Kindly is polite." };
  if (prompt.includes("Thank you for the statements"))
    return { violated: true, quote: "Thank you", confidence: "medium" };
  if (prompt.includes("Many thanks")) return { violated: true, quote: "Many thanks" };
  if (prompt.includes("Lovely")) return { violated: true, quote: "Lovely" };
  return {};
}

let dir: string;
let log: string[];
let pauses: number[];
let calls: number;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "eval-"));
  log = [];
  pauses = [];
  calls = 0;
});
afterEach(() => rm(dir, { recursive: true }));

type Say = (prompt: string, call: number) => unknown;
function run(options: Partial<Options> = {}, say: Say = verdict, some = items) {
  const model = new MockLanguageModelV4({
    provider: "made-up",
    doGenerate: async ({ prompt }) => {
      calls++;
      const said = say(JSON.stringify(prompt), calls);
      return answer(typeof said === "object" ? { ...followed, ...said } : said, "model-1");
    },
  });
  const deps: Deps = {
    items: some,
    rules: playbook.rules,
    clientFor: (number, mode, onCall) =>
      createAiClient({
        providers: [{ name: "gemini", model }],
        mode,
        store: new FileCassetteStore(join(dir, `run-${number}`)),
        timeoutMs: 5_000,
        onCall,
      }),
    pause: async (ms) => pauses.push(ms),
    log: (line) => log.push(line),
  };
  const defaults: Options = {
    part: "tuning",
    runs: 1,
    rules: [TONE],
    dryRun: false,
    mode: "replay",
  };
  return evaluate({ ...defaults, ...options }, deps);
}
const record = (options: Partial<Options> = {}, say?: Say) =>
  run({ mode: "record", ...options }, say);
const row = (report: string | undefined, start: string) =>
  report?.split("\n").filter((line) => line.startsWith(`| ${start} |`)) ?? [];

it("compares the verdicts with the labels", async () => {
  const { ok, report } = await record();
  expect(ok).toBe(true);
  const [rates] = row(report, TONE);
  // 1 of 2 found; 1 of 2 flagged wrongly; the unsure one is in neither count.
  expect(rates).toContain("| 2 / 2 | 50.0% (1/2, ");
  expect(rates).toContain("| 50.0% (1/2, ");
  expect(rates).toContain("| 0 / 1 |");
  expect(report).toContain("- made-up model-1: 4 answers in 1 run(s)");
  expect(report).toContain("The labels are provisional");
});

it("lists what was wrong on the tuning part, with the model's quote", async () => {
  const { report } = await record();
  const wrong = report?.slice(report.indexOf("## Wrong items")) ?? "";
  expect(row(wrong, TONE)).toEqual([
    `| ${TONE} | E902 | missed | – | Kindly is polite. | – |`,
    `| ${TONE} | E903 | uncertain, the rule is followed | Thank you | The work follows the rule. | – |`,
    `| ${TONE} | E904 | false alarm | Many thanks | The work follows the rule. | – |`,
  ]);
});

it("gives counts only on the held-out part", async () => {
  const { report } = await record({ part: "held-out", rules: [] });
  expect(row(report, TONE)[0]).toContain("| 1 / 1 | 0.0% (0/1, ");
  expect(report).not.toMatch(/\bE9\d\d\b/);
  expect(report).not.toContain("Lovely");
});

it("names no held-out item in the tuning report either, for deterministic rules", async () => {
  // Labelled as broken, but the subject is right.
  const wrongLabel = email("E953", "held-out", "Dear Ben");
  wrongLabel.labels.violations.push({ rule: SUBJECT });
  const { report } = await run({ rules: [SUBJECT] }, verdict, [...items, wrongLabel]);
  expect(row(report, SUBJECT)[0]).toContain("| 2 / 5 | 50.0% (1/2, ");
  expect(report).toContain("Also 1 held-out item(s)");
  expect(report).not.toContain("E953");
});

it("replays to the same file, without asking anyone", async () => {
  const recorded = await record({ runs: 3 });
  expect(calls).toBe(12);
  pauses = [];
  const first = await run({ runs: 3 });
  const second = await run({ runs: 3 });
  expect(calls).toBe(12);
  expect(pauses).toEqual([]);
  expect(first.report).toBe(recorded.report);
  expect(second.report).toBe(first.report);
});

it("asks again in every run and compares the verdicts", async () => {
  // The third run changes its mind about E904.
  const { report } = await record({ runs: 3 }, (prompt, call) =>
    call === 12 ? {} : verdict(prompt),
  );
  expect((await readdir(dir)).sort()).toEqual(["run-1", "run-2", "run-3"]);
  expect(row(report, TONE)[0]).toContain("75.0% (3/4, ");
  expect(report).toContain(`- ${TONE} on E904: broken, broken, followed`);
});

it("says what is missing and writes no report", async () => {
  await record();
  expect(await run({ runs: 2 })).toEqual({ ok: false });
  expect(log.join("\n")).toContain("4 of 8 answers are not recorded");
  expect(log.join("\n")).toContain(
    `LLM_MODE=record pnpm eval:checker --part tuning --runs 2 --rule ${TONE}`,
  );
});

it("only counts in a dry run, also when recording", async () => {
  expect(await record({ dryRun: true, runs: 3 })).toEqual({ ok: true });
  expect(calls).toBe(0);
  expect(log.join("\n")).toContain("12 calls to make, about 2 minutes");
});

it("stops at a quota error, and goes on from there", async () => {
  const stopped = await record({}, (prompt, call) => {
    if (call === 3) throw apiError(429);
    return verdict(prompt);
  });
  expect(stopped).toEqual({ ok: false });
  expect(log.join("\n")).toContain("rate limited (429)");
  expect(log.join("\n")).toContain("2 of 4 answers are done");
  calls = 0;
  expect((await record()).ok).toBe(true);
  expect(calls).toBe(2);
});

it("waits after every new answer, and not after a saved one", async () => {
  await record();
  expect(pauses).toEqual([4_000, 4_000, 4_000, 4_000]);
  pauses = [];
  await record();
  expect(pauses).toEqual([]);
});

it("goes on after an answer that doesn't fit, but writes no report", async () => {
  const result = await record({}, (prompt, call) => (call === 1 ? "no verdict" : verdict(prompt)));
  expect(result).toEqual({ ok: false });
  expect(calls).toBe(4);
  expect(log.join("\n")).toContain(`run 1, ${TONE}`);
  expect(log.join("\n")).not.toContain("E901");
});

it("counts a quote that is not in the work as not found, after a second question", async () => {
  const { report } = await record({}, (prompt) =>
    prompt.includes("late | again") ? { violated: true, quote: "I invented this" } : {},
  );
  expect(calls).toBe(5);
  expect(pauses).toEqual([8_000, 4_000, 4_000, 4_000]);
  expect(row(report, TONE)[0]).toContain("| 0/1 |");
  expect(report).toContain(`| ${TONE} | E901 | no quote from the work | I invented this |`);
});

it("asks about work the labels leave out, and keeps it out of the rates", async () => {
  // The model decides whether COMM-STR-02 applies. The labels say it never does here.
  const { report } = await record({ rules: [REQUEST] }, (prompt) =>
    prompt.includes("Many thanks") ? { violated: true, quote: "quick help" } : { applies: false },
  );
  expect(calls).toBe(4);
  expect(row(report, REQUEST)[0]).toBe(
    `| ${REQUEST} | 0 / 0 | no examples | no examples | – | 0 / 0 | one run | – | 1 / 0 / 4 |`,
  );
  expect(report).toContain("E904 | flagged, but the rule doesn't apply");
});

it("refuses a rule that doesn't exist, and a live run", async () => {
  await expect(run({ rules: ["COMM-NO-99"] })).rejects.toThrow("COMM-NO-99");
  await expect(run({ mode: "live" })).rejects.toThrow("LLM_MODE=live");
});
