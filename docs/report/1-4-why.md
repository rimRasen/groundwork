# Why this project

Part of [PROJECT_REPORT.md](../PROJECT_REPORT.md).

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

## 3. Objectives

1. **Turn a firm's standards into checkable rules.** A playbook of rules, each linked to a skill. Example: "client emails containing draft figures carry the draft disclaimer" trains "client communication: disclaimers".
2. **Find problems in junior work.** Check emails and workpapers against the playbook; record each problem as a **finding** and each time a rule applied as an **opportunity**.
3. **Coach instead of correcting.** Guide the junior to the fix with a hint ladder, without giving the fix away early.
4. **Measure skill honestly.** Turn checks and coaching into per-skill estimates with confidence, based mainly on first drafts.
5. **Show progression, not alerts.** Monthly skill trends and readiness reports for managers, all visible to the junior.

## 4. Users in the Product

- **Junior** (intern, apprentice, first-year staff): does the work, gets coached, sees their own progress. The user the design must win over.
- **Manager:** sees monthly progression and readiness reports for their juniors. Never sees individual mistakes.
- **Admin** (at a firm, L&D or quality): maintains the playbook and invites people.

The first setting is audit and accounting (D-006): written standards and checklists, compliance stakes, lots of interns, and a recurring intern-to-hire decision. Since there is no real firm, the project uses a fictional one with a playbook written from public guidance.
