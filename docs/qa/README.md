# Walkthrough scripts (M9.3)

One short script for every flow, for somebody who doesn't know Groundwork. Each has steps, what should happen, and what did happen when it was run. Automated tests check that things work; these scripts are for what tests don't notice: a confusing sentence, a dead end, a button that seems to do nothing.

## Before you start

1. `docker compose up -d db && pnpm demo` fills the database with both firms and starts the app; the first time takes about 2 minutes. The terminal shows the password.
2. Open http://localhost:5173. Sign-in addresses are below.
3. **Without a Gemini key** (`LLM_MODE=replay`) only texts with a saved AI answer are checked completely. For any other text the page says "Part of the check didn't work", and the mentor answers a reply with "I can't answer that right now". That is expected. The scripts name texts that work.
4. Do each script at the full width of the window and at phone width (375 pixels).

| Firm | People | Good for |
|---|---|---|
| Demo (`@quillmont.example`) | `priya` admin, `maya` manager, `lena`, `omar`, `chloe` juniors | writing, checking, disputes; no numbers yet. Lena has one prepared email that was not checked yet |
| Simulated (`@simulated.example`) | `admin`, `manager`, `fast`, `steady`, `plateau`, `hard-rule`, `slipping` | months of numbers, reports, less help |

## Results

Run on 25 December 2026 with saved AI answers, in Chromium at 1280 and 375 pixels. **The first-time user was simulated:** an AI agent used the app, looked at every screen, and asked whether a junior in their first month would know what to do next. No real person took part, so this finds unclear screens but doesn't prove that a screen is clear.

"Run on" names the commits. `eaa90dc` is the app before the fixes, `36ab6d3` has the fixes, and only what they touched was run again. `8a7da7d` has own passwords, the line about the AI service and left-out small counts as well, and only what those changed was run again. The database was filled with `pnpm seed firm` and `pnpm seed history`; `pnpm demo` itself wasn't run.

| Script | Run on | Result | Found |
|---|---|---|---|
| [1 · Admin setup](01-admin-setup.md) | `eaa90dc`; steps 1, 2 and 8 to 13 again `8a7da7d` | pass | open: 14, 17 |
| [2 · Junior: an email](02-junior-email.md) | `eaa90dc`; 3 and 5 again `36ab6d3`; 0, 5, 7, 8 again `8a7da7d` | pass after fixes | fixed: A, B, C, D; open: 5, 8, 9, 11 |
| [3 · Junior: a workpaper](03-junior-workpaper.md) | `eaa90dc`; 6 to 8 again `36ab6d3` | pass after a fix | fixed: E; open: 3, 13 |
| [4 · The mentor's paths](04-mentor-paths.md) | `eaa90dc`; 1, 2 and 8 again `36ab6d3`; the choice in 1 and the new line in 4 again `8a7da7d` | pass after fixes | fixed: B, F, G; open: 5, 6, 7 |
| [5 · Progress and less help](05-progress.md) | `eaa90dc`; 6 and 7 again `36ab6d3` | pass | open: 7 |
| [6 · Practice on AI drafts](06-ai-drafts.md) | `eaa90dc`; 1 to 7 again `36ab6d3` | pass | open: 10 |
| [7 · Manager: team and junior](07-manager-pages.md) | `eaa90dc`; 3 and 6 to 8 again `8a7da7d` | pass | open: 7 |
| [8 · Readiness report](08-readiness-report.md) | `eaa90dc`; 1, 3 and 4 again `8a7da7d` | pass after a fix | fixed: H; open: 2, 4 |
| [9 · A question, and deleting a draft](09-question-and-deleted-draft.md) | `eaa90dc`; 1 and 7 again `36ab6d3` | pass after fixes | fixed: H, I; open: 2 |
| [10 · Disputes and missed problems](10-disputes-and-missed.md) | `eaa90dc`; the dialog of 7 again `8a7da7d` | pass | open: 2 |
| [11 · Deleting an account](11-delete-account.md) | `eaa90dc`; 1 and 3 to 5 again `8a7da7d` | pass | – |

Open problems, with how much they hurt and a proposal: [known-issues.md](known-issues.md).

**Fixed in this slice**

| | What was wrong |
|---|---|
| A | "My work" of a new junior didn't say what Groundwork does with the work |
| B | On a phone, choosing a mark had no visible effect, because the mentor is far below. Now "Go to conversation 2" is always in sight |
| C | The submit dialog didn't say that places are still marked |
| D | A read email said "Ben Clarke (Someone at Tidewater Bakeries Ltd)" |
| E | After a new version of a workpaper, every conversation claimed "You changed this place", also where nothing had changed |
| F | After the worked example nothing said that the junior still has to change their work |
| G | After submitting, "Another hint" worked but looked switched off |
| H | Asking about a number, comments and "I'm done" were at the end of a long page, and nothing at the top said so |
| I | The answer dialog showed "{{name}} can ask again" |

**Not tested:** live AI answers (replies of the mentor, complete checks of a free text), a screen reader, a real phone, other browsers than Chromium, and paper apart from the automated test.

**What Playwright covers** (`apps/web/e2e`): the junior's coaching flow in `mentor.spec.ts` (hints, short on time, dispute, and on a phone up to submitting) and `look-first.spec.ts` (example first); the manager's report flow in `reports.spec.ts` (draft, comment, question, "I'm done", final, paper, deleted draft).

Also here: [security-checklist.md](security-checklist.md) (M10.2).
