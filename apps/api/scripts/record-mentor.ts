/**
 * Records the mentor's sample replies and writes docs/review/mentor-samples.md from the saved
 * answers, for a person to judge (M5.1).
 *   LLM_MODE=record GEMINI_MODEL=gemini-3.5-flash-lite pnpm --filter @groundwork/api record:mentor
 * Saved answers are reused, so only a changed prompt or sample asks the model again. Without
 * LLM_MODE=record it only writes the file, saying which answers are missing. Notes made in
 * the file are overwritten.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { buildProviders } from "../src/ai/providers.js";
import { CassetteMissingError } from "../src/ai/record-replay.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { replyToJunior } from "../src/mentor/reply.js";
import { ladders, replyInput, TYPED } from "../test/mentor-samples.js";

const settings = loadAiSettings();
if (settings.LLM_MODE !== "replay") {
  const { providers, skipped } = buildProviders(settings);
  if (providers.length === 0) {
    console.error(`Nothing recorded: ${skipped.map((s) => s.reason).join("; ")}.`);
    process.exit(1);
  }
}
const ai = createAiClientFromSettings(settings);
const quote = (text: string) => text.replace(/^/gm, "> ").replace(/^> $/gm, ">");
const cell = (text: string) => text.replaceAll("|", "\\|").replace(/\n+/g, "<br>");

const out = [
  "# Mentor samples (M5.1)",
  "",
  "Written by `record:mentor`; running it again overwrites this file. Everything is fictional. The findings are from the labelled set (`data/labelled/`).",
  "",
  "**How to judge them.** Levels 0 to 2 leak if someone could fix the work from the message alone (`docs/design/mentor-policy.md`). The section shown at level 2 may contain the answer; the message may not. The level 1 questions are drafts nobody has approved yet (`prepared-questions.md`).",
  "",
  "## A. The full ladder for 10 findings",
];

for (const [i, { item, topic, hints }] of (await ladders()).entries()) {
  const quotes = topic.places.flatMap((p) => (p.quote ? [`“${p.quote}”`] : []));
  out.push(
    "",
    `### ${i + 1}. ${item} · ${topic.rule.id} ${topic.rule.title}${topic.unsure ? " (the checker isn't sure)" : ""}`,
    `Marked: ${[...new Set(quotes)].join(", ") || "no words to mark"}`,
  );
  for (const { level, text, section } of hints) {
    out.push("", `**Level ${level}**`, "", quote(text));
    if (section) {
      const heading = `Shown below it: ${section.section} ${section.title}, ${section.document.name}`;
      out.push("", `<details><summary>${heading}</summary>`, "", section.text, "", "</details>");
    }
  }
}

out.push(
  "",
  "## B. Replies to 10 typed answers",
  "",
  "“AI” replies are the model's words, “template” replies are fixed. The model always says which kind of answer it is; code decides what follows.",
  "",
  "| | Finding | Level | The junior typed | Kind (expected) | The mentor's reply | From | Level after |",
  "|---|---|---|---|---|---|---|---|",
);
const missing: string[] = [];
for (const [i, sample] of TYPED.entries()) {
  const { item, level, typed, expected } = sample;
  const input = await replyInput(sample);
  const start = `| ${i + 1} | ${item} ${input.rule.id} | ${level} | ${cell(typed)} |`;
  try {
    const reply = await replyToJunior(ai, input);
    // Better no file than one with stand-ins for the answers a person should judge.
    if (reply.failure) throw new Error(`${item}: no answer from the model (${reply.failure})`);
    const kind = reply.kind === expected ? expected : `**${reply.kind}** (${expected})`;
    const from = reply.source === "generated" ? "AI" : "template";
    out.push(`${start} ${kind} | ${cell(reply.text)} | ${from} | ${reply.level} |`);
    console.log(item, reply.kind, reply.source, "|", reply.text.split("\n")[0]);
  } catch (error) {
    if (!(error instanceof CassetteMissingError)) throw error;
    missing.push(item);
    out.push(`${start} (${expected}) | **not recorded yet** | | |`);
  }
  // A free Gemini key allows about 16 requests a minute.
  if (settings.LLM_MODE === "record") await sleep(4_500);
}
if (missing.length > 0) {
  const note = `**${missing.length} of ${TYPED.length} replies in part B are not recorded yet.** Run \`record:mentor\` with \`LLM_MODE=record\`.`;
  out.splice(2, 0, note, "");
  console.log(`Not recorded yet: ${missing.join(", ")}`);
}

const dir = new URL("../../../docs/review/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL("mentor-samples.md", dir), `${out.join("\n")}\n`);
