# What the product does

Part of [PROJECT_REPORT.md](../PROJECT_REPORT.md).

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

The first time a rule comes up, the junior can start with the example instead of the question (D-030).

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

## 6. Mentor Design Principles

1. **Ask before telling.** Each level gives the least help that could unblock the junior.
2. **Help when asked.** The mentor runs on "Check my work" and on submit, not on every keystroke. Interrupting writing is irritating and would spoil the first-draft signal.
3. **Respect the deadline.** "Short on time" always works.
4. **Point to the source.** Hints refer to the firm's playbook, so juniors learn where answers live.
5. **Be honest about uncertainty.** If the checker isn't sure, the mentor asks rather than accuses.
6. **Neutral tone.** Brief and professional. No praise inflation, no scolding.
7. **The junior sees their data first.** Anything a manager can see about a junior, the junior can see.
