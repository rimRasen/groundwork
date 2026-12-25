# Groundwork

**An in-workflow AI coaching platform for junior professionals.**

People learn a profession by doing its simple work and having somebody point out what is wrong. AI now does much of that work, and AI tools that quietly fix mistakes leave a polished result and little understanding.

Groundwork does it the other way round. It checks a junior's work against the firm's own written rules, shows where to look again, and guides them to correct it themselves. Over the months it shows which skills are getting stronger.

The first setting is an invented audit firm. Its interns write emails to clients and fill in workpapers, the spreadsheets that document what an auditor checked.

> **State:** a personal project that runs on your own computer, with an invented firm and invented people. No real junior has used it. [What is and isn't known](#what-is-and-isnt-known)

## How it works

**1. The junior presses "Check my work".** Groundwork marks the places to look at again, without saying what is wrong. It says so when it isn't sure.

![An email to a client in Groundwork. One sentence and the end of the message are marked with numbers. Beside it, the mentor panel has a conversation for each of the two places.](docs/images/check-an-email.png)

**2. The mentor helps in steps:** where it is, a question to think about, the section of the firm's standard, and a worked example at the end. The junior decides how far to go. "Short on time" shows the fix at once, and "I think this is wrong" asks a person. The mentor never changes the work.

<img src="docs/images/coaching-on-a-phone.png" width="300" alt="The mentor on a phone. For the end of the message it has asked what somebody at the client who has never met you would make of this email, and then opened section 2.5 of the standard, about the signature block.">

**3. First drafts become numbers.** For each skill, the junior sees how often a first draft had a problem, with the range the real rate is likely in. Fixing a problem never counts against anyone.

![The page "My progress" of a simulated junior: four skills, each with a label, the number of checks that found a problem, a likely range, a trend and a chart of six months.](docs/images/my-progress.png)

**4. Managers see finished months, not mistakes.** They can make a readiness report from them for a decision that people make. It has no score and no recommendation, and the junior reads and comments on it before it is final.

![A manager's table of five simulated juniors: for each skill a label, the number of checks that found a problem, a small chart and the trend.](docs/images/team.png)

| Managers see | Managers never see |
|---|---|
| Checks and problems per skill, for finished months | A single mistake that the check found |
| Work that a junior chose to share | Drafts, conversations with the mentor, how many hints were needed |
| Readiness reports | That somebody was short on time, or disagreed with a finding |

Juniors can open the same page their manager has about them, and see who opened it. There are also exercises: drafts written by an AI, some with planted problems, to practise finding them.

What each person can do: [user guide](docs/USER_GUIDE.md).

## What is and isn't known
- **It has only been tried with simulated people.** The numbers in the pictures come from a simulation, and an AI agent played the first-time user. Nothing here shows that the coaching works for real juniors.
- **How often the checks are right hasn't been measured yet.** [Targets](docs/eval/targets.md) were written down first; there are no results against them so far. The labels of the test set were made by an AI and are provisional.
- That is why no rule counts in anybody's numbers in the demo firm yet. In the simulated firm, most rules are counted as if they had passed.
- **It isn't ready for real people's data.** [Responsible use](docs/responsible-use.md) says what is missing, [known issues](docs/qa/known-issues.md) what is unclear or awkward in the app.

## Try the demo
Needs [Node](https://nodejs.org) 22 or newer, pnpm (`npm install -g pnpm`) and [Docker](https://www.docker.com), running. No API key and no `.env`.

```bash
git clone https://github.com/rimRasen/groundwork.git
cd groundwork
pnpm install
docker compose up -d db
pnpm demo          # the first time a few minutes, then seconds
```

Then open http://localhost:5173 and sign in. The terminal shows the password, which is the same for everybody.

| Sign in as | Who |
|---|---|
| `lena@quillmont.example` | A junior. Start here: open the email "[LPG-FY27] Sales ledger" and press "Check my work", then try Exercises |
| `maya@quillmont.example` · `priya@quillmont.example` | Her manager · the admin, with the playbook |
| `steady@simulated.example` | A simulated junior with six months of progress |
| `manager@simulated.example` | The manager of five simulated juniors |

Without an API key, AI answers are replayed from saved ones. They fit the prepared email as it is. For text you write yourself, Groundwork still checks the rules that need no AI, and says that part of the check didn't work.

Ctrl+C ends the API and the web app; `docker compose stop db` ends the database. Running the demo again changes nothing that is there; only a used-up prepared email is added again, as a new draft. `pnpm demo --rebuild-history` writes the simulated firm again.

## Development
Needs the same as the demo. End the demo first: it uses the same ports.

```bash
pnpm install
cp .env.example .env
docker compose up -d --wait db      # PostgreSQL on port 5433
pnpm db:migrate
pnpm seed firm                      # the invented firm: people, clients and playbook
pnpm lint
pnpm typecheck
pnpm test
pnpm dev                            # API on :8000, web app on http://localhost:5173
```

| Command | What it does |
|---|---|
| `pnpm test:e2e` | Browser tests. The first time: `pnpm --filter @groundwork/web exec playwright install chromium` |
| `pnpm seed history` | The simulated firm with months of work |
| `pnpm format` | Fixes formatting |
| `pnpm db:generate` | A new migration, after changing `apps/api/src/db/schema.ts` |
| `pnpm eval:checker` | Compares the checks with the labelled test set, with saved AI answers |

For real AI answers set `LLM_MODE=live`, `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`. The text you check then goes to Google, so use invented text only. All other commands, the architecture and the conventions are in [CLAUDE.md](CLAUDE.md).

Stack: TypeScript monorepo · Hono · PostgreSQL + Drizzle (row-level security) · Better Auth · Vercel AI SDK with Gemini · React + Vite + TanStack · Tailwind + shadcn/ui · Vitest · Playwright · Biome.

## Documents
- [User guide](docs/USER_GUIDE.md): what juniors, managers and admins can do
- [Project report](docs/PROJECT_REPORT.md): what it is and why · [Spec](docs/SPEC.md): goal, limits, definition of done
- [Responsible use](docs/responsible-use.md): people's data, who decides, and how that compares with EU law
- [Walkthrough scripts](docs/qa/README.md) with the last results · [Security checklist](docs/qa/security-checklist.md)
- [Milestones](docs/MILESTONES.md): the plan, and what is done · [Glossary](docs/GLOSSARY.md)

Decisions are kept in a private log outside the repository. Documents refer to them by id (D-011, T-015).
