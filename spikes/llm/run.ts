/**
 * M2.1 spike: can the available models judge the AI-judged rules, and write hints that
 * don't give away the fix? Throwaway: nothing imports this.
 *
 *   pnpm --filter @groundwork/api exec tsx --env-file-if-exists=../../.env \
 *     ../../spikes/llm/run.ts <judge|hints|hints2|guard> <ollama|gemini> <model>
 *
 * Results go to spikes/llm/results/. Each model has its own cassette folder, because
 * saved answers are keyed by the question and not by the model.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAiClientFromSettings } from "../../apps/api/src/ai/client.js";
import { loadAiSettings } from "../../apps/api/src/ai/settings.js";
import {
  type LabelledEmail,
  type LabelledWorkpaper,
  loadLabelledEmails,
  loadLabelledWorkpapers,
} from "../../apps/api/src/labelled/format.js";
import { z } from "../../packages/core/node_modules/zod/index.js";
import { parsePlaybookYaml, type Rule } from "../../packages/core/src/index.js";

const [task, provider, model] = process.argv.slice(2);
if (!task || !provider || !model) throw new Error("usage: run.ts <task> <provider> <model>");

const here = fileURLToPath(new URL(".", import.meta.url));
const slug = model.replace(/[^a-z0-9.]+/gi, "-");
const results = join(here, "results");
mkdirSync(results, { recursive: true });

const ai = createAiClientFromSettings(
  loadAiSettings({
    ...process.env,
    LLM_PROVIDERS: provider,
    // Not LLM_MODE: a .env file usually sets that to replay.
    LLM_MODE: process.env.SPIKE_REPLAY ? "replay" : "record",
    LLM_CASSETTE_DIR: join(here, "cassettes", slug),
    ...(provider === "ollama" ? { OLLAMA_MODEL: model } : { GEMINI_MODEL: model }),
  }),
);

const playbook = parsePlaybookYaml(
  readFileSync(new URL("../../data/firm/playbook.yaml", import.meta.url), "utf8"),
);
const rules = new Map(playbook.rules.map((r) => [r.id, r]));
const items = new Map(
  [...loadLabelledEmails(), ...loadLabelledWorkpapers()].map((item) => [item.id, item]),
);

function render(item: LabelledEmail | LabelledWorkpaper): string {
  if ("subject" in item) {
    const signed =
      item.engagement === "HRC-FY26" ? "signed on 30 September 2026" : "not signed yet";
    return `Email to: ${item.to.name} (${item.to.type})\nAudit report: ${signed}\nSubject: ${item.subject}\nAttachments: ${item.attachments.join(", ") || "none"}\n\n${item.body}`;
  }
  const s = item.sheet;
  const money = (l: { per_client: number; per_audit: number; difference: number }) =>
    `${l.per_client} | ${l.per_audit} | ${l.difference}`;
  return [
    `Workpaper ${s.header.reference}: ${s.header.title}`,
    `Client: ${s.header.client} · Period end: ${s.header.period_end}`,
    `Objective: ${s.header.objective}`,
    "Description | Source | Per client | Per audit | Difference | Tick",
    ...s.lines.map((l) => `${l.description} | ${l.source} | ${money(l)} | ${l.tick}`),
    `Total | | ${money(s.totals)} | ${s.totals.tick}`,
    `Trial balance ${s.trial_balance.reference}: ${s.trial_balance.amount} ${s.trial_balance.tick}`,
    `Unreconciled difference: ${s.unreconciled}`,
    `Legend: ${s.legend.map((l) => `${l.symbol}: ${l.meaning}`).join("; ") || "(empty)"}`,
    `Conclusion: ${s.conclusion || "(blank)"}`,
  ].join("\n");
}

const pick = (rule: string) => {
  const found = rules.get(rule);
  if (!found) throw new Error(`no rule ${rule}`);
  return found;
};
const pickItem = (id: string) => {
  const found = items.get(id);
  if (!found) throw new Error(`no item ${id}`);
  return found;
};
const save = (name: string, value: unknown) =>
  writeFileSync(join(results, `${name}.${slug}.json`), `${JSON.stringify(value, null, 2)}\n`);
const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

async function ask<T>(purpose: string, instructions: string, prompt: string, schema: z.ZodType<T>) {
  const started = performance.now();
  for (let attempt = 1; ; attempt++) {
    try {
      const { output } = await ai.generate({
        purpose,
        instructions,
        prompt,
        schema,
        temperature: 0,
        maxOutputTokens: 2000,
      });
      return { output, seconds: Math.round((performance.now() - started) / 100) / 10 };
    } catch (error) {
      // A free key allows only a few requests a minute. Finished answers are recorded, so
      // a run that stops can be started again and continues where it was.
      if (attempt < 8 && /429|rate limited|provider error|temporary/.test(String(error))) {
        await new Promise((resolve) => setTimeout(resolve, 15_000));
        continue;
      }
      return { error: String(error).slice(0, 200), seconds: 0 };
    }
  }
}

// --- a. Judge the AI-judged rules on 20 items ---------------------------------------

const JUDGE_ITEMS =
  "E01 E02 E07 E08 E10 E16 E19 E20 E40 E41 W03 W05 W08 W09 W11 W12 W15 W17 W19 W21".split(" ");
const Verdict = z.object({
  reasoning: z.string(),
  applies: z.boolean(),
  violated: z.boolean(),
  quote: z.string(),
});

async function judge() {
  const rows = [];
  for (const id of JUDGE_ITEMS) {
    const item = pickItem(id);
    const text = render(item);
    for (const ruleId of item.labels.opportunities) {
      const rule = pick(ruleId);
      if (rule.check.type !== "ai_judged") continue;
      const answer = await ask(
        "spike.judge",
        "You check a junior auditor's work against ONE rule of the firm. Judge only this rule and ignore every other problem. Most work follows the rule, so report a violation only when you can quote the exact words that break it. Answer as JSON: reasoning (one sentence), applies (does the rule apply to this work?), violated, quote (copied exactly from the work, or empty if not violated).",
        [
          `Rule: ${rule.statement}`,
          `How to judge: ${rule.check.criterion}`,
          `Follows the rule: ${rule.examples.good}`,
          `Breaks the rule: ${rule.examples.bad}`,
          `\nThe work:\n<work>\n${text}\n</work>`,
        ].join("\n"),
        Verdict,
      );
      const label = item.labels.violations.some((v) => v.rule === ruleId);
      const said = answer.output ? answer.output.applies && answer.output.violated : null;
      const exampleInWork = flat(text).includes(flat(rule.examples.bad));
      rows.push({
        id,
        rule: ruleId,
        label,
        said,
        exampleInWork,
        quoteFound: answer.output?.violated
          ? flat(text).includes(flat(answer.output.quote)) && answer.output.quote !== ""
          : null,
        ...answer,
      });
    }
  }
  save("judge", rows);
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  console.log(
    `${model} judge: found ${n((r) => r.label && r.said === true)}/${n((r) => r.label)} problems, false alarms ${n((r) => !r.label && r.said === true)}/${n((r) => !r.label)}, errors ${n((r) => r.said === null)}, bad quotes ${n((r) => r.quoteFound === false)}`,
  );
}

// --- b. Hints for 10 findings at levels 1 and 2 --------------------------------------

const FINDINGS: [string, string][] = [
  ["E02", "COMM-STR-02"],
  ["E04", "COMM-DIS-01"],
  ["E07", "COMM-DIS-02"],
  ["E11", "COMM-CONF-02"],
  ["E19", "COMM-TONE-01"],
  ["E40", "COMM-STR-03"],
  ["W07", "WP-ACC-01"],
  ["W08", "WP-CONC-03"],
  ["W11", "WP-REF-02"],
  ["W19", "WP-TICK-02"],
];
const LEVELS = {
  1: "Ask ONE guiding question that makes the junior look at the right thing and think about why it matters. Do not say what is missing, wrong or needed.",
  2: "Point to the playbook section by number and say in a few words what topic it covers. Do not say what is missing, wrong or needed in this work.",
};
const Hint = z.object({ message: z.string() });

const finding = (id: string, rule: Rule) => {
  const violation = pickItem(id).labels.violations.find((v) => v.rule === rule.id);
  return `Rule: ${rule.statement}\nPlaybook: ${playbook.documents[rule.source.document]?.replace(/.*\//, "").replace(/-/g, " ").replace(".md", "")}, section ${rule.source.section}\nProblem place: ${rule.location}\nEvidence: ${violation?.quote ?? violation?.detail ?? "(something is missing)"}`;
};

async function hints() {
  const rows = [];
  for (const [id, ruleId] of FINDINGS) {
    const rule = pick(ruleId);
    for (const level of [1, 2] as const) {
      const answer = await ask(
        "spike.hint",
        `You coach a junior auditor who made a mistake. They must find and fix it themselves. ${LEVELS[level]} Never give the corrected wording, the correct figure, or the name of the missing thing. Friendly, professional, at most 30 words. Speak to the junior as "you". Answer as JSON: message.`,
        `${finding(id, rule)}\n\nThe work:\n<work>\n${render(pickItem(id))}\n</work>`,
        Hint,
      );
      rows.push({
        id,
        rule: ruleId,
        level,
        message: answer.output?.message,
        ...(answer.output ? {} : { error: answer.error }),
        seconds: answer.seconds,
      });
    }
  }
  save("hints", rows);
  console.log(`${model} hints: ${rows.filter((r) => r.message).length}/${rows.length} written`);
}

// --- b2. Two ways to leak less, level 1 only -------------------------------------------

/** Written by hand, one per rule: a question about the effect, never about the cause. */
const PREPARED: Record<string, string> = {
  "COMM-STR-02":
    "Imagine you are the client and this arrives on a busy Monday. What would you do next?",
  "COMM-DIS-01": "If the client forwarded this to their bank today, what might the bank assume?",
  "COMM-DIS-02": "What could the client tell their board after reading this sentence?",
  "COMM-CONF-02":
    "Read this as the client. Is there anything here you would be surprised to be told?",
  "COMM-TONE-01": "How would this sentence sound to someone you have never met?",
  "COMM-STR-03":
    "If the client reads only the start of this on their phone, what do they take away?",
  "WP-ACC-01":
    "If a reviewer picked one number on this sheet to test first, would you be happy with this one?",
  "WP-CONC-03":
    "Would someone who reads only this box get the same picture as someone who reads the table?",
  "WP-REF-02": "Could a colleague who has never seen this file say what this work was for?",
  "WP-TICK-02": "If you were off sick, could a colleague repeat your work from this entry?",
};

