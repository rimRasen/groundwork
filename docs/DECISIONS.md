# Decisions

One entry per decision. Status is `Open`, `Proposed` (has a recommendation, waiting for a yes) or `Decided`. Once `Decided`, change it only with a new entry that supersedes it.

| ID | Question | Status | Needed by |
|---|---|---|---|
| D-001 | How work is split into slices and PRs | Decided | — |
| D-002 | Repo: public or private | Decided | — |
| D-003 | Stack (backend, frontend, tooling) | Decided | — |
| D-004 | LLM provider | Proposed | M2.1 |
| D-005 | Working name | Proposed | M0.1 |
| D-006 | First setting and task types | Proposed | M1.2 |
| D-007 | Where the mentor runs in the MVP | Proposed | M2.7 |
| D-008 | Who builds it, and at what pace | Proposed | — |
| D-009 | Languages | Decided | — |
| D-010 | Mentor policy: hint ladder and hard rules | Open (contract) | M2.4 |
| D-011 | Playbook and rule model | Decided (contract) | — |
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
- **Why:** an interest project and good portfolio material; branch rulesets on `main` are free on public repos, so M0.7 can require green checks.
- **Options considered:** A. Public. B. Private (keeps the idea to yourself, but `main` protected by convention only on a free plan).

### D-003 · Stack
- **Status:** Decided (Rasen asked Claude to choose, 2026-12-10). Replaces the first proposal, which copied SkillGraph's Python stack.
- **Choice:** TypeScript everywhere, in a pnpm monorepo:
  - `packages/core`: rule model, deterministic checks, skill maths, shared zod schemas. Pure TypeScript, no I/O, runs on the server, in the browser, and later in the extension and add-in.
  - `apps/api`: Hono on Node.js 22+; PostgreSQL 17 with Drizzle ORM and row-level security; pg-boss for jobs; Better Auth (organization plugin; SSO plugin later); Vercel AI SDK for LLM calls; ExcelJS for workpapers.
  - `apps/web`: React + Vite, TanStack Router and Query, Tailwind + shadcn/ui, TipTap for the email composer, i18next.
  - Tooling: zod, Vitest, Playwright, Biome.
  - Later: WXT for the browser extension (M11), Office.js or Apps Script for the spreadsheet add-in (M12).
- **Why:**
  - The later integrations (browser extension, spreadsheet add-in) can only be JavaScript/TypeScript; one language means the rule model and checks are written once and shared.
  - The product's weight is in the interface (highlights in text and cells, the coaching panel, dashboards), not in data science.
  - PostgreSQL stays on its own merit: row-level security enforces organization scoping and "managers never see drafts" (D-013) in the database, not only in application code.
  - Better Auth covers organizations, roles and later single sign-on without a rewrite; the AI SDK covers Gemini, Ollama and paid providers behind one interface with structured output and streaming.
- **Trade-offs accepted:** no code reuse from SkillGraph; TypeScript instead of the Python Rasen knows better (Claude Code writes most of the code).
- **Known risk:** ExcelJS has had no release since December 2024. Reading `.xlsx` is stable, so it is acceptable; if it breaks, the parser sits behind one function in `apps/api` and can be swapped.

