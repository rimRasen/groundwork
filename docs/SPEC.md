# Groundwork — Spec v0.5

Bump the version and add a line to the changelog at the bottom when this changes.

## Goal
Groundwork is an in-workflow AI coaching platform for junior professionals (interns and first-year staff). It checks their work (client emails and workpapers) against the firm's own standards, and instead of fixing problems it coaches the junior to fix them with a hint ladder: flag, guiding question, pointer to the playbook, and only then the answer. Each check and each coaching exchange becomes evidence for a per-skill estimate. Managers get monthly skill progression and readiness reports for hiring decisions, never alerts about individual mistakes, and juniors see everything managers see. First setting: a fictional audit and accounting firm (D-006).

## Non-goals (MVP)
- No auto-fixing. The mentor never edits the junior's work.
- No senior review of submitted work in the MVP (D-021; planned in M16).
- No detection of AI-written text (D-020).
- No per-incident manager alerts, live activity feeds or manager access to raw drafts (D-013).
- No overall "employability" score and no hire / no-hire recommendation (D-016).
- No email or spreadsheet integrations (M11, M12). Work happens in Groundwork's own workspace (D-007).
- No real client, firm or employee data.
- No single sign-on, billing or several organizations in use at once (the schema allows them; M14).

## Constraints
- Personal project, solo and self-paced, no deadline (D-008). The MVP is the line to reach before anything else in M11–M16 (M15.1 and M15.2 are part of it, D-025).
- Free tools and free or local LLMs by default (D-004).
- The backend owns validation, permissions and every database write. AI components receive data and return structured results; they never write or decide visibility.
- All LLM calls go through one provider interface, with recorded responses for repeatable tests and evaluation. Nothing is tuned to one model.
- Every finding cites its rule and an evidence span. Every number in a report is computed by the backend, never written by the LLM.
- Error rates are always per opportunity and always shown with how much evidence they rest on.
- Every table holding a person's data cascades from `users`, so deleting an account removes everything.
- Every row carries an `organization_id`, and PostgreSQL row-level security scopes every query by it and enforces manager visibility (D-013), so M14 doesn't need a rewrite.
- TypeScript everywhere (D-003). Deterministic checks are pure functions in `packages/core`, so the same checks can run in the browser, the extension and the add-in.

## Interfaces
| Module | Input | Output |
|---|---|---|
| Playbook | rules created or imported by an admin | versioned `Rule` records, each linked to one `Skill` |
| Checker | `WorkItem` + active playbook | `Finding` records (rule, location, evidence span, confidence) + `Opportunity` records |
| Mentor | finding + thread so far + target hint level | one `MentorMessage` (level, text, playbook reference) |
| Leak guard | mentor message + expected fix | pass / fail with reason |
| Resolution classifier | finding + revised work item | `fixed` / `still_wrong` / `new_problem`, and on close an `Outcome` |
| Skill model | `EvidenceEvent`s | per junior per skill: rate, evidence count, likely range, trend |
| Reporting | skill snapshots | `MonthlySummary`, `ReadinessReport` (numbers computed, LLM phrases only) |

A rule followed on the first draft is a `first_draft: correct` event, not an outcome. Coaching outcomes (`docs/design/skill-model.md`): `fixed_after_flag`, `fixed_after_question`, `fixed_after_pointer`, `revealed`, `short_on_time`, `overridden`, `disputed_upheld`, `disputed_rejected`.

## Definition of done (MVP)
0. The coaching has been tried with simulated juniors and what it showed is fixed (M2.9: "change"). No real person has tried it, and nothing may claim otherwise.
1. The fictional firm is set up with a playbook of ≥20 rules across ≥6 skills, juniors, a manager and an admin.
2. A junior writes a client email and uploads a workpaper; "Check my work" returns findings that cite rules and evidence.
3. For each finding the mentor coaches with the hint ladder; no message before level 3 gives away the fix unless the junior asked; "short on time" and "I think this is wrong" work.
4. The junior revises, the finding is re-checked, the outcome is recorded, and the junior's progress page updates.
5. The manager sees a monthly team and individual skill view with confidence and generates a readiness report; the junior sees both and can comment on the report. No per-incident alert exists anywhere.
   Juniors can look for problems before checking (M5.8), help fades as they improve (M6.7), and repeat problems after coaching are measured (M6.8).
6. Checker recall and false-alarm rate per rule, and the mentor's leak rate and relevance, are measured and written down with their likely ranges, on enough examples to fail (M1.5).
7. A junior reviews an AI-written draft with planted problems and sees what they caught, missed and wrongly marked (M15.1, M15.2).
8. `docker compose up -d db && pnpm demo` gives a working demo with months of simulated history.

## Changelog
- v0.6: reviewing AI drafts is part of the MVP (D-025); the coaching was tried with simulated juniors instead of people.
- v0.5: trends only on clear evidence, unreliable rules coached but not scored, no claim of unaided work, no senior review in the MVP (D-018 to D-021); engagements record when the audit report was signed (D-022).
- v0.4: early tryout, self-review, fading help, repeat-problem measure, enough labelled examples; M15 and M16 added; outcome list matches the skill model.
- v0.3: TypeScript stack and row-level security (D-003).
- v0.2: personal, solo, self-paced project; no team, deadline, business or presentation scope.
- v0.1: first draft from the project report.
