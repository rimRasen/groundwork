# Decisions

One entry per decision. Status is `Open`, `Proposed` (has a recommendation, waiting for a yes) or `Decided`. Once `Decided`, change it only with a new entry that supersedes it.

| ID | Question | Status | Needed by |
|---|---|---|---|
| D-001 | How work is split into slices and PRs | Decided | — |
| D-002 | Repo: public or private | Decided | — |
| D-003 | Stack (backend, frontend, tooling) | Proposed | M0.2 |
| D-004 | LLM provider | Proposed | M2.1 |
| D-005 | Working name | Proposed | M0.1 |
| D-006 | First setting and task types | Proposed | M1.2 |
| D-007 | Where the mentor runs in the MVP | Proposed | M2.7 |
| D-008 | Who builds it, and at what pace | Proposed | — |
| D-009 | Languages | Open | M0.5 |
| D-010 | Mentor policy: hint ladder and hard rules | Open (contract) | M2.4 |
| D-011 | Playbook and rule model | Open (contract) | M2.2 |
| D-012 | Evidence, outcome and skill model | Open (contract) | M2.3 |
| D-013 | What managers can see, and data retention | Proposed (contract) | M2.5 |
| D-014 | "Short on time" policy | Proposed | M5.5 |
| D-015 | Where it runs | Proposed | M10.1 |
| D-016 | Readiness reports and hiring decisions | Proposed | M7.4 |

---

### D-001 · One slice = one issue = one branch = one PR
- **Status:** Decided (carried over from SkillGraph)
- **Choice:** Work is split into milestones (M0–M14) and slices (`M<n>.<k>`). Each slice is one branch and one PR (and one GitHub issue if a board is used). Several slices can be done in one session; start a new session when the chat gets long.
- **Why:** keeps diffs small and reviewable, and makes it easy to stop and pick up again weeks later.

### D-002 · Repo visibility
- **Status:** Decided (Rasen, 2026-12-10)
- **Choice:** A. Public repo.
- **Why:** an interest project and good portfolio material; branch rulesets on `main` are free on public repos, so M0.6 can require green checks.
- **Options considered:** A. Public. B. Private (keeps the idea to yourself, but `main` protected by convention only on a free plan).

### D-003 · Stack
- **Status:** Proposed
- **Proposal:** Same as SkillGraph: Python 3.12, uv, FastAPI, pydantic v2, SQLAlchemy 2 + Alembic, PostgreSQL 16 in Docker Compose, pytest, ruff, mypy; React + Vite + TypeScript; openpyxl for workpapers.
- **Why:** you already know it, and the LLM client, CI and repo conventions can be ported instead of rebuilt.

### D-004 · LLM provider
- **Status:** Proposed — confirmed by the M2.1 spike on measured results.
- **Proposal:** Gemini first, local Ollama model as fallback when the API limit is hit. Provider and model come only from configuration; prompts state rules plainly and don't work around one model's quirks.

### D-005 · Working name
- **Status:** Proposed
- **Proposal:** "Groundwork" (the foundational work juniors need to learn). Rename freely.

### D-006 · First setting and task types
- **Status:** Proposed
- **Proposal:** A fictional audit and accounting firm; two task types: client emails and workpapers.
- **Why:** written standards and checklists make rules checkable, compliance gives the mistakes weight, and emails plus workpapers cover both "writing" and "structured document" checks.
- **Alternatives:** consulting (memos and slides, less rule-bound), legal (harder to check), software (code review tools already exist).

### D-007 · Where the mentor runs in the MVP
- **Status:** Proposed
- **Proposal:** Groundwork's own web workspace (email composer, workpaper upload with a sheet view). Browser extension for web email in M11; spreadsheet add-in in M12.
- **Why:** integrations depend on third-party APIs and accounts. The core idea can be built and tried without them.

### D-008 · Who builds it, and at what pace
- **Status:** Proposed
- **Proposal:** Solo, self-paced, no deadline, with Claude Code doing much of the implementation. Milestones are ordered by dependencies, not weeks. No team process (claiming, reviews by others), no presentation, no business work.

### D-009 · Languages
- **Status:** Open
- **Options:** A. English only, with the frontend translation setup in place. B. English and French for the interface and content.
- **Recommendation:** A. Content (playbook, work items, mentor) is single-language per user, never mixed.

### D-010 · Mentor policy (contract)
- **Status:** Open. Defined in M2.4, written up in `docs/design/mentor-policy.md`.
- **Must answer:** the hint levels and what each may and may not contain; when the mentor speaks (on check and on submit only); messages per finding; tone; what counts as a leak; how several findings are handled at once (by severity, at most N open).

### D-011 · Playbook and rule model (contract)
- **Status:** Open. Defined in M2.2, written up in `docs/design/playbook.md`.
- **Must answer:** rule fields; check types and how each is declared; how a rule declares its opportunities; versioning (findings keep the rule version they were made with); the skill list for the first setting.

### D-012 · Evidence, outcome and skill model (contract)
- **Status:** Open. Defined in M2.3, written up in `docs/design/skill-model.md`.
- **Must answer:** evidence event fields; outcome types; how first-draft results and coaching outcomes combine; the estimate (proposed: smoothed per-skill rate over a rolling window, with a confidence band and a minimum evidence count); how disputes remove evidence.
- **Constraint:** any number must be explainable in one sentence.

### D-013 · What managers can see, and retention (contract)
- **Status:** Proposed
- **Proposal:** Managers see per-skill trends and rates with confidence, team aggregates, monthly summaries, readiness reports, and examples the junior chose to share. Managers never see per-incident events, live activity, raw drafts or mentor conversations. Juniors see everything managers see about them. Work item text is deleted 90 days after the item is closed; evidence events keep outcomes and rule ids, not document text.
- **Why:** the "no snitch" promise is the heart of the idea.

### D-014 · "Short on time" policy
- **Status:** Proposed
- **Proposal:** Always available on every finding. Recorded as `short_on_time`, which counts as "not fixed independently" in the skill model but is never shown to managers as an event or a count. Not configurable in the MVP.

### D-015 · Where it runs
- **Status:** Proposed
- **Proposal:** Locally with Docker Compose and a seed command. Hosting is optional and can be decided later if you want to show it to someone.

### D-016 · Readiness reports and hiring decisions
- **Status:** Proposed
- **Proposal:** A readiness report shows skill progression, strengths, areas needing support and the evidence behind each. No overall score, no hire recommendation. The junior sees it and can comment before the manager finalizes it.

---

## Technical choices log

Smaller choices made while building a slice: what, why and where. One `T-` entry each.

### T-001 · Repo files adapted from SkillGraph (M0.1)
- **What:** `CLAUDE.md`, `AGENTS.md`, `.gitignore`, `.gitattributes`, `.env.example`, `.github/pull_request_template.md` and `.claude/settings.json` adapted from SkillGraph, without its team process (board, claiming, teammate review, session hook).
- **Why:** proven conventions, trimmed to a solo project (D-008).
- **Where:** repo root.
