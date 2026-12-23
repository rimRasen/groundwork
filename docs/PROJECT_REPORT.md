# Groundwork
## In-Workflow AI Coaching and Skill Development for Junior Professionals

**Working name:** Groundwork (D-005; easy to change)
**Project type:** Personal project: an enterprise-style platform built for interest, not for a course or a startup
**Builder:** solo, self-paced (D-008)
**Primary technologies:** Web application, LLMs, rules engine, learning analytics

---

## 1. Project Overview

### 1.1 Description

**Definition.** Groundwork is an in-workflow AI coaching platform for junior professionals. It reviews their work against the firm's own standards and guides them to correct their own errors with step-by-step feedback, instead of fixing the work automatically. Each review becomes evidence of skill progression that the junior and their manager can both see.

AI now does most of the entry-level work in professional firms: formatting, matching data, first drafts, summaries. That work used to be how juniors learned the job. A first-year auditor learned what a clean workpaper looks like by preparing fifty of them and having a senior send them back. A junior consultant learned how to write to a client by having a manager rewrite their emails.

When an AI tool does that work, or silently fixes it, the junior ships good-looking output without learning why it is good. They become fast at prompting and slow at judgment. Firms notice this two or three years later, when the same people are expected to review work they never learned to do.

Groundwork is an AI mentor that lives where juniors do their work. When a junior writes a client email or prepares a workpaper, Groundwork checks it against the firm's own standards (its **playbook**). When it finds a problem, it does not fix it. It asks a guiding question:

> "This email goes to a client and includes a figure from the draft report. What does the communication template say must go with draft figures?"

If the junior is stuck, the hints get more specific, one step at a time, up to showing the answer. Every exchange becomes evidence of what the junior can do on their own.

Managers never get an alert when a junior makes a mistake. Instead, they get a monthly view of how each junior's skills are developing ("compliance errors on first draft fell from 40% to 5% over the month"), and, when a hiring decision comes up, a readiness report built from that evidence, which the junior can see and comment on.

### 1.2 Vision

Juniors who use AI every day and still become experts, and firms that can see that happening.

### 1.3 Problem Statement

There is a growing gap between what juniors produce and what they understand.

- **AI removes the practice.** Tasks that built foundational skills are now done by AI, or fixed by it without explanation.
- **Feedback is slow.** Seniors review work days later, fix it themselves to meet a deadline, and the junior never sees why.
- **Errors repeat.** The same junior makes the same compliance error on many workpapers because nobody pointed it out when it happened.
- **Hiring decisions rest on impressions.** Converting an intern to a full-time hire is decided on a few reviews and on who was most visible.
- **Existing AI tools make it worse.** Writing assistants and copilots optimize for finished output. Their measure of success is "the junior didn't have to think about it".

Groundwork reverses the default: the AI's job is to make the junior able to do the work, not to do it for them.

---

## 2. Is This a Real Pain Point?

Short answer: probably. The risk is real and studied: open access to AI can raise results today and lower learning. Hints instead of answers can prevent that harm, but have not been shown to beat learning without AI. For professional writing, some evidence favours showing a good example.

Coaching software for jobs is not new. What we have not found is coaching on a junior's real work, against the firm's own rules.

### 2.1 Evidence

Checked in M1.1. Sources, numbers and limits: `docs/research/background.md`.

- **AI help can raise practice performance and lower learning.** In a field experiment with high-school maths students (Bastani et al., "Generative AI without guardrails can harm learning", PNAS 2025), students with open GPT-4 access did 48% better on practice problems and 17% worse on a later exam without it than students who never had access. A tutor version largely removed that harm. It gave hints instead of answers, and it was supplied with teacher-written solutions, common mistakes and hints for each problem. Its students did no better on the exam than students without AI. This is the closest evidence for hints.
- **For writing, showing a good example may teach more.** Closer to our tasks, a study of cover letters (Lira et al., 2026, not peer reviewed) found that people learned more from seeing an AI-improved version than from practising alone. Groundwork has to show it can do better than that (M9.4).
- **People who trust AI more report thinking less critically.** A 2025 Microsoft Research and Carnegie Mellon survey of knowledge workers (Lee et al., CHI 2025) found that higher confidence in generative AI went with less critical thinking effort, and that workers shifted from doing tasks to overseeing AI output. These are people's own reports at one moment, so they do not show cause.
- **Entry-level hiring has weakened in AI-exposed jobs in the US.** Stanford's Digital Economy Lab ("Canaries in the Coal Mine?", updated August 2026) finds employment of 22 to 25-year-olds in these jobs 19% below where it would be had it kept pace with less-exposed jobs. The authors do not claim AI is the cause, and others point to interest rates. If firms hire fewer juniors, each one may be expected to become useful faster. That last step is our assumption.
- **The learning science is older than AI, and not settled.** Tutoring systems have used step-by-step hints for decades (Cognitive Tutors). When to help and when to hold back is still an open question, which Koedinger and Aleven call the "assistance dilemma".