### D-004 · LLM provider
- **Status:** Proposed — confirmed by the M2.1 spike on measured results.
- **Proposal:** Gemini first, local Ollama model as fallback when the API limit is hit, both through the Vercel AI SDK (D-003). Provider and model come only from configuration; prompts state rules plainly and don't work around one model's quirks.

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
- **Status:** Decided (Claude, 2026-12-10, under Rasen's "continue working on the milestones"; took the recommendation, easy to overturn)
- **Choice:** A. English only, with the translation setup in place (M0.6). Adding French later is a `fr.json` file plus a language switcher.
- **Options:** A. English only, with the frontend translation setup in place. B. English and French for the interface and content.
- **Recommendation:** A. Content (playbook, work items, mentor) is single-language per user, never mixed.

### D-010 · Mentor policy (contract)
- **Status:** Open. Defined in M2.4, written up in `docs/design/mentor-policy.md`.
- **Must answer:** the hint levels and what each may and may not contain; when the mentor speaks (on check and on submit only); messages per finding; tone; what counts as a leak; how several findings are handled at once (by severity, at most N open).

### D-011 · Playbook and rule model (contract)
- **Status:** Decided (proposed by Claude in M2.2; merging its PR is Rasen's approval). Owner: Rasen.
- **Choice:** the `groundwork-playbook/1` format in `docs/design/playbook.md`, validated by `packages/core/src/playbook/`. Key points: a fixed vocabulary (conditions, locations, check functions) tied to work types; opportunities defined by `scope` + `when` (+ `judged` for AI rules); versions kept by the database from content changes, not written in the file; unknown fields rejected.
- **Why:** rules are data that admins and the AI (M8) will write, so mistakes must be caught on load, with every problem listed at once.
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

### T-002 · Two database roles from the start (D-003)
- **What:** migrations run as the owner role; the app connects as a restricted role without `BYPASSRLS`.
- **Why:** row-level security does not apply to table owners or superusers, so the app must never connect as one.
- **Where:** M0.4 (`docker-compose.yml` init script, `apps/api/src/db/`).

### T-003 · Workspace layout and TypeScript settings (M0.2)
- **What:** pnpm workspace (`apps/*`, `packages/*`); one `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, bundler resolution, no emit); each package type-checks itself with `tsc`. `packages/core` exports its TypeScript source directly (no build step), since every consumer is bundled or run by Vite/Vitest.
- **Why:** catches the most bugs at compile time; no build step to keep in sync while everything is internal.
- **Where:** root, `packages/core/package.json`.

### T-004 · TypeScript 7 and Node 22 types (M0.2)
- **What:** the install picked up TypeScript 7.0 (the native compiler); `@types/node` pinned to 22 to match `engines` and `.nvmrc`.
- **Why:** types for a newer Node would allow APIs that don't exist at runtime.
- **Where:** root `package.json`.

### T-005 · Biome for code and JSON, not Markdown (M0.2)
- **What:** Biome lints and formats TypeScript and JSON with 2-space indent and 100-character lines; Markdown is excluded.
- **Why:** Biome's Markdown formatting adds blank lines after headings and rewrites tables, which breaks the milestone format that SkillGraph's board script parses and churns hand-written docs.
- **Where:** `biome.json`.

### T-006 · LF line endings in the repo (M0.2)
- **What:** `.gitattributes` sets `* text=auto eol=lf`.
- **Why:** on Windows, Git converted files to CRLF, which Biome and CI on Linux would flag as changes.
- **Where:** `.gitattributes`.

### T-007 · pnpm installed per user (M0.2)
- **What:** `corepack enable` needs admin rights on Windows (it writes to `C:\Program Files\nodejs`), so pnpm was installed with `npm install -g pnpm` into the user's npm folder. `packageManager` in `package.json` still pins the version for anyone using corepack.
- **Where:** README, CLAUDE.md commands.

### T-008 · API skeleton conventions (M0.3)
- **What:** `createApp()` builds the Hono app (so tests get a fresh app and call it in memory with `app.request`); `server.ts` only starts it. Error responses are `{ "error": { "code": "..." } }`: codes, never sentences. Unexpected errors are logged and returned as `internal_error` so details never reach the client. Settings are validated with zod at startup (`ConfigError` names the bad variable). Dev runs on tsx (no build step).
- **Why:** one error shape for every client; no leaked internals; fast tests without a network port.
- **Where:** `apps/api/src/`.

### T-009 · esbuild's install script stays blocked (M0.3)
- **What:** pnpm 12 blocks dependency install scripts by default; esbuild's (pulled in by tsx) was not approved.
- **Why:** esbuild ships its binary as an optional per-platform package, so the script is only a check; tsx runs fine without it. Approve it with `pnpm approve-builds` only if a tool fails.
- **Where:** `pnpm-lock.yaml`.
- **Update (M0.5):** superseded by T-011: esbuild is now approved, because the shadcn CLI fails when pnpm reports blocked builds.

### T-010 · Database setup and test strategy (M0.4)
- **What:**
  - PostgreSQL 17 in Docker on host port 5433 (5432 is often taken by another local PostgreSQL); Compose project named `groundwork`.
  - `docker/db/init/01-roles.sh` creates the app role (no superuser, no `BYPASSRLS`), the `groundwork_test` database, and default privileges so the app role can use tables the owner creates.
  - Drizzle with the postgres.js driver; migrations in `apps/api/drizzle/`, applied by `src/db/migrate.ts` as the owner. `drizzle-kit` only generates them.
  - API tests: a global setup migrates the test database first (and fails with a clear message if it isn't running); test files run one at a time; `rollbackAfter()` wraps a test's writes in a transaction that is always rolled back.
  - `/health` returns 200 `{status: ok, database: ok}` or 503 `{status: degraded, database: unreachable}`.
  - `createApp()` takes its dependencies (`checkDatabase` now, services later) so tests can pass fakes.
- **Why:** row-level security needs the app role from the start (T-002); tests must never touch development data; a broken database should show on `/health`, not as a crash.
- **Where:** `docker-compose.yml`, `docker/db/init/`, `apps/api/src/db/`, `apps/api/test/`.

### T-011 · Web app setup (M0.5)
- **What:**
  - React 19 + Vite 8; TanStack Router with file-based routes (`src/routes/`, the generated `src/routeTree.gen.ts` is committed so type checks work on a fresh clone); TanStack Query for server data.
  - The typed client `hc<AppType>` imports the API's type from `@groundwork/api/app` (a dev dependency, types only).
  - Vite proxies `/api/*` to the API without the prefix, so the browser never needs CORS in development. Settings come from the root `.env` (`envDir`).
  - shadcn/ui (Radix base, neutral colours, CSS variables) with card, badge and button. Its `cn` helper now comes from the `cn` package (shadcn's own replacement for clsx + tailwind-merge).
  - Tests: Vitest with jsdom and Testing Library for components; Playwright for end-to-end, which starts the real API and the Vite dev server.
  - `pnpm-workspace.yaml` approves esbuild's install script (`allowBuilds`).
- **Why:** typed routes and typed API calls end to end; shadcn components are copied into the repo, so they can be adjusted freely.
- **Where:** `apps/web/`.

### T-012 · TypeScript 7 and tool compatibility (M0.5)
- **What:** TypeScript 7 removed `baseUrl`; `paths` resolve relative to the tsconfig without it. Biome needs `css.parser.tailwindDirectives` to read Tailwind's `@theme` and `@apply`. Generated files (`routeTree.gen.ts`, build output, Playwright reports) are excluded from Biome.
- **Where:** `apps/web/tsconfig.json`, `biome.json`.

### T-013 · Translation setup (M0.6)
- **What:** i18next + react-i18next; text in `apps/web/src/locales/en.json`; keys typed from `en.json` through `CustomTypeOptions`, so `pnpm typecheck` fails when code uses a key that doesn't exist. A test checks that every locale file has exactly the same keys as `en.json` and no empty strings (ready for a second language). `<html lang>` follows the active language.
- **Why:** a missing key is caught at compile time instead of showing a raw key to users.
- **Where:** `apps/web/src/i18n.ts`, `src/i18next.d.ts`, `src/locales/`.

### T-014 · CI workflow (M0.7)
- **What:** one GitHub Actions job: install (pnpm cache) → lint → typecheck → create roles and the test database with the same `docker/db/init/01-roles.sh` Docker uses, pointed at a PostgreSQL 17 service on port 5433 → migrate → unit and integration tests → Playwright with Chromium. The Playwright HTML report is uploaded when it fails. Newer runs on the same branch cancel older ones.
- **Why:** one script for roles locally and in CI, so the two can't drift; one job keeps the setup simple while the suite is small.
- **Where:** `.github/workflows/ci.yml`.

### T-015 · AI client design (M2.8)
- **What:**
  - `createAiClient().generate({ purpose, instructions, prompt, schema })` is the one way to call an LLM. It returns a zod-validated object and a call record: who answered (provider and the model that actually answered), input and output tokens, time, and which providers were skipped and why. `onCall` lets callers store the record.
  - Providers are tried in `LLM_PROVIDERS` order with no retries inside one provider. Fallback happens on 429, 5xx, retryable errors, timeouts, connection failures and missing keys; never on a 400 or an answer that fails the schema (a prompt or schema bug must surface).
  - Record/replay is AI SDK middleware (`wrapGenerate`). Cassettes are keyed by a hash of the request (prompt, output format, generation settings), not of the provider, and stored as reviewable JSON in `apps/api/cassettes/` (committed: fictional data only). Replay returns who originally answered and never calls a model; a missing cassette is an error. With no provider configured, replay still works (CI has no keys).
  - Streaming passes through in live mode only; recording streams comes with the mentor (M5).
  - `OLLAMA_URL` is the server address; the client adds `/api`.
- **Why:** model-agnostic (D-004), repeatable tests, and an honest record of which model produced each answer.
- **Where:** `apps/api/src/ai/`.

### T-016 · Playbook validation lives in core (M2.2)
- **What:** `packages/core` parses and validates playbooks (yaml + zod), so the API loader (M3.3), the admin import (M8) and any script share one validator. `parsePlaybook` reports every problem with its path, then resolves `$constants`. The firm's real playbook is tested in `apps/api/src/playbook/firm-playbook.test.ts` (the test reads files, which core doesn't).
- **Where:** `packages/core/src/playbook/`.

### T-017 · Labelled set format (M1.3)
- **What:** one YAML file per item in `data/labelled/`; labels list `opportunities` (every rule that applied) and `violations` (quote for emails, detail for workpapers). Workpapers are YAML specs rendered to `.xlsx` by `apps/api/scripts/build-workpapers.ts` (ExcelJS), and a test fails if a file no longer matches its spec. Format and loaders in `apps/api/src/labelled/format.ts` for the evaluations to reuse.
- **Why:** specs are reviewable in a diff, the `.xlsx` files are what the checker reads, and the test keeps the two in sync.
- **Where:** `data/labelled/`, `apps/api/src/labelled/`, `apps/api/scripts/`.

### T-018 · Biome leaves `data/` alone (M1.3)
- **What:** Biome 2.6 formats YAML; `data/**` is excluded.
- **Why:** `data/` holds hand-written standards and ground-truth labels; a formatter must never rewrite them (CLAUDE.md "Do not touch without asking").
- **Where:** `biome.json`.
