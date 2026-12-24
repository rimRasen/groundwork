# Architecture and how it gets built

Part of [PROJECT_REPORT.md](../PROJECT_REPORT.md).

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

## 10. How It Gets Built

Non-AI foundation first, then AI where it can be measured. Milestones follow dependencies, not dates.

1. **Foundation (M0).** Repo, backend, database, frontend, CI.
2. **Ground truth (M1).** Read the research, write the fictional firm's playbook, build a labelled set of work items with known problems.
3. **Contracts and the risky spike (M2).** Can an LLM ask a guiding question without giving away the answer? Then fix the rule model, skill model, mentor policy, schema and API.
4. **Core platform (M3).** Users and roles, playbook admin, email composer, workpaper upload.
5. **Checker (M4).** Deterministic and AI-judged checks, measured against the labelled set.
6. **Mentor (M5).** Hint ladder, leak guard, revision loop, "short on time", disputes. This is the first point where the idea can be tried end to end. Then juniors review AI-written drafts with known problems (M15.1, M15.2).
7. **Skills (M6).** Evidence events, estimates, junior progress, simulated juniors to produce months of data.
8. **Manager side (M7).** Dashboard, monthly summary, readiness report.
9. **Playbook import (M8).** AI-proposed rules from a checklist document.
10. **Evaluation (M9).** Checker accuracy, mentor leak rate and usefulness, and an optional small learning trial.
11. **Polish and run (M10).** One-command local demo, docs.
12. **Judging the AI's work, second half (M15.3, M15.4).** First after the MVP: reviewing becomes a measured skill.
13. **Beyond (M11–M14, M16).** Web email extension, spreadsheet add-in, more task types, enterprise features, learning from senior review. Optional, in any order.
