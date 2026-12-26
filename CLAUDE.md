# Project: Groundwork

## What this is
An in-workflow AI coaching platform for junior professionals (interns and first-year staff). It reviews their work (client emails and workpapers) against the firm's own standards (the playbook) and guides them to correct their own errors with step-by-step feedback (flag → guiding question → pointer to the playbook → the fix), instead of fixing the work automatically. Each review becomes evidence for per-skill estimates. Managers see monthly skill progression and readiness reports, never individual mistakes, and juniors see everything managers see. First setting: a fictional audit and accounting firm.

A personal, solo, self-paced project (D-008). Not a startup, not a graded project.

Large documents are split: an index plus parts. **Read the index, then only the part you need.**

| What | Index | Parts |
|---|---|---|
| Plan | `docs/MILESTONES.md` | `docs/milestones/M<n>.md` (slice M4.4 is in `M4.md`) |
| Decisions (private, D-017) | `DECISIONS.md` | `decisions/D-010.md`, `decisions/T-026.md` |
| Report | `docs/PROJECT_REPORT.md` | `docs/report/` |
| API contract | `docs/design/api.md` | `docs/design/api/` |
| Research | `docs/research/background.md` | `docs/research/background/` |
| Mail and spreadsheet integrations | `docs/research/integrations.md` | `docs/research/integrations/` |
| Fitting other firms | `docs/research/adaptable.md` | |
| User guide | `docs/USER_GUIDE.md` | `docs/user-guide/`, one page per role |

Spec: `docs/SPEC.md`. Terms: `docs/GLOSSARY.md`. Read any of these only when the current slice needs them. Keep new documents under about 10 KB; split one that grows past 20 KB.

## How we work (always follow)
- **Slices.** A slice is one `M<n>.<k>` entry in `docs/milestones/`: one branch, one PR (D-001). Several slices per session are fine; suggest a fresh session when the chat gets long.
- **Spec before code, tests before implementation.** Restate the slice's tasks and "Done when", write the tests first, then the smallest change that passes them.
- **Run the checks, don't assume.** Use the commands below and report real output.
- **Never weaken, skip or delete a test to make it pass.**
- **No scope creep.** No drive-by refactors, no unrequested dependencies, no work from other slices. Suggestions go in the report.
- **State choices, don't ask.** Technical judgment calls are yours: decide, record them, report them as "I chose X because Y". Ask only for `Open` items in `DECISIONS.md` and hard-to-reverse choices (schema, library between real alternatives, storage, security), with options, trade-offs and a recommendation.
- **Wording.** Describe the product in professional terms ("coaching", "guided feedback"). Never "Socratic".
- **Same approach failed twice → stop**, find the root cause, propose something different.
- **Say plainly** when something is a workaround, a guess, or untested.
- **The decisions log is private (D-017).** `DECISIONS.md` and `decisions/` are git-ignored: never commit them (no `git add -f`), and in commits, PRs and public docs refer to decisions by id (D-011, T-015) instead of copying entries.

## House rules (from MILESTONES.md, apply to every slice)
- **Junior sees it first.** Anything shown to a manager about a junior is shown to the junior too (D-013).
- **No per-incident manager alerts.** No notification, feed or view that tells a manager about a single mistake.
- **Personal data is deleted with the account.** New tables holding a person's data cascade from `users` and are added to `apps/api/test/db/delete-user.test.ts`.
- **Scoped by organization.** Every table has `organization_id` and a row-level security policy; the API sets the current user and organization per request. Never connect the app as the table owner.
- **LLM calls go through `apps/api/src/ai`.** Nothing else imports a provider package. Tests use recorded responses, never a live model.
- **Numbers are computed, never generated.** Any number in LLM-written text comes from the backend and is verified after generation.
- **The mentor never edits the junior's work** and never gives the fix before the last hint level unless asked (D-010).

## Working on a slice
**Starting** ("let's do M2.3", or "what's next?" → suggest slices whose `depends` are done):
1. `git status` (uncommitted changes → ask), `git switch main && git pull`.
2. Read that slice in `docs/milestones/M<n>.md` and its "Read first". A `depends` slice not done → say which.
3. Create the branch `m<n>.<k>-short-name`, restate the goal, tasks and "Done when" in a few lines, then start.