### 2.2 Where the idea could fail

These are design problems to solve, and the design below answers each one:

| Risk | Why it matters | Design answer |
|---|---|---|
| Juniors find it annoying | A tool that slows people down may not be used | Coaching runs only when the junior asks for a check or submits; "short on time" reveals the fix at once |
| It feels like surveillance | Juniors may hide mistakes; managers may misuse the data | No per-incident alerts; juniors see everything managers see; trends, not tallies |
| The numbers are unfair | Harder tasks produce more errors | Error rates per opportunity (per time a rule applied), with a range. This corrects for how many checks there were, not for how hard they were |
| Juniors game the metric | The number improves, the skill doesn't | The skill signal is the first draft before any Groundwork hint. It can't be changed afterwards, but it can be improved with outside help, so it is never proof of unaided skill (D-020) |
| The checker is wrong | False alarms can destroy trust | "I think this is wrong" on every finding; false-positive rate tracked per rule |
| Juniors come to depend on Groundwork instead | Write carelessly, press "Check", fix what lights up | Juniors look for problems themselves first (M5.8); practice comes back later and repeat problems are measured (M6.8); help fades as they improve (M6.7, to be tested) |
| The first draft was written by another AI | Then it shows the tool's skill, not the junior's | Never call it proof of unaided skill (D-020); train and measure reviewing AI work directly (M15) |
| A trend is only chance | A manager reads "slipping" into one unlucky email | Trends only on clear evidence (D-018, `docs/spikes/skill-signal.md`) |
| The mentor leaks the answer | Then the junior may copy without thinking | A leak guard checks every message; leak rate is the mentor's main metric |

---

## 3. Objectives

1. **Turn a firm's standards into checkable rules.** A playbook of rules, each linked to a skill. Example: "client emails containing draft figures carry the draft disclaimer" trains "client communication: disclaimers".
2. **Find problems in junior work.** Check emails and workpapers against the playbook; record each problem as a **finding** and each time a rule applied as an **opportunity**.
3. **Coach instead of correcting.** Guide the junior to the fix with a hint ladder, without giving the fix away early.
4. **Measure skill honestly.** Turn checks and coaching into per-skill estimates with confidence, based mainly on first drafts.
5. **Show progression, not alerts.** Monthly skill trends and readiness reports for managers, all visible to the junior.

---

## 4. Users in the Product

- **Junior** (intern, apprentice, first-year staff): does the work, gets coached, sees their own progress. The user the design must win over.
- **Manager:** sees monthly progression and readiness reports for their juniors. Never sees individual mistakes.
- **Admin** (at a firm, L&D or quality): maintains the playbook and invites people.

The first setting is audit and accounting (D-006): written standards and checklists, compliance stakes, lots of interns, and a recurring intern-to-hire decision. Since there is no real firm, the project uses a fictional one with a playbook written from public guidance.

---

## 5. Core Features

### 5.1 Firm, people and roles
- One organization (firm), with juniors, managers and admins. The schema allows several organizations, but the MVP runs one.
- Admins assign juniors to managers.

### 5.2 Playbook and rules
- A rule has: a plain-language statement, its source (template, checklist or standard section), the skill it trains, severity, how it is checked (deterministic or AI-judged), and one good and one bad example.
- Admins create and edit rules in the app. Later (M8), they can upload a checklist or template and approve rules the AI proposes from it.

### 5.3 Work items
- **Client emails**, written in a composer inside Groundwork.
- **Workpapers**, uploaded as spreadsheets following the fictional firm's templates (sign-offs, references, tick marks and their legend, totals, conclusion).

Later milestones bring Groundwork into real tools (M11: web email; M12: spreadsheets).

### 5.4 Checker
- Runs when the junior clicks **Check my work** or submits.
- Deterministic checks for what can be checked exactly (disclaimer present, sign-off filled, references valid, totals add up).
- AI-judged checks for what can't (tone, whether a conclusion is supported), each with a quoted span of the work and a confidence. Low-confidence findings are phrased as questions, not errors.

