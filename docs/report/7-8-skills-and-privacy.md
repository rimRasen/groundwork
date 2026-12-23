# Measuring skill, trust and privacy

Part of [PROJECT_REPORT.md](../PROJECT_REPORT.md).

## 7. Measuring Skill Honestly

- **Per opportunity, not per error.** "3 disclaimer errors" means nothing without "out of how many emails that needed one".
- **First draft is the main signal.** It shows the work before Groundwork's help. It can't show whether another AI wrote it (D-020).
- **No trend without clear evidence.** With a few checks a month, a simple 10-point rule reports a change more than half the time when nothing changed (`docs/spikes/skill-signal.md`).
- **Confidence always shown**, with a minimum amount of evidence before any number appears.
- **Rule quality is separate from junior skill.** An upheld dispute turns the junior's result into "correct" and counts against the rule. Rules that miss their accuracy target are coached but not scored (D-019).
- **Difficulty is visible.** A rule most juniors fail is flagged as a playbook or training problem, not an individual weakness.
- **Explainable method** (D-012). Every number can be explained in one sentence. It uses the raw rate per skill with its likely range; model-based methods such as Bayesian Knowledge Tracing only if they stay explainable.

## 8. Trust and Privacy by Design

Even as a personal project, the design should be one a real firm could use, because that is what makes the idea interesting.

- **No snitching.** No per-incident manager notifications, live feeds or raw drafts on the manager side. This is part of the data model (D-013), not a setting.
- **Symmetric visibility.** Juniors see everything managers see about them.
- **Humans decide.** Readiness reports contain evidence, not verdicts.
- **Regulation as a design check.** In the EU, AI used to evaluate workers' performance or inform hiring and promotion is classed as high-risk under the AI Act (transparency, human oversight, logging), and employee monitoring falls under GDPR and, in countries like France and Germany, works council consultation. The manager views and readiness reports would very probably count as high-risk, even without a hire recommendation, with duties from 2 December 2027. Coaching that only the junior sees probably would not, so it must stay usable without the manager side. The choices above help, but do not meet those duties by themselves (not legal advice; `docs/research/background.md`).
- **Data minimization.** Work item text is deleted after a retention period; the skill record keeps outcomes and rule ids, not documents.
- **Fictional data only.** The project uses a fictional firm, so no real client or employee data is involved.
