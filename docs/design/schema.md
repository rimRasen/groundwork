# Database schema (contract, M2.5)

The tables are defined in `apps/api/src/db/schema.ts`; this page explains them and the rules they enforce. A change needs a new migration and an update here.

## Who can see what
The database decides, not the API. PostgreSQL's **row-level security** adds a condition to every query, so a mistake in the API can't show a manager a draft.

For each request the API opens a transaction and sets two values with `set_config(..., true)`:

- `app.user_id`: the signed-in user
- `app.organization_id`: their organization

The policies look the role up in `members` through `app_role()`. The role is never taken from the request. Background jobs set `app.actor` to `system` and one organization at a time. The sign-in library has its own connection with `app.actor` set to `auth`.

| Tables | Junior (their own) | Their manager | Admin | Other juniors and managers |
|---|---|---|---|---|
| `work_items`, `self_reviews`, `less_help`, `checks`, `opportunities`, `mentor_threads`, `mentor_messages`, `evidence_events` | read, write | no | no | no |
| `draft_reviews`, `draft_review_marks`, `draft_review_problems` (practice, M15.2) | read, write until finished | no | no | no |
| `work_item_revisions`, `findings` | read, write | no | read, only where the junior disputed the finding | no |
| `missed_problems` | read; report on own work | report on shared work, never read | read, decide | no |
| `checker_examples` | no | no | read, add | no |
| `disputes` | read, write | no | read, decide | no |
| `shared_examples` | read, write | no; the function below | no | no |
| `skill_snapshots` | read | read | no | no |
| `readiness_reports` | read, once it leaves `draft`; comment and "I'm done" until it is final | read, add a draft, share, finalize, delete their own draft | no | no |
| `deleted_drafts` | read | read | no | no |
| `view_log` | read, for a draft report once it is shared | add | no | no |
| `number_questions` | read, ask | read, answer once | no | no |
| `password_resets` | read, whatever their role | no | add | no |
| `organizations`, `members`, `manager_assignments`, `clients`, `engagements`, `engagement_workpapers`, `firm_staff`, `playbook_documents`, `playbook_sections`, `skills`, `rules`, `rule_versions` | read | read | read, write (not `organizations`) | read |
| `sheet_words` (M17.5) | read | read | read, write | read |
| `users` | read colleagues | read colleagues | read, delete | read colleagues |

- **Another organization** sees nothing in any table.
- **Managers can't read `evidence_events`**, because each row is a single mistake. They read month totals in `skill_snapshots`.
- **`skill_snapshots` holds nothing about coaching.** Hints needed and "short on time" are for the junior, who gets them from their own events.
- **Two functions give managers what they can't read themselves** (M7.1). Both look the caller up like the policies do:
  - `app_shared_examples(junior)`: type, title, note and submitted version of what the junior shares, for the junior and their managers of today. No dates and no id of the work.
  - `app_hard_for_everyone(month)`: per rule, how many juniors had enough checks, if it was hard for everyone. Only finished months, and only from 5 such juniors. Readiness reports turn it into a yes or no per skill (D-029).
- **Admins see less than the plan first said.** They need the work only to decide a dispute or a report of a missed problem, so that is all they get.
- **Two functions are for admins** (M8.3), and answer anyone else with nothing, like the two behind the policies (`app_finding_disputed`, `app_revision_disputed`):
  - `app_disputed_work(dispute)`: the revision and every place of the disputed rule in it. The policy on `findings` stays at the one disputed.
  - `app_rule_health()`: counts per rule. How often a rule applied and found something only from 5 juniors on.