**Finishing:**
1. Run every check that applies and show real output. Go through "Done when" item by item.
2. Record technical choices (library, layout, pattern, default value, workaround) as a new `decisions/T-<nnn>.md` with one line in the `DECISIONS.md` index. Update "Current status" in CLAUDE.md, and its other sections if commands, architecture or conventions changed.
3. Commit `M<n>.<k>: <summary>`, push the branch, open a PR with `.github/pull_request_template.md` filled in. Merge it once CI passes (Rasen approved this for all pull requests).
4. Report: what changed and why, how the logic works (step by step for checker, mentor and skill-model slices), what's unsure, and the next 1–3 unblocked slices.

**A decision** ("let's decide D-009"): no implementation code. Explain the question, give 2–3 options with trade-offs, recommend one, record the choice in `decisions/` and the index.

## Commands
- Install: `pnpm install` (Node 22+, pnpm 12; if `corepack enable` fails without admin rights on Windows, `npm install -g pnpm`)
- Lint and format check: `pnpm lint` · fix: `pnpm format`
- Types: `pnpm typecheck`
- First time: `cp .env.example .env`
- Database: `docker compose up -d --wait db` (PostgreSQL 17 on port 5433) · migrate: `pnpm db:migrate` (also sets up the job queue; needs both database URLs) · new migration after changing `apps/api/src/db/schema.ts`: `pnpm db:generate`
- Demo in one command: `docker compose up -d db && pnpm demo` (needs no `.env` and no API key; migrates, adds what is missing, starts API and web, Ctrl+C ends both; `--rebuild-history` replaces the simulated firm)
- Demo firm: `pnpm seed firm` (people, clients, playbook; safe to run again; sign-in emails are in `apps/api/scripts/demo-people.ts`, the demo password in `demo-password.ts` beside it) · one part: `pnpm seed people`, `register` or `playbook [file]`
- Simulated juniors: `pnpm seed history` (1 to 2 minutes; a separate, simulated firm with five juniors and 4 to 6 finished months; needs both database URLs; again: replaces it; `--remove`: deletes it). Sign in as `fast@`, `steady@`, `plateau@`, `hard-rule@`, `slipping@`, `manager@` or `admin@simulated.example` with the demo password
- Month-end numbers by hand: `pnpm job snapshot --month 2026-11` (a finished month; without `--month` every missing one; safe to run again; connects as the app role). The API does this itself on the 1st of each month
- Tests: `pnpm test` (all packages; the API's tests need the database running and use `groundwork_test`) · watch: `pnpm test:watch`
- API: `pnpm --filter @groundwork/api dev` (watches) → http://localhost:8000/health
- Web: `pnpm --filter @groundwork/web dev` → http://localhost:5173 (proxies `/api` to the API) · `pnpm dev` starts API and web together
- End-to-end: `pnpm test:e2e` (Playwright; needs the database up and migrated; starts API and web itself, and creates the demo people, register and playbook; AI answers are always replayed). A test that needs evidence brings its own firm in `groundwork_test`, never the development database (`apps/web/e2e/firm-with-evidence.ts`). First time: `pnpm --filter @groundwork/web exec playwright install chromium`
- AI: one real call to check provider settings: `LLM_MODE=live pnpm --filter @groundwork/api ai:smoke` (needs `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`). Gemini is the only provider by default (D-004); don't use local models · record the answers the judging tests replay, after changing the prompt: `LLM_MODE=record pnpm --filter @groundwork/api record:judge` · the same for the mentor's replies, which also writes `docs/review/mentor-samples.md`: `LLM_MODE=record pnpm --filter @groundwork/api record:mentor` · the leak guard's second opinions, after changing its prompt or test messages: `LLM_MODE=record pnpm --filter @groundwork/api record:guard`
- Checker evaluation: `pnpm eval:checker` replays saved answers and writes `eval/results/checker-tuning.md`; `--dry-run` says how many calls recording needs, `LLM_MODE=record` makes them. Options and the held-out part: `apps/api/eval/README.md`
- Does coaching stick, for one firm: `pnpm eval:coaching --firm simulated-history` (`--rule COMM-DIS-01` for one rule). Only prints, because it is about people's coaching; what it can and can't show: `docs/eval/coaching.md`
- Labelled set: check `pnpm --filter @groundwork/api test:labels` · rebuild workpaper `.xlsx` after changing a spec: `pnpm --filter @groundwork/api build:workpapers` · the empty template people download (`apps/web/public/workpaper-template.xlsx`), after changing the layout: `pnpm --filter @groundwork/api build:template`
- AI drafts with known problems (`data/exercises/`, format in its README): check `pnpm --filter @groundwork/api test:exercises` · record the answers it replays, after changing a draft or the judging prompt: `LLM_MODE=record pnpm --filter @groundwork/api record:exercises`
- UI components: `cd apps/web && pnpm dlx shadcn@latest add <name>` (components land in `src/components/ui/`)
- Finding code: ask SpannerCG before grep or reading whole files: `spannercg explore "<symbols or question>"`, `spannercg callers <symbol>`, `spannercg impact <symbol>` (or the MCP tool `spannercg_explore`). The index is local (`.spannercg/`, git-ignored) and needs no Docker · first time: `spannercg index` · after pulling or larger changes: `spannercg sync`. It covers the main checkout only: in a git worktree, or for a file changed since the last sync, read the file itself
- Biome skips Markdown on purpose: the docs keep their hand-written layout (T-005).

## Architecture
- Sign-in: Better Auth, on its own database connection (`apps/api/src/auth/auth.ts`). Every other query for a signed-in person goes through `asPerson` (`apps/api/src/db/request.ts`), which sets the user and organization that row-level security reads. Routes name the allowed roles with `signedIn(auth, ...roles)` (`apps/api/src/http.ts`).
- First passwords (D-031): while `accounts.own_password_at` is empty the password is one an admin set, and `signedIn` refuses every route with `password_change_required`; `signedInAtAll` is only for `GET /me`, `GET /me/password-resets` and `POST /me/password`. Each reset leaves a row in `password_resets`, written with it, that only the person reads (D-032). The web app leads to `/first-password`. Seeded people count as having chosen (`apps/api/src/people/seed.ts`); `acceptDemoPasswords` does it for those from before.
- Before every route (`apps/api/src/app.ts`, M10.2): changes from another origin are refused, no request above 3 MB is read, answers aren't cached. Of Better Auth only signing in and out are open, and changing the password through a route of ours. Outside production the API and the database answer this computer only.
- A new route fails `apps/api/test/other-firm.test.ts` until it is listed there with how somebody else would call it. What was checked for privacy and security, and the known limits: `docs/qa/security-checklist.md`.
- A script to walk through every flow by hand, with the last results, and the open problems by how much they hurt: `docs/qa/README.md`, `docs/qa/known-issues.md`.
- What waits for a person (M9.3): `GET /me/waiting` (`apps/api/src/evidence/waiting.ts`), one quiet line on "Team" and "My work" (`apps/web/src/components/waiting.tsx`). It never says what something is about, never comes from a junior's work, and doesn't log a view. When a report can be made final is written there a second time, beside `finalizeReport` and its trigger: change all three together; a test compares them.
- Uploaded sheets are read in one process with limits of its own (`apps/api/src/work/excel-worker.mjs`, plain JavaScript so that Node can start it): a tiny file can make ExcelJS use all memory, and in a thread that can still end the API.
- Web pages for signed-in people live under `apps/web/src/routes/_signed-in/`. `apps/web/src/session.ts` holds each role's navigation; a page names its roles with `onlyFor`. Requests go through `answer()` (`apps/web/src/api.ts`), and a `not_signed_in` answer anywhere leads back to login. `/status` shows whether the API and database are up.
- Only `apps/api` writes to the database; `apps/web` talks to it through the typed Hono client.
- Background jobs run inside the API with pg-boss (`apps/api/src/jobs`). A job is a plain function that takes the current time and uses `asSystem` (`apps/api/src/db/request.ts`), one organization at a time. The daily retention job clears old work text; the monthly snapshot job freezes the numbers managers read (`docs/design/schema.md`).
- Work that outlives its request (the model's part of a check) runs in the API process through `apps/api/src/background.ts`, which logs errors and is waited for at shutdown.
- A composer saves an email only through `apps/web/src/components/work/autosave.ts`, which never overwrites text saved in another tab and keeps unsaved text in the browser tab. Each save names the version it is based on (`updatedAt`); the API refuses it if there is a newer one. What needs the newest text saved first (a check, a submit) waits for its `settle()`, which saves and then looks for a newer version.
- A draft can be deleted until its first check (`deleteDraft` in `apps/api/src/work/work-items.ts`). Only the API refuses it later: the database's policy lets juniors delete any work of their own.
- Following a saved workpaper (M3.9): `apps/web/src/components/work/follow-file.ts` decides everything without React (what is a new save, what is tried again, what ends it); `use-following.ts` connects it to the page, whose `hold` says what a new version would disturb. The browser's file handle is only in the tab's memory: never store it, never ask to write. A check waits for its `settle()`, like the composer's. `PUT /work-items/:id/workpaper` refuses a version that doesn't follow on the stored one, if `updatedAt` is sent. Its browser test needs files outside `AppData`, where Chrome reads nothing.
- Findings are marked by place only (`apps/web/src/components/work/marks.ts`): a mark moves along with its words and goes away once they change. In a box to write in, the marks lie on a layer behind it (`marked-text.tsx`).
- Marks after a new version of a workpaper (M3.10, `docs/design/marks.md`): `apps/api/src/checker/still-there.ts` compares the checked version with the newest and never runs a rule again. A new check function or AI-judged rule needs an entry there (until then any change takes its marks away, and a test names it), and so does an AI-judged rule whose words changed. The answer is `newVersion` in the junior's `CheckView`. The page takes in a new sheet only through `check.takeIn()`, so that the sheet and its marks change together.
- The mentor panel (`apps/web/src/components/work/mentor-panel.tsx`) reads the same query as the check. Everything a junior does in a conversation goes through `check.act()` (`use-check.ts`): it stores the `CheckView` it gets, or reads the check again when another answer came in between. `use-conversations.ts` decides what each finding's mark does; the pages only draw it.
- The rule form (`apps/web/src/components/playbook/rule-form.ts`) names each field by its path in the rule, the path the API refuses it with. A new setting in `CHECK_PARAMS` needs a line in its `PARAMS`; a test compares the two.
- Who gets people's text is `textGoesTo` in `GET /me`, from the configured providers (`COMPANIES` in `apps/api/src/ai/providers.ts`; a new provider needs a line). `where-text-goes.tsx` says it beside whatever sends text.
- AI components never write to the database and never decide who sees what. They return zod-validated results; services persist them.
- The AI drafts juniors practise on are files in `data/exercises/`, never rows in the database. The app reads them through `apps/api/src/exercises/exercises.ts` only: `draftOf` is what a junior may see, `answerOf` holds the planted problems and refuses to become JSON. A test lists the code that may use them.
- Practice on AI drafts (M15.2) is apart from real work: its own tables, `apps/api/src/draft-reviews` (besides the recording script the only code that uses `apps/api/src/exercises`; a test holds the list), `apps/web/src/components/exercises`. `answerOf(...).reveal()` only for a finished review. Places are marked with `apps/web/src/components/marking`, which knows nothing about right or wrong.
- Looking before the first check (M5.8, `apps/api/src/self-review/`): the junior's marks come with the request for the first check and are stored in its transaction, so they are always about the checked text. `compare.ts` uses the places of `draft-reviews/match.ts`. Only the junior's own `CheckView` shows them; the one other use is the order in which conversations open (`byPriority`). In the web app `use-look-first.ts` holds the marks until then.
- Help that fades (M6.7, `docs/design/fading.md`): `helpStep` in `packages/core/src/skills/fading.ts` calculates a step per skill; `apps/api/src/fading/less-help.ts` stores it with the first check of a piece of work (`less_help`), and `heldBack` there is the one place that decides what isn't shown. `check-view.ts` leaves that out of the answer, `openNext` opens no conversation about it, and submitting is refused until the junior saw it or insists. Critical rules are never held back. "Show me everything" deletes the rows. Evidence doesn't depend on any of it, and managers and admins never learn of it.
- The junior's numbers about those reviews (M15.3, `docs/design/judgment.md`): `packages/core/src/skills/judgment.ts` calculates, `apps/api/src/draft-reviews/judgment.ts` reads the first finished review of each draft, and `GET /me/judgment` is the only way to them. Never for managers or admins without a new decision; `apps/api/test/judgment.test.ts` and `exercises.test.ts` check it. Of the evidence it reads only `countOwnRules`.
- The mentor's words are content, not labels: every fixed sentence is in `apps/api/src/mentor/words.ts`, what is said about one rule (why, what to look for, what it is about) in `reasons.ts` beside it, prepared questions are in the playbook. The API sends them as text. A new rule in the playbook needs an entry in `reasons.ts`; `words.test.ts` fails until then.
- The first time a rule comes up (D-030), a junior may start with the worked example: `firstMeetings` in `apps/api/src/mentor/threads.ts` decides it from the stored messages, and nothing else is stored.
- Evidence events (`docs/design/skill-model.md`) are written only by `apps/api/src/evidence/evidence.ts`, in the transaction of what caused them: `recordFirstDraft` when the first check stores results, `recordCoaching` after every change of a conversation's outcome, `correctFirstDraft` for an upheld dispute (acting as the system).
- Disputes and rule health (M8.3) are for admins only: `apps/api/src/disputes/`. The queue never says whose work it is; a decision locks the work item, changes the dispute, conversation, evidence and months in one transaction, and is final. Counts per rule come from `app_rule_health` in the database, which holds back what fewer than 5 juniors would show.
- Missed problems (M8.4, `apps/api/src/missed/`; `docs/design/api/missed-problems.md`): a junior, or a manager about shared work, reports what the checker didn't find; it never touches evidence, and the junior sees every report. An admin accepts one with a made-up example, stored in `checker_examples` only if the current checker fails it (`example.ts`). `copied.ts` refuses text that repeats the work.
- The demo (M10.1, `apps/api/demo/`): `prepare.ts` decides the order and what is skipped, and never changes what is there; `settings.ts` fills in the addresses of `docker-compose.yml` when `.env` has none, for this computer only. The email it prepares must stay word for word the one whose AI answers are saved.
- Simulated history (`apps/api/simulation`): `plan.ts` decides what happens, from a fixed seed; `history.ts` does it through the services on a connection with another time (`clock.ts`). So ask the database for the time with `now()` or `clock_timestamp()`, not `current_date`, which can't be simulated. A new rule in the playbook needs a right and a wrong part in `work.ts`, and one the model judges also a line in `judge.ts`; `work.test.ts` fails until then.
- Skill numbers are calculated by pure functions in `packages/core/src/skills`, unrounded; days and months are text in UTC. `apps/api/src/evidence/progress.ts` reads the events, never `not_scored` ones: `estimateSkills` takes any window, for the live view and the snapshots (M6.3). Only `apps/web/src/components/progress/sentences.ts` rounds; it turns an estimate into its sentences. The junior's page (`routes/_signed-in/progress.tsx`) draws them.
- Whether a coached problem came back (M6.8): pure functions in `packages/core/src/skills/lasting.ts`, over the histories that `apps/api/src/evidence/lasting.ts` reads. Only the junior (`GET /me/lasting`) and the owner's report (`apps/api/eval/coaching.ts`) use them, never anything for managers or admins. `apps/api/simulation/forgetting.ts` has juniors with a known forgetting rate to check them with.
- What managers get (M7.1) comes from `apps/api/src/evidence/manager-view.ts`: `managerView` makes the answer for the manager and for the junior's "What my manager sees", so change it once, for both. It reads `skill_snapshots` and two database functions (`app_shared_examples`, `app_hard_for_everyone`), never evidence or work. A new field fails `apps/api/test/manager-visibility.test.ts` until it is listed there.
- Below 5 checks no manager answer has the number of problems, nor a total that gives it away: `packages/core/src/skills/small-counts.ts` decides, `toldEstimate` and `toldContent` (`reports.ts`, on every reading, also of final reports) leave it out. `skillsIn` and stored reports have all counts, so never answer with them directly.
- `apps/web/src/components/manager-view/manager-view.tsx` draws that answer for both (`/team/$id` and `/manager-view`). It isn't told who is looking; what only one of them needs belongs in the route around it. The junior shares submitted work with `sharing.tsx` on the work's page, and its preview is the component the manager gets (`shared-work.tsx`).
- What stands before a person's numbers is `HowToRead` (`apps/web/src/components/folded.tsx`), for the team, the manager and the junior: one line that always shows, the rest folded. A wide table for admins becomes cards on a small screen with `components/as-cards.ts`.
- The web app has the playbook for admins and, to read, for managers. Not for juniors: the API still sends them the examples, which are the mentor's last hint (known issue 19).
- The team page (M7.2, `apps/web/src/components/team/`) draws the frozen numbers of all of a manager's juniors. A cell shows nothing that the junior's own page doesn't say; a test compares the two. Both pages read a month through `MonthOf` (`components/manager-view/month-of.tsx`).
- Readiness reports (`apps/api/src/evidence/reports.ts`) read only `skill_snapshots` and, as a yes or no per skill, whether at least half of the juniors find a rule in it hard (D-029); live until the report is final. Which skills are named: `packages/core/src/skills/readiness.ts`. The steps are enforced by a trigger too (final only after the junior's "I'm done" or 7 days, and what an unanswered question holds back, D-030): change `reports.ts` and the trigger together. A deleted draft leaves a row in `deleted_drafts`, written by a trigger. What writes or freezes a junior's months first locks their `members` row (`lockMember`, or `app_lock_junior` for a manager).
- The report's pages (M7.6, `apps/web/src/components/reports/`): `report-view.tsx` draws a report for both readers and isn't told who is looking. `next-step.tsx` (manager) and `my-comments.tsx` (junior) stand outside of it; both read the report again before they send, because the API can't tell that the page was outdated. `paper.tsx` has what only the print shows. Where a change is the reason for a statement, the later months come first with their own label (D-033), which `tellChange` in `readiness.ts` calculates on every reading.
- Who looked (M7.7): `apps/api/src/evidence/view-log.ts` logs a manager's `GET /team/juniors/:id` and `GET /reports/:id` in the transaction that reads them, so call those only when a manager really opens the page (the form for a new report uses `/months`). Questions about a number: `questions.ts` reads them for both pages, `asking.ts` asks and answers. In the web app `components/questions/`: `questions.tsx` is part of what both read, `ask.tsx`, `answer.tsx` and `seen-by.tsx` stand around it.
- Every finding cites its rule (with version) and an evidence span.
- Visibility (D-013) is enforced twice: in API handlers and by row-level security in PostgreSQL. The tables and who sees what: `docs/design/schema.md`. A new table needs policies, a place in `test/db/fixture.ts`, and its text columns in `WORK_TEXT_COLUMNS` or `NOT_WORK_TEXT`.

## Conventions
- TypeScript strict everywhere; zod for all data crossing a boundary (API, LLM output, files).
- `packages/core` has no I/O and no Node-only imports, so it runs in browsers and add-ins.
- Errors: domain errors in services; HTTP mapping only in the API's error handler. Log errors with `logError` or `reasonOf` (`apps/api/src/errors.ts`): a failed query's message contains people's work.
- The user guide writes what is on the screen in bold, word for word, with "…" for a filled-in value, and uses bold for nothing else. `apps/web/src/user-guide.test.ts` compares it with `en.json`: after renaming a button, change the guide too. Say who sees something only after checking the code.
- No user-visible text hard-coded: interface text in `apps/web/src/locales/en.json` (English only, D-009), used with `t("key")`; keys are type-checked. The API returns codes plus data.
- Config from environment variables, documented in `.env.example`: core API settings are validated at startup (`apps/api/src/config.ts`); LLM settings are separate (`apps/api/src/ai/settings.ts`), so scripts can use the AI client without a database. Secrets never in code, tests, logs or commits.
- Tests next to the code (`*.test.ts`) or under `apps/api/test/`. Fictional data only.
- Branches `m<n>.<k>-short-name`. Commits `M<n>.<k>: <imperative summary>`.

## Do not touch without asking
- `.env`, `.env.*` (except `.env.example`); `data/labelled/` (the ground truth evaluations are measured against)
- Existing migrations in `apps/api/drizzle/` (add new ones)
- Contracts once `Decided` in `DECISIONS.md` (playbook model, skill model, mentor policy, schema)

## Current status
M0 (Foundation) done. Also done: M1.1 (except trying other tutors, which needs accounts), M1.2, M1.3, M1.4, M2.2, M2.3, M2.4, M2.5, M2.6, M2.7, M2.8, M2.9 (with simulated juniors), M3.1, M3.2, M3.3, M3.4, M3.5, M3.6, M3.7, M3.8, M3.9 (not tried with real Excel), M3.10, M4.1, M4.2, M4.3, M4.4, M4.5, M4.6, M5.2, M5.3, M5.4, M5.5, M5.6, M5.8, M6.1, M6.2, M6.3, M6.4, M6.6, M6.7, M7.1, M7.2, M7.3, M7.4, M7.6, M7.7, M8.3, M8.4, M9.3 (with a simulated first-time user), M10.1, M10.2, M10.3, M14.5, M15.1, M15.2, M15.3. M5.1 is done except that a person must read the samples (`docs/review/mentor-samples.md`). M2.1 is done except that a person must confirm the hint labels. M1.5 is done with AI labels only, which stay provisional (D-026). M6.8 is done except the practice items, which need M6.5. M12.1 is decided (D-035: our page follows the saved file; the Excel add-in stays open for later). M11.1 is researched (`docs/research/integrations.md`), and its decision is still open. M4.7 is begun: `pnpm eval:checker` exists, but nothing was measured on the held-out part, so no rule of the demo firm is scored. Not all answers for its practice half are saved yet, so `eval:checker` prints no report until they are recorded. WP-CONC-04 is switched off, because it flagged good conclusions too (`docs/design/playbook.md`). The rest of M4 and later not started.