### 5.5 Guided coaching

For each finding, the mentor opens a short conversation in a side panel and climbs a **hint ladder** only as far as needed:

| Level | What the mentor does | Example |
|---|---|---|
| 0 · Flag | Points to where the problem is | "Take another look at the second paragraph." |
| 1 · Question | Asks a guiding question | "Suppose the client forwards this email to their bank today. What would the bank make of this number?" |
| 2 · Pointer | Points to the playbook section | "Section 3.2 of the client communication template covers this." |
| 3 · Reveal | Shows the fix and why | "Add the draft disclaimer under the figures: '…'. Draft figures can change before sign-off." |

Hard rules:
- The mentor never edits the work. The junior makes every change.
- It never gives the fix before level 3 unless the junior asks.
- Hints come from people: prepared questions and templates, shown word for word. A model only answers what the junior types, and a **leak guard** checks each answer first; a leaking one is replaced with a template (`docs/design/mentor-policy.md`).
- After a revision, the checker re-runs on that finding and the mentor confirms or continues.

Always visible:
- **Short on time — show me the fix.** Jumps to level 3. Counted as "not fixed independently", never shown to managers as an event.
- **I think this is wrong.** Disputes the finding. An admin reviews it; an upheld dispute turns the result into "correct" and counts against the rule.

### 5.6 Skills and progression
- Each finding and each opportunity becomes an **evidence event** for the rule's skill.
- Main signal: was the rule followed on the **first draft**? Secondary: which hint level the junior needed.
- Per skill: a rate, the evidence count, a likely range and a trend. "Not enough evidence yet" instead of a confident number when evidence is thin.
- A progress page for the junior, with short practice exercises for their weakest rules.

### 5.7 Manager dashboard
- Team view: skills across juniors, who is improving, rules everyone struggles with (often a sign the playbook or training is unclear).
- Junior view: per-skill trends with confidence, and examples the junior chose to share.
- No per-mistake notifications, no live feed, no raw drafts (D-013).
- A monthly summary in plain language. The backend computes every number; the AI only phrases it, and the text is checked against the numbers.

### 5.8 Readiness report
For an end-of-internship or hiring decision: skill progression over the period, strengths, what still needs support, and the evidence for each. No overall score, no hire recommendation. The junior sees it and can comment before it's final.

---

## 6. Mentor Design Principles

1. **Ask before telling.** Each level gives the least help that could unblock the junior.
2. **Help when asked.** The mentor runs on "Check my work" and on submit, not on every keystroke. Interrupting writing is irritating and would spoil the first-draft signal.
3. **Respect the deadline.** "Short on time" always works.
4. **Point to the source.** Hints refer to the firm's playbook, so juniors learn where answers live.
5. **Be honest about uncertainty.** If the checker isn't sure, the mentor asks rather than accuses.
6. **Neutral tone.** Brief and professional. No praise inflation, no scolding.
7. **The junior sees their data first.** Anything a manager can see about a junior, the junior can see.

---

## 7. Measuring Skill Honestly

- **Per opportunity, not per error.** "3 disclaimer errors" means nothing without "out of how many emails that needed one".
- **First draft is the main signal.** It shows the work before Groundwork's help. It can't show whether another AI wrote it (D-020).
- **No trend without clear evidence.** With a few checks a month, a simple 10-point rule reports a change more than half the time when nothing changed (`docs/spikes/skill-signal.md`).
- **Confidence always shown**, with a minimum amount of evidence before any number appears.
- **Rule quality is separate from junior skill.** An upheld dispute turns the junior's result into "correct" and counts against the rule. Rules that miss their accuracy target are coached but not scored (D-019).
- **Difficulty is visible.** A rule most juniors fail is flagged as a playbook or training problem, not an individual weakness.
- **Explainable method** (D-012). Every number can be explained in one sentence. It uses the raw rate per skill with its likely range; model-based methods such as Bayesian Knowledge Tracing only if they stay explainable.

---

## 8. Trust and Privacy by Design

Even as a personal project, the design should be one a real firm could use, because that is what makes the idea interesting.

