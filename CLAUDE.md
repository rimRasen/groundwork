# Project: Groundwork

## What this is
An in-workflow AI coaching platform for junior professionals (interns and first-year staff). It reviews their work (client emails and workpapers) against the firm's own standards (the playbook) and guides them to correct their own errors with step-by-step feedback (flag → guiding question → pointer to the playbook → the fix), instead of fixing the work automatically. Each review becomes evidence for per-skill estimates. Managers see monthly skill progression and readiness reports, never individual mistakes, and juniors see everything managers see. First setting: a fictional audit and accounting firm.

A personal, solo, self-paced project (D-008). Not a startup, not a graded project.

Report: `docs/PROJECT_REPORT.md`. Spec: `docs/SPEC.md`. Plan: `docs/MILESTONES.md`. Decisions: `docs/DECISIONS.md`. Terms: `docs/GLOSSARY.md`. Read those only when the current slice needs them.

## How we work (always follow)
- **Slices.** A slice is one `M<n>.<k>` entry in `docs/MILESTONES.md`: one branch, one PR (D-001). Several slices per session are fine; suggest a fresh session when the chat gets long.
- **Spec before code, tests before implementation.** Restate the slice's tasks and "Done when", write the tests first, then the smallest change that passes them.
- **Run the checks, don't assume.** Use the commands below and report real output.
- **Never weaken, skip or delete a test to make it pass.**
- **No scope creep.** No drive-by refactors, no unrequested dependencies, no work from other slices. Suggestions go in the report.
- **State choices, don't ask.** Technical judgment calls are yours: decide, record them, report them as "I chose X because Y". Ask only for `Open` items in `docs/DECISIONS.md` and hard-to-reverse choices (schema, library between real alternatives, storage, security), with options, trade-offs and a recommendation.
- **Wording.** Describe the product in professional terms ("coaching", "guided feedback"). Never "Socratic".
- **Same approach failed twice → stop**, find the root cause, propose something different.
- **Say plainly** when something is a workaround, a guess, or untested.

## House rules (from MILESTONES.md, apply to every slice)
- **Junior sees it first.** Anything shown to a manager about a junior is shown to the junior too (D-013).
- **No per-incident manager alerts.** No notification, feed or view that tells a manager about a single mistake.
- **Personal data is deleted with the account.** New tables holding a person's data cascade from `users` and are added to `tests/db/test_delete_user.py`.
- **Scoped by organization.** Every table has `organization_id`; every query filters by it.
- **LLM calls go through `app/llm`.** Tests use recorded responses, never a live model.
- **Numbers are computed, never generated.** Any number in LLM-written text comes from the backend and is verified after generation.
- **The mentor never edits the junior's work** and never gives the fix before the last hint level unless asked (D-010).

## Working on a slice
**Starting** ("let's do M2.3", or "what's next?" → suggest slices whose `depends` are done):
1. `git status` (uncommitted changes → ask), `git switch main && git pull`.
2. Read that slice in `docs/MILESTONES.md` and its "Read first". A `depends` slice not done → say which.
3. Create the branch `m<n>.<k>-short-name`, restate the goal, tasks and "Done when" in a few lines, then start.

**Finishing:**
1. Run every check that applies and show real output. Go through "Done when" item by item.
2. Record technical choices (library, layout, pattern, default value, workaround) in the "Technical choices log" in `docs/DECISIONS.md`. Update CLAUDE.md if commands, architecture or conventions changed.
3. Commit `M<n>.<k>: <summary>`, push the branch, open a PR with `.github/pull_request_template.md` filled in. Rasen merges.
4. Report: what changed and why, how the logic works (step by step for checker, mentor and skill-model slices), what's unsure, and the next 1–3 unblocked slices.

**A decision** ("let's decide D-009"): no implementation code. Explain the question, give 2–3 options with trade-offs, recommend one, record the choice in `docs/DECISIONS.md`.

## Commands
(Filled in by M0.2–M0.6.)

## Architecture
```
frontend/  (React + Vite + TS)  ->  backend/app/api  (FastAPI: auth, validation, permissions, ALL db writes)
                                         |
        backend/app/playbook   (rules, versions, skills)
        backend/app/checker    (deterministic + AI-judged checks → findings, opportunities)
        backend/app/mentor     (hint ladder, prompts, leak guard, resolution)
        backend/app/skills     (evidence events, estimates, snapshots)
        backend/app/reports    (monthly summaries, readiness reports)
                                         |
        backend/app/db  (SQLAlchemy, PostgreSQL)      backend/app/llm  (provider interface + record/replay)
backend/eval  (checker and mentor evaluation)    data/  (fictional firm, playbook, labelled work items)
```
- AI components never write to the database and never decide who sees what. They return validated pydantic results; services persist them.
- Every finding cites its rule (with version) and an evidence span.

## Conventions
- Python 3.12, type hints everywhere, pydantic v2 for all data crossing a boundary (API, LLM output).
- Errors: domain exceptions in services; HTTP errors only in `app/api`.
- No user-visible text hard-coded: interface text in `frontend/src/locales/`; the backend returns codes plus data.
- Config from environment variables (`.env.example`). Secrets never in code, tests, logs or commits.
- Tests under `backend/tests/` mirroring `app/`. Fictional data only.
- Branches `m<n>.<k>-short-name`. Commits `M<n>.<k>: <imperative summary>`.

## Do not touch without asking
- `.env`, `.env.*` (except `.env.example`); `data/labelled/` (hand-labelled ground truth)
- Existing Alembic migrations (add new ones)
- Contracts once `Decided` in `docs/DECISIONS.md` (playbook model, skill model, mentor policy, schema)

## Current status
Milestone: M0 (Foundation). M0.1 done: repo created.