- **Three more are about missed problems** (M8.4): `app_may_report_missed(check, junior)` is the rule for who may report, `app_shared_check(example)` finds the check of shared work for a manager without showing it, and `app_missed_work(report)` gives an admin the text of one report. `app_rule_health()` counts them.
- **A draft report is hidden from the junior** until the manager shares it. The numbers in it are never hidden: they come from snapshots the junior can already read.
- **A report's steps are checked by a trigger** (`readiness_report_steps`, M7.4), because a policy can't compare a row with what it was. Each step may change only its own columns, and `shared_at`, `done_at` and `finalized_at` are set by the database. "Final" needs `done_at`, or 7 days since `shared_at` (D-030). A final report can't be changed by anyone, the owner of the tables included; only the name of a deleted manager is emptied. Nobody can delete a report that was shared: it goes with the junior's account.
- **`readiness_reports.content` is `{}` until the report is final**, and then holds its numbers and lists, the ids of the questions that were asked about its months (`questions`), and of those that had no answer then (`unanswered`). `junior_comment` is not used: comments are per section, in `comments`.
- **A deleted draft leaves a row in `deleted_drafts`** (D-030): the junior, its months and when. The trigger `keep_deleted_draft` writes it, whoever deletes the draft and however; the app's role can only read the table. A draft that goes with the junior's account leaves nothing.
- **`view_log` can only be added to** (M7.7). It has no update or delete policy, and the app's role has no right to either (migration `who_looked`), whoever is signed in. The time is the database's own. Rows go only when the junior's account does, or with a draft report that is deleted before the junior could see them. Every opening is a row; the API groups them by day when showing. Only the junior reads it, not even the manager who is in it.
- **`skill_snapshots` and a final report's `content` hold every count,** also of months with one check. What a manager isn't told is left out by the API when it answers ([small counts](api/progress-and-managers.md#small-counts)), not by row-level security.
- **`number_questions`** (M7.7): a junior's question about a skill in one or more whole months, and one answer. The app's role can write the three answer columns only, once: nobody can reword or delete a question. It doesn't refer to a report, because it counts for every report that covers one of its months. One unanswered question per skill and months.
- **An unanswered question holds a report back.** The trigger `readiness_report_steps` refuses "final" while a question about one of the report's months has no answer, up to ten working days after it was asked (`app_question_holds_until`), unless it was asked after "I'm done". After that it wants the question in the report as unanswered. It takes the lock on the junior first (`app_lock_junior`); asking and "I'm done" take the same one (`app_lock_me`, the caller's own row only), and so do answering and deleting a draft (`app_lock_junior`).

## How the tables connect
```
organizations ─ members ─ users ─ manager_assignments
clients ─ engagements ─ engagement_workpapers        firm_staff
playbook_documents ─ playbook_sections
skills ─┐
rules ──┴─ rule_versions
                 │
work_items ─ work_item_revisions ─ checks ─┬─ opportunities
     ├─ self_reviews                       ├─ findings ─ disputes
     ├─ less_help                          └─ missed_problems        checker_examples
     ├─ shared_examples
     └─ mentor_threads ─ mentor_messages
evidence_events ─► skill_snapshots ─► readiness_reports ─ view_log
skills ─ number_questions

draft_reviews ─┬─ draft_review_marks          (practice: connected to nothing above but people)
               └─ draft_review_problems
```

- **Revisions:** saving changes the newest revision until a check runs on it. Then it is frozen, and the next save starts a new one. Submitting is a check too, and locks the item.
- **Checks:** `started_at` is set when a check starts and again when a failed one is retried. One that is still `running` after two minutes counts as failed (`apps/api/src/checker/check-view.ts`); the row itself keeps `running` until a retry.
- **First draft:** the revision of the first check has `is_first_draft`; the database allows one per work item.
- **Self-reviews (M5.8):** `self_reviews` holds what the junior marked before the first check: places only, no words. It is written in the transaction that starts that check, so it is always about the first draft, and never changed. No row means skipped. What was spotted isn't stored, and nothing but the junior's own check reads it: no evidence, no snapshot, no job except the one that clears it.
- **Less help (M6.7):** `less_help` has one row per work item and skill that gets less help, with the step, the counts it is based on and the rules it covers. It is written with the first check, never changed, and deleted by "Show me everything" and by submitting. Why it is stored: [fading.md](fading.md).
- **Rule versions:** opportunities, findings and events point at the version they were made with. `scored` says whether its results count (D-019).
- **Conversations:** `mentor_threads` has one row per rule and work item (unique), with `rule_id` and the `rule_version_id` whose words the mentor uses. Its places are the findings of that rule, so findings don't point to it. A problem closed as "fine as it is" gets the outcome `fine_as_it_is`; the database refuses an evidence event with it, so it can't count.
- **Standards:** `playbook_documents.name` and `playbook_sections` (section number, title, text) hold what the mentor shows at level 2. `pnpm seed playbook` loads them; until then a document is called by its key and has no sections.
- **Nothing counts twice:** unique indexes allow one `first_draft` event per rule and work item, and each outcome once per thread. Repeating a step is harmless.
- **Events are well-formed:** a coaching event has an outcome and no result; the others have a result and no outcome.
- **Signed reports:** `engagements.audit_report_signed_on` (D-022).
- **Words for sheets (M17.5):** `sheet_words` has at most one row per organization: its words for the parts of a workpaper, the parts that must be there, its tick marks. No row means our template. Only an admin writes it, in their own name; the name goes with their account, the words stay. What a stored sheet holds: [sheets.md](sheets.md).
- **Shared examples:** `shared_examples` holds the choice and the note, once per work item. The work stays in its last revision, which submitting has locked, so there is no second copy.
- **Missed problems:** `missed_problems` holds the place, the note and the decision. The marked words are read from the revision, so there is no second copy. `checker_examples` holds the made-up examples that the checker failed: the work with its context (`work`), the problem it should have found (`expected`) and the rule version that failed. That is one row per example in the checker's own format, so an export is a plain select. It has no link to the report or the junior, and stays when either is deleted.
- **AI-assisted mark:** `work_items.ai_assisted`, junior-only like the rest of the item (D-020).

### Reviews of AI drafts (M15.2)
Their own tables (D-027), so practice can't slip into a skill number or a manager's query. The drafts themselves stay in files (`data/exercises/`). The junior's numbers about them (M15.3, `judgment.md`) are calculated on every visit and stored nowhere.

- **`draft_reviews`**: one try at one draft: `exercise_id`, `type`, `attempt`, `draft_version` (a hash of the draft's text), `started_at`, `decision`, `finished_at`. One open review per junior and draft.
- **`draft_review_marks`**: a place (`location` and `span`; no span means "something is missing here"), its `quote`, the `reason` and the `certainty`. `caught` lists the rules of the problems it found: empty when no problem was planted there, `null` until the review is finished.
- **`draft_review_problems`**: one row per planted problem, written on finishing: `caught`, or the hint `level` reached for a missed one.
- **Finished means finished.** The policies allow changes to a review and its marks only while it is open. Afterwards a missed problem's `level` can still go up; a trigger refuses everything else.
- **The same draft again** is a new row with the next `attempt`. Only attempt 1 was made without having seen the answer; M15.3 needs that difference.
- **No job reads them**, and no manager, admin or other junior does. They go with the account. The retention job doesn't clear them: they are about teaching material, not about anyone's work, so their text columns are in `NOT_WORK_TEXT`.

## Deleting
- **A person:** everything that is theirs goes with their `users` row. Where they only acted on something (decided a dispute, wrote a report, answered a question, edited a rule, viewed a page), the row stays and the name is emptied. A test finds every such column in the database itself, so a new table can't be forgotten.
  - An admin does this with `DELETE /admin/users/:id`, for people in their own organization. Their sessions go too, so they are signed out at once.
  - Admins can't delete themselves, so an organization always keeps one.
- **Work text:** `WORK_TEXT_COLUMNS` in `schema.ts` lists every column that can hold words from someone's work. The retention job clears those. A test fails when a new text column is in neither that list nor `NOT_WORK_TEXT`, or when the job doesn't clear a listed one.

### The retention job (M3.8)
Runs every night at 03:00 UTC (`apps/api/src/work/retention.ts`). If the API wasn't running then, it runs at the next start. Two steps, per organization:

1. **Close what nobody touches.** A draft or submitted item with no activity for more than 90 days becomes `closed`. Saving, submitting, checks, self-reviews, coaching and disputes all count as activity. A closed item can't be edited or submitted any more.
2. **Clear the text of items closed more than 90 days ago**, and set `text_cleared_at`. Exactly 90 days is not yet "more than".

So an abandoned item keeps its text for about 180 days after the last activity: 90 until it is closed, then 90 more.

- **What stays:** checks, opportunities, findings without their quote, threads and their outcome, disputes without their reason, missed problems without their note, evidence events, the made-up examples.
- **Shared examples are deleted** in step 2, note included. Sharing isn't activity, so it doesn't keep the text any longer.
- **Neither disputes nor reports of missed problems stop the clock**, and a report isn't activity. If an admin hasn't decided one by then, the text it is about is gone. Nobody can decide it any more: the row stays `open`, and the API calls it `expired`.
- **Not covered:** database backups, and anything written to the API's log.

The job acts as `app.actor = 'system'` through `asSystem` (`apps/api/src/db/request.ts`), one organization at a time, on the app role's connection. The existing policies already allow that.

### The snapshot job (M6.3)
Runs on the 1st of each month at 04:00 UTC (`apps/api/src/evidence/snapshots.ts`), four hours after the month ends because a check started in its last minutes may still be running. By hand: `pnpm job snapshot --month 2026-11`.

- **One row per junior and skill for each finished month**, with zeros when there was no evidence. So "nothing happened" and "not written yet" look different, and evidence that arrives later can't add a row.
- **A written month is frozen**: once a junior has any row for it, no later run adds or changes one, whatever happens to evidence, rules or skills.
- **It catches up** on every missing month, back to the month the junior joined, or to their first evidence if that is older (simulated history). Evidence is kept as long as the account, so there is no other limit.
- **An upheld dispute (D-024)** calculates that month's row for the skill again, in the same transaction. In later months only the trend is named again, and only where one of its comparisons includes that month. Months that a final report uses stay as they were; if that is the disputed month itself, nothing changes.
- **Reading reports:** a policy lets jobs read final reports, and no others.
- **One at a time:** the job, an upheld dispute and making a report final all lock the junior's row in `members` first. A dispute decided at the same moment is either in the final report and in the month, or in neither. A manager can't lock that row, so `app_lock_junior(junior)` does it, for the junior's managers only.

### Simulated history (M6.6)
`pnpm seed history` creates an organization of its own, "Simulated firm (not real people)" (slug `simulated-history`, accounts at `simulated.example`), and lets juniors work there through the same services as in the app (`apps/api/simulation`).

- **The time:** the services ask PostgreSQL for it. The simulation's connections find a `now()` and `clock_timestamp()` in the schema `simulated_clock` first, which add an offset. That schema exists only while the script runs, and no other connection looks there. For this, inserts name `now()` for `created_at` themselves instead of using the column's default.
- **Its rules are scored**, written directly, because its checker is a script that makes no mistakes. This says nothing about the real checker, and the demo firm's rules stay unscored (D-019).
- **Running it again** deletes the simulated firm and creates the same history, up to the last finished month. `--remove` only deletes. Both refuse when somebody without a simulated account is a member.
- At the end the month-end numbers are compared with what the juniors were told to do; any difference is an error.

### The job queue
pg-boss keeps its tables in the schema `pgboss`. The migrate step creates and upgrades them as the owner, plans the jobs, and gives the app role only what running jobs needs (`apps/api/src/jobs/setup.ts`). They hold no personal data: jobs carry no data, and a failed job stores no details.

## Signing in (M3.1)
`sessions`, `accounts` (password hashes) and `verifications` belong to a person, not an organization, so they have no `organization_id`. Only the sign-in connection can read them. An ordinary query, whoever runs it, sees no rows. That connection can also read `users`, `members` and `organizations`, to find out who signed in and with which role.

**`accounts.own_password_at`** (D-031) says when the person chose their password. Empty means that an admin set it, and until the person chooses their own the API refuses everything else.
- Changing the password sets it in the same `UPDATE`. An admin's new first password empties it and deletes the person's `sessions` in one transaction, which acts as the sign-in connection for these two statements only.
- People from before the column stay empty, so they choose at their next request.
- Demo and simulated people count as having chosen, because their password is public on purpose. `pnpm demo` and `pnpm seed people` also mark those who were there before, in both firms, by their exact addresses and only while the demo password still fits. The simulated history isn't written again for this.

**`password_resets`** (D-032) has a row for each time an admin set a new first password for somebody: the person, the admin and the time. A row and not one date, because a second reset would hide the first.
- `setFirstPassword` writes it in the transaction that changes the password, so neither happens without the other. Adding a person writes none.
- Only the person reads their rows, also while they still have to choose a password. An admin can add a row only in their own name, for somebody in their firm, with the database's time.
- Nobody can change or delete one: there is no policy for it, and the app's role has no right to (migration 0016). Rows go with the person's account. When the admin's account is deleted, the row stays without a name.

## Not here yet
- Uploaded files: not kept (M3.6). An uploaded workpaper is stored as its parsed content in the revision, so there is no second copy of the text to delete. Reviewers: M16 (D-021).