- **No snitching.** No per-incident manager notifications, live feeds or raw drafts on the manager side. This is part of the data model (D-013), not a setting.
- **Symmetric visibility.** Juniors see everything managers see about them.
- **Humans decide.** Readiness reports contain evidence, not verdicts.
- **Regulation as a design check.** In the EU, AI used to evaluate workers' performance or inform hiring and promotion is classed as high-risk under the AI Act (transparency, human oversight, logging), and employee monitoring falls under GDPR and, in countries like France and Germany, works council consultation. The manager views and readiness reports would very probably count as high-risk, even without a hire recommendation, with duties from 2 December 2027. Coaching that only the junior sees probably would not, so it must stay usable without the manager side. The choices above help, but do not meet those duties by themselves (not legal advice; `docs/research/background.md`).
- **Data minimization.** Work item text is deleted after a retention period; the skill record keeps outcomes and rule ids, not documents.
- **Fictional data only.** The project uses a fictional firm, so no real client or employee data is involved.

---

## 9. Technical Architecture

### 9.1 Components

| Component | Input | Output |
|---|---|---|
| Playbook | rules written or imported by admins | versioned rules, each linked to a skill |
| Checker | work item + playbook | findings and opportunities, with evidence spans |
| Mentor | finding + conversation so far + hint level | one coaching message |
| Leak guard | mentor message + the expected fix | pass, or regenerate |
| Resolution classifier | finding + revised work item | fixed / still wrong / new problem, plus the outcome |
| Skill model | evidence events | per-skill estimates, confidence, trend |
| Reporting | skill snapshots | monthly summaries and readiness reports |

The backend owns every database write and every permission check. AI components receive data and return structured results; they never write to the database or decide who sees what.

### 9.2 How it fits together

```
 Junior's work (email / workpaper)
            │  "Check my work"
            ▼
 ┌──────────────────┐   rules   ┌─────────────┐
 │     Checker      │◄──────────│  Playbook   │
 │ deterministic +  │           └─────────────┘
 │   AI-judged      │
 └───────┬──────────┘
         │ findings + opportunities
         ▼
 ┌──────────────────┐  message  ┌─────────────┐
 │     Mentor       │──────────►│ Leak guard  │──► side panel
 │  (hint ladder)   │◄──────────│             │
 └───────┬──────────┘  retry    └─────────────┘
         │ junior revises → re-check
         ▼
 ┌──────────────────┐ evidence  ┌─────────────┐  monthly  ┌──────────────────┐
 │ Resolution       │──────────►│ Skill model │──────────►│ Junior progress  │
 │ classifier       │  events   │             │ snapshots │ Manager dashboard│
 └──────────────────┘           └─────────────┘           │ Readiness report │
                                                          └──────────────────┘
```

### 9.3 Stack (D-003, D-004)

TypeScript everywhere, in one monorepo, because the later integrations (browser extension, spreadsheet add-in) can only run JavaScript, and the rule model and checks should be written once:

| Part | Choice |
|---|---|
| `packages/core` | Rule model, deterministic checks, skill maths, zod schemas. Pure TypeScript; runs on the server, in the browser, the extension and the add-in |
| `apps/api` | Hono on Node.js; PostgreSQL with Drizzle ORM; Better Auth (organizations, roles, later single sign-on); pg-boss for jobs; ExcelJS for workpapers |
| `apps/web` | React + Vite, TanStack Router and Query, Tailwind + shadcn/ui, TipTap for the email composer |
| LLM | Vercel AI SDK with Gemini; other providers possible, a local Ollama model only if configured; structured output, streaming, record/replay for tests |
| Quality | Vitest, Playwright, Biome |

PostgreSQL's row-level security enforces organization scoping and the visibility rules (managers never see drafts or coaching threads) in the database itself, so a bug in application code can't leak them.

---

## 10. How It Gets Built

Non-AI foundation first, then AI where it can be measured. Milestones follow dependencies, not dates.

1. **Foundation (M0).** Repo, backend, database, frontend, CI.
2. **Ground truth (M1).** Read the research, write the fictional firm's playbook, build a labelled set of work items with known problems.
3. **Contracts and the risky spike (M2).** Can an LLM ask a guiding question without giving away the answer? Then fix the rule model, skill model, mentor policy, schema and API.
4. **Core platform (M3).** Users and roles, playbook admin, email composer, workpaper upload.
5. **Checker (M4).** Deterministic and AI-judged checks, measured against the labelled set.
6. **Mentor (M5).** Hint ladder, leak guard, revision loop, "short on time", disputes. This is the first point where the idea can be tried end to end.
7. **Skills (M6).** Evidence events, estimates, junior progress, simulated juniors to produce months of data.
8. **Manager side (M7).** Dashboard, monthly summary, readiness report.
9. **Playbook import (M8).** AI-proposed rules from a checklist document.
10. **Evaluation (M9).** Checker accuracy, mentor leak rate and usefulness, and an optional small learning trial.
11. **Polish and run (M10).** One-command local demo, docs.
12. **Judging the AI's work (M15).** First after the MVP: juniors review AI drafts with known problems.
13. **Beyond (M11–M14, M16).** Web email extension, spreadsheet add-in, more task types, enterprise features, learning from senior review. Optional, in any order.

