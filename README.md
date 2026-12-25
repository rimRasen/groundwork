# Groundwork

**An in-workflow AI coaching platform for junior professionals.**

AI now does much of the entry-level work that used to teach juniors their job, and AI tools that silently fix mistakes leave them with polished output and little understanding. Groundwork reviews junior work against the firm's own standards and guides the junior to correct their own errors with step-by-step feedback, instead of fixing the work automatically. Each review becomes evidence of skill progression.

- **For juniors:** "Check my work" finds problems against the firm's playbook. Feedback goes step by step: where the problem is, a guiding question, the relevant section of the playbook, and only then the fix. A "Short on time" button always shows the fix immediately.
- **For managers:** monthly skill progression and readiness reports for end-of-internship and hiring decisions. No alerts about individual mistakes, no access to drafts, and juniors see everything their manager sees.

First setting: a fictional audit and accounting firm, with client emails and workpapers.

> Personal project, in early development. The foundation, the fictional firm's playbook, a labelled test set and the AI client are built; checking and coaching are not yet.

## Documents
- [Project report](docs/PROJECT_REPORT.md): what it is and why
- [Spec](docs/SPEC.md): goal, non-goals, constraints, definition of done
- [Milestones](docs/MILESTONES.md): the plan, as milestones and slices
- [Glossary](docs/GLOSSARY.md). Decisions are kept in a private log outside the repo; docs refer to them by id (D-011, T-015).

## Try the demo
Needs Node 22+, pnpm (`npm install -g pnpm`) and Docker, running. No API key and no `.env`.

```bash
pnpm install
docker compose up -d db && pnpm demo     # the first time about 2 minutes, then seconds
```

Then open http://localhost:5173 and sign in. The password is the same for everybody: `DEMO_PASSWORD` in [`apps/api/scripts/seed.ts`](apps/api/scripts/seed.ts). All people are invented.

| Sign in as | Who |
|---|---|
| `lena@quillmont.example` | A junior. Start here: open the email "[LPG-FY27] Sales ledger" and press "Check my work", then try Exercises |
| `maya@quillmont.example` · `priya@quillmont.example` | Her manager · the admin, with the playbook |
| `steady@simulated.example` | A simulated junior with six months of progress |
| `manager@simulated.example` | The manager of five simulated juniors |

Without an API key, AI answers are replayed from saved ones. They fit the prepared email as it is. For text you write yourself, Groundwork still checks the rules that need no AI, and says that part of the check didn't work.

Ctrl+C ends the API and the web app. Running it again changes nothing that is there; only a used-up prepared email is added again, as a new draft. `pnpm demo --rebuild-history` writes the simulated firm again.

## Getting started
Needs Node 22+ and pnpm (`corepack enable pnpm`, or `npm install -g pnpm`).

```bash
pnpm install
cp .env.example .env
docker compose up -d --wait db      # PostgreSQL on port 5433
pnpm db:migrate
pnpm seed firm                      # the fictional firm: people, clients and playbook
pnpm lint && pnpm typecheck && pnpm test
pnpm dev                            # API on :8000, web app on http://localhost:5173
pnpm test:e2e                       # browser test (first time: pnpm --filter @groundwork/web exec playwright install chromium)
```

Stack (D-003): TypeScript monorepo · Hono · PostgreSQL + Drizzle (row-level security) · Better Auth · Vercel AI SDK with Gemini · React + Vite + TanStack · Tailwind + shadcn/ui · Vitest · Playwright · Biome.