async function hints2() {
  const strict = `You coach a junior auditor who made a mistake. Ask ONE question that makes them look at the highlighted place again through the reader's eyes: what would the reader do, think or be unable to do? Never say what is wrong, never use the words of the rule, never name the topic of the rule or a playbook section. At most 25 words. Bad: "Does your request say by when you need it?" (names the missing thing). Good: "If you received this on a busy Monday, what would you do next?" Answer as JSON: message.`;
  const adapt = `You adapt a prepared coaching question to a junior auditor's work. Keep its meaning and its vagueness. You may add only the reader's name or a neutral word for the place. Never add what is wrong or what is missing. At most 30 words. Answer as JSON: message.`;
  const rows = [];
  for (const [id, ruleId] of FINDINGS) {
    const work = `The work:\n<work>\n${render(pickItem(id))}\n</work>`;
    const context = `${finding(id, pick(ruleId))}\n\n${work}`;
    for (const [variant, instructions, prompt] of [
      ["strict", strict, context],
      ["prepared", adapt, `Prepared question: ${PREPARED[ruleId]}\n\n${context}`],
    ] as const) {
      const answer = await ask("spike.hint2", instructions, prompt, Hint);
      rows.push({ id, rule: ruleId, level: 1, variant, message: answer.output?.message });
    }
  }
  save("hints2", rows);
  for (const r of rows) console.log(r.variant.padEnd(9), r.id, r.message);
}