---

## 11. How We'll Know It Works

### Checker
- False-alarm rate and recall per rule on held-out labelled items (targets and reasons: `docs/eval/targets.md`). Deterministic rules should be near perfect; targets for AI-judged rules are set in M1.4.
- False-positive rate from disputes during use.

### Mentor
- **Leak rate:** share of level 0–2 messages that give away the fix. Target: under 5%.
- **Relevance:** share of messages judged on-topic and useful.
- **Resolution:** share of findings fixed before level 3 (on the simulated and real tries).

### Learning (optional, M9.4)
If a few friends are willing: one group works through a sequence of tasks with the mentor, another with an assistant that fixes and explains, then both do a final task with no help. Measure first-draft errors per opportunity on that task. With a handful of people it shows a direction at most, which is fine for a personal project.

---

## 12. What Already Exists

Groundwork sits between categories; none combines coaching inside real work, a firm's own rules and manager progression data:

- **AI writing assistants and copilots** (Microsoft Copilot, Grammarly): fix or write the work.
- **AI tutoring modes** (ChatGPT study mode, Claude's learning mode, Khanmigo): ask instead of tell, but for studying, not a firm's work, and with no manager view.
- **Digital adoption platforms** (WalkMe, Whatfix): guidance on using software, not on the quality of work.
- **Learning platforms** (Docebo, Cornerstone): courses and completion tracking, away from the work.
- **Document QA tools:** find errors for reviewers; they don't coach the person who made them.

---

## 13. Risks and Limitations

- **AI accuracy.** False findings destroy trust. Deterministic checks wherever possible, confidence on AI findings, disputes, per-rule accuracy tracking, a switch to turn off any rule.
- **Answer leakage.** Leak guard on every message; leak rate as the mentor's release metric.
- **Realistic data.** No access to real firms' work. A carefully written fictional firm and work items based on public examples; if someone with audit experience is available, ask them to sanity-check the playbook.
- **Monthly trends need months of data.** Simulated juniors (M6.6) generate a realistic history so the dashboard and reports can be built and seen.
- **Integration effort.** Living inside Outlook or Excel is a large surface; the MVP uses its own workspace and integrations come later.
- **Scope creep.** It's a personal project with no deadline; the MVP below is the line to reach before anything in M11–M16.

---

## 14. MVP

1. A fictional firm with a playbook of ≥20 rules across ≥6 skills, juniors, a manager and an admin.
2. A client email composer and workpaper upload, both checked against the playbook.
3. The mentor with the four-level hint ladder, leak guard, revision loop, "short on time" and "I think this is wrong".
4. Per-skill estimates with confidence, and a junior progress page.
5. A monthly manager dashboard and readiness reports, both visible to the junior.
6. Measured checker accuracy and mentor leak rate.
7. Runs locally with one command, with demo data.

Not in the MVP: email and spreadsheet integrations, single sign-on, real data, verticals other than audit and accounting.

---

## 15. Beyond the MVP

- **M15 · Judging the AI's work (first):** juniors review realistic AI drafts with planted problems. It measures what they catch, what they wrongly flag, and whether they know when they're unsure. As AI writes more first drafts, this becomes the core skill, and no writing assistant trains it.
- **M16 · The firm learns too:** senior review notes flow back to the junior and become proposed rules.
- **M11 · Inside web email:** a browser extension that coaches in Gmail or Outlook on the web.
- **M12 · Inside spreadsheets:** an add-in for workpapers in Excel or Google Sheets.
- **M13 · More work types and settings:** summaries, data matching, a second field (consulting or legal).
- **M14 · Enterprise features:** single sign-on, several organizations, retention controls, a self-hosted model option.

---

## 16. Conclusion

AI can make juniors faster while quietly costing them practice. Groundwork keeps the speed where it matters and puts the learning back: it notices the mistake, asks the question a good senior would ask, and turns the answer into evidence the junior and the firm can both trust.
