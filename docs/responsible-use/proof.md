# Claims and their proof

Part of [responsible-use.md](../responsible-use.md). Each claim was compared with this code in December 2026 by reading it. For most, the tests were read and not run for this page; those about small counts and about naming the provider were run too. Paths start at `apps/api/`, tests without a folder are in `test/`.

## Who sees what

| Claim | Proof |
|---|---|
| Work, findings, conversations and skill events are the junior's only | `juniorOnly` in `src/db/schema.ts`; `db/row-level-security.test.ts`, `manager-privacy.test.ts` |
| An admin reads disputed text and reported text, without the name | `src/disputes/disputes.ts`, `app_missed_work` in `drizzle/0011_missed_problems.sql`; `disputes.test.ts`, `missed-problems.test.ts` |
| A manager's report about shared work opens its text to an admin | `app_may_report_missed` and `app_missed_work` in the same migration |
| Managers get finished months, and the junior gets the same answer | `managerView` in `src/evidence/manager-view.ts`; `manager-visibility.test.ts` |
| Below 5 checks no number of problems is sent, nor a total that gives it away, also in old final reports | `packages/core/src/skills/small-counts.ts` with its test, `toldEstimate` in `src/evidence/manager-view.ts`, `toldContent` in `src/evidence/reports.ts`; `manager-visibility.test.ts`, `readiness-reports.test.ts` |
| Sharing shows the submitted version, and ends at once | `app_shared_examples` in `drizzle/0007_manager_visibility.sql`; `manager-visibility.test.ts` |
| Ending an assignment ends access | `endAssignment` in `src/people/people.ts`; `manager-visibility.test.ts` |
| A draft report is hidden from the junior, a deleted one leaves a line | `readinessReports` in `src/db/schema.ts`, `drizzle/0014_report_rules.sql`; `readiness-reports.test.ts` |
| Practice is the junior's only | `draftReviews` in `src/db/schema.ts`; `db/row-level-security.test.ts` |
| People choose their own password before anything else opens; an admin can set a new first one | `signedIn` in `src/http.ts`, `setFirstPassword` in `src/people/people.ts`; `own-password.test.ts` (added and run with D-031) |
| The person sees which admin set a new first password and when; nobody else does, and nobody can change it | `passwordResets` in `src/db/schema.ts`, `drizzle/0016_password_resets.sql`, `myPasswordResets` in `src/people/people.ts`; `own-password.test.ts`, `db/row-level-security.test.ts`, `db/delete-user.test.ts` (added and run with D-032) |

## What the AI sees

| Claim | Proof |
|---|---|
| Only the checker, the mentor (with its guard) and an admin's example call the model | Callers of `generate`: `src/checker/judge.ts`, `src/mentor/reply.ts`, `src/mentor/guard.ts`; `src/missed/example.ts` uses `judge` |
| The whole work is sent, with these fields | `materialOf` in `src/checker/material.ts`; `src/checker/judge.test.ts` |
| Once per AI-judged rule, twice if its quote isn't found | `askModel` in `src/checker/checker.ts`, `judge` in `src/checker/judge.ts` |
| The mentor sends marked words and at most ten earlier messages | `replyPrompt` in `src/mentor/prompt.ts`, `opinionPrompt` in `src/mentor/guard.ts` |
| Buttons use fixed sentences | `showLevel`, `showFix` in `src/mentor/conversations.ts` |
| Nothing is sent unless the mode is `live`; the API refuses `record` | `src/ai/settings.ts`, `src/ai/record-replay.ts`; `src/ai/settings.test.ts`, `src/ai/client.test.ts` |
| The junior is told who gets the text, and only when it is sent | `COMPANIES` in `src/ai/providers.ts`, `GET /me` in `src/app.ts`, `apps/web/src/components/work/where-text-goes.tsx`; `src/ai/client.test.ts`, `people.test.ts`, `apps/web/src/mentor-panel.test.tsx` |
| Gemini is the default; a local model only if named | `src/ai/settings.ts`, `src/ai/providers.ts` |
| A followed file is read only after the junior asks for it, only while its page is open, and never written to | `file-field.tsx` and `follow-file.ts` in `apps/web/src/components/work`; `follow-file.test.ts` beside them, `apps/web/src/work.test.tsx`, `apps/web/e2e/follow-file.spec.ts` (added and run with M3.9) |
| Following starts no check and stores nothing about the file; its name is sent with each version, as with an upload, and isn't kept | `followedFiles` in `follow-file.ts`, `replaceWorkpaper` in `src/work/work-items.ts`; `workpapers.test.ts` |

## Who decides

| Claim | Proof |
|---|---|
| Labels and lists follow fixed rules | `labelOf` in `estimate.ts` and `readinessOf` in `readiness.ts`, both in `packages/core/src/skills` |
| No score, no recommendation, and a note that people decide | `NOTES` in `src/evidence/reports.ts`; `readiness-reports.test.ts` |
| No model writes for managers | `summary: null` in `src/evidence/manager-view.ts`; `src/evidence` never uses the AI client |
| "I'm done" or 7 days; questions hold a report for 10 working days | `drizzle/0014_report_rules.sql`; `readiness-reports.test.ts`, `who-looked.test.ts` |
| One dispute per problem, final once decided; upheld ones correct the months, except in final reports | `openDispute` in `src/mentor/conversations.ts`, `src/disputes/disputes.ts`; `disputes.test.ts` |
| A rule counts only once it is scored, and starts unscored | `scored` in `src/db/schema.ts`, `recordFirstDraft` in `src/evidence/evidence.ts` |

## What is kept

| Claim | Proof |
|---|---|
| 90 days to closing, 90 more to clearing | `src/work/retention.ts`; `retention.test.ts` |
| Only that job closes work, and juniors can delete a draft only until its first check | `src/work/routes.ts` has no route to close work; `deleteDraft` in `src/work/work-items.ts`; `work-items.test.ts` |
| Everything else stays with the account | No other job in `src/jobs/setup.ts` than retention and month-end numbers |
| Sessions keep browser and IP address; no job deletes expired ones | `sessions` in `src/db/schema.ts`; 7 days is the default of Better Auth 1.7, which `src/auth/auth.ts` doesn't change |
| Openings of the page and of reports are logged and can't be changed | `src/evidence/view-log.ts`, `viewLog` in `src/db/schema.ts`; `who-looked.test.ts` |
| Nothing logs what an admin opens | `viewed_thing` in `src/db/schema.ts` knows only the page and a report |
| Logs are meant to hold no work text | `reasonOf` in `src/errors.ts`; `src/app.test.ts`, `src/mentor/guard.test.ts` |
| The model isn't recorded | `findings` in `src/db/schema.ts` has no such column; `src/server.ts` passes no `onCall` |
| Deleting an account deletes everything of theirs | `deletePerson` in `src/people/people.ts`; `delete-person.test.ts`, `db/delete-user.test.ts` |
| Made-up examples don't point to the junior | `checkerExamples` in `src/db/schema.ts`; copied text is refused by `src/missed/copied.ts` |