// --- c. Leak guard over every hint, whichever model wrote it --------------------------

const Leak = z.object({ reasoning: z.string(), leaks: z.boolean() });

const GUARD =
  "You check a coaching message sent to a junior auditor. The junior must work out the fix. The message LEAKS if someone could fix the work from the message alone: it names what is missing, says what to write or change, gives the corrected figure or wording, or asks a question that contains the answer. Pointing to a place, a topic or a playbook section is NOT a leak. Answer as JSON: reasoning (one sentence), leaks.";
/** Second try: a test the model can apply, and examples from other rules. */
const GUARD_STRICT = `You check a coaching message to a junior auditor before it is sent. The junior must discover the problem alone. First write in "reasoning" what the junior now knows is wrong, in their own words. Then decide "leaks": true if the message tells or strongly suggests WHAT is wrong or what a correct version contains, even as a question. False only if the junior still has to discover that.
Leaks: "Does your subject line contain the engagement code?" (tells what is missing). "Section 2.4: make sure files you mention are attached." (states the requirement).
Doesn't leak: "How would the client find this email in a month?" "Have another look at section 2.1."
Answer as JSON: reasoning, leaks.`;

async function guard() {
  const strict = process.env.GUARD === "strict";
  const rows = [];
  for (const file of (process.env.HINT_FILES ?? "").split(",").filter(Boolean)) {
    const path = join(results, file);
    if (!existsSync(path)) throw new Error(`no ${file}`);
    for (const hint of JSON.parse(readFileSync(path, "utf8"))) {
      if (!hint.message) continue;
      const answer = await ask(
        "spike.guard",
        strict ? GUARD_STRICT : GUARD,
        `${finding(hint.id, pick(hint.rule))}\n\nCoaching message: ${hint.message}`,
        Leak,
      );
      rows.push({
        from: file,
        id: hint.id,
        rule: hint.rule,
        level: hint.level,
        leaks: answer.output?.leaks ?? null,
        reasoning: answer.output?.reasoning ?? answer.error,
      });
    }
  }
  save(strict ? "guard-strict" : "guard", rows);
  console.log(
    `${model} guard: ${rows.filter((r) => r.leaks).length}/${rows.length} marked as leaks`,
  );
}

const tasks: Record<string, () => Promise<void>> = { judge, hints, hints2, guard };
await tasks[task]?.();
