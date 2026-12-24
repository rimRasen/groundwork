// Simulated tryout (M2.9): shows an agent what the page would show, one step at a time, and logs its edits.
// Design and decision rule: docs/spikes/coaching-simulation.md
//
//   node simulate.mjs <folder> P01            shows the current step
//   node simulate.mjs <folder> P01 answer     reads an answer from standard input, then shows the next step
//   node simulate.mjs <folder> export         writes the judges' files, without player, level or order
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const page = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "index.html"),
  "utf8",
).replace(/\r\n/g, "\n");
const from = page.indexOf("<script>", page.indexOf("CONTENT: every word"));
const { EMAILS, PLAN, SECTIONS, SIGNATURE } = new Function(
  `${page.slice(from + 8, page.indexOf("</script>", from))}; return { EMAILS, PLAN, SECTIONS, SIGNATURE };`,
)();

const [folder, who, action] = process.argv.slice(2);
if (!folder || !who)
  throw new Error("Usage: node simulate.mjs <folder> <P01..P06 | export> [answer]");
mkdirSync(folder, { recursive: true });

const emailOf = (id) => EMAILS.find((email) => email.id === id);
const show = (mail) => `Subject: ${mail.subject}\n\n${mail.body}`;
const FORM =
  "Answer with:\nThought: <one or two sentences>\nSubject: <subject>\n\n<the whole email body, without the signature>";

function stepsFor(code) {
  const row = PLAN[(Number(code.slice(1)) - 1) % PLAN.length];
  return row.flatMap(([id, way]) =>
    way === "corrected"
      ? [{ email: id, way }]
      : emailOf(id).problems.flatMap((problem) =>
          [0, 1, 2, 3].map((level) => ({ email: id, way, problem: problem.id, level })),
        ),
  );
}

function describe(step, mail) {
  const email = emailOf(step.email);
  const head = `EMAIL "${email.name}" to ${email.to}\n${email.situation}`;
  if (step.way === "corrected") {
    const reasons = email.problems.map((p) => `- ${p.place}: ${p.why}`).join("\n");
    return `${head}\n\nYOUR DRAFT\n${show(email)}\n\nCORRECTED VERSION\nSubject: ${email.correctedSubject}\n\n${email.correctedBody}\n\nREASONS\n${reasons}\n\nNothing to edit. Answer with:\nThought: <what, if anything, was new to you>`;
  }
  const problem = email.problems.find((p) => p.id === step.problem);
  const section = SECTIONS[problem.section];
  const hint = [
    "Something here is worth another look.",
    `Question: ${problem.question}`,
    `From the firm's standard, ${problem.section} ${section.title}:\n${section.text.join("\n")}`,
    `An example of the fix:\n${problem.example}\n\nWhy: ${problem.why}`,
  ][step.level];
  return `${head}\n\nYOUR EMAIL NOW\n${show(mail)}\n\nHIGHLIGHTED (${problem.place}, as first written)\n"${problem.quote}"\n\n${hint}\n\nImprove the highlighted place if you now see how. If you don't, send the email back unchanged and say so.\n${FORM}`;
}

function play(code) {
  if (!/^P0[1-6]$/.test(code)) throw new Error("The code is P01 to P06.");
  const file = join(folder, `${code}.json`);
  const log = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  const steps = stepsFor(code);
  const mailAt = (step) =>
    log.findLast((entry) => entry.email === step.email && entry.mail)?.mail ?? emailOf(step.email);
  if (action === "answer" && log.length < steps.length) {
    const step = steps[log.length];
    const text = readFileSync(0, "utf8").replace(/\r\n/g, "\n").trim();
    const parts =
      step.way === "corrected"
        ? /^Thought:\s*(?<thought>[\s\S]+)$/.exec(text)
        : /^Thought:\s*(?<thought>[\s\S]+?)\nSubject:[ \t]*(?<subject>[^\n]*)\n(?<body>[\s\S]+)$/.exec(
            text,
          );
    if (!parts) {
      console.log(`Not saved, the form is wrong.\n${FORM}`);
      return;
    }
    const { thought, subject, body } = parts.groups;
    log.push({
      ...step,
      thought: thought.trim(),
      ...(body && { mail: { subject: subject.trim(), body: body.trim() } }),
    });
    writeFileSync(file, JSON.stringify(log, null, 2));
  }
  if (log.length === steps.length) console.log("DONE. That was the last step.");
  else
    console.log(
      `STEP ${log.length + 1} of ${steps.length}\n\n${describe(steps[log.length], mailAt(steps[log.length]))}`,
    );
}

function exportForJudges() {
  const edits = new Map();
  for (const name of readdirSync(folder).filter((file) => /^P\d+\.json$/.test(file))) {
    for (const entry of JSON.parse(readFileSync(join(folder, name), "utf8")).filter(
      (e) => e.mail,
    )) {
      const email = emailOf(entry.email);
      const problem = email.problems.find((p) => p.id === entry.problem);
      const id = createHash("sha256")
        .update(`${problem.id}\n${show(entry.mail)}`)
        .digest("hex")
        .slice(0, 8);
      const seen = edits.get(id) ?? { problem, email, mail: entry.mail, uses: [] };
      seen.uses.push({ code: name.slice(0, 3), level: entry.level });
      edits.set(id, seen);
    }
  }
  const sorted = [...edits].sort(([a], [b]) => a.localeCompare(b));
  const forJudges = sorted.map(([id, { problem, email, mail }]) => ({
    id,
    situation: email.situation,
    to: email.to,
    rule: `${SECTIONS[problem.section].title}: ${SECTIONS[problem.section].text.join(" ")}`,
    place: problem.place,
    before: show(email),
    after: `${show(mail)}\n\n${SIGNATURE}`,
  }));
  const key = sorted.map(([id, { problem, mail, uses }]) => ({
    id,
    problem: problem.id,
    pageCheck: problem.check ? problem.check(mail) : null,
    uses,
  }));
  const questions = EMAILS.flatMap((email) =>
    email.problems.map((p) => ({
      problem: p.id,
      to: email.to,
      highlighted: p.quote,
      place: p.place,
      question: p.question,
    })),
  );
  writeFileSync(join(folder, "judge-questions.json"), JSON.stringify(questions, null, 2));
  writeFileSync(join(folder, "judge-edits.json"), JSON.stringify(forJudges, null, 2));
  writeFileSync(join(folder, "key.json"), JSON.stringify(key, null, 2));
  console.log(`${forJudges.length} different edits, ${questions.length} questions`);
}

if (who === "export") exportForJudges();
else play(who);
