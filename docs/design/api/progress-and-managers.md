# Progress, managers and shared examples

Part of [api.md](../api.md).

## Skills and progress (junior, their own)

| Endpoint | Status | Answers |
|---|---|---|
| `GET /me/progress` | built | `{ window: { from, to }, skills: [Estimate], coaching: { fixedYourself, closed } }` over the last 90 days |
| `GET /me/manager-view?month=` | built | the same `ManagerView` the manager gets, made by the same function |
| `GET /me/less-help` | built | `{ skills: [{ skill: { id, name }, step: 2 \| 3, opportunities, problems }] }`: where new work gives less help ([fading.md](../fading.md)) |
| `GET /me/lasting` | built | `{ lasting: [{ rule: { id, title }, since, latest, before, after }] }`: up to three rules that did not come back |
| `GET /me/waiting` (junior and manager) | built | `{ waiting: [Waiting] }`: [what waits](../screens.md#what-waits-for-you-m93), at most one of each kind. `count` says how many there are, the rest is about the oldest. It is no entry in the view log |
| `GET /practice`, `POST /practice`, `POST /practice/:id/check` | M6.5, outline | exercises for the weakest skills; never in a number a manager sees |

```
Waiting = { count } & (
  | { kind: "question", junior: { id, name }, month }       // manager: unanswered
  | { kind: "report_ready", junior: { id, name }, reportId } // manager: can be made final
  | { kind: "report_shared", reportId }                      // junior: until they are done
  | { kind: "question_answered", month }                     // junior: for 7 days
  | { kind: "dispute_answered", workItemId }                 // junior: for 7 days
)

Estimate = {
  skill: { id, area, name },
  opportunities, problems,
  rate, range: { low, high },        // both null below 5 opportunities
  label: "strong" | "strong_or_developing" | "developing" | "developing_or_needs_work"
       | "needs_work" | "early_signal" | "not_enough_evidence",
  trend: { label: "improving" | "slipping" | "no_clear_change" | "not_enough_evidence",
           now: Period | null, before: Period | null },
  months: [{ month, opportunities, problems, rate, range }]
}
Period = { from, to, opportunities, problems, rate }     // from and to are months
```
How each is calculated: `skill-model.md`. The web app builds the sentence from these fields (`apps/web/src/components/progress/sentences.ts`).

- **`window`** is in days, in UTC: today and the 89 days before it, both ends included.
- **`skills`** has every skill of the firm, also those without evidence.
- **`trend` in the live view** is about finished months: the last one against the one before, the three months up to it against the three before, or both; the periods are those that gave the label (`skill-model.md`). This month joins once it is over. A period is `null` below 5 opportunities.
- **Six months of history** means that the junior's first scored first draft, in any skill, is from the first of the six months or earlier.
- **`months`** are the six finished months up to the one the trend is about, oldest first. `rate` and `range` are `null` below 5 opportunities.
- **`coaching.closed`** counts `fixed_after_*`, `revealed` and `short_on_time` in the same 90 days. Overridden and disputed problems and `not_scored` events are left out.

- **`/me/lasting`**: `since` is the day the last coaching on the rule ended, `latest` the day of the latest first draft since, both in UTC. `before` and `after` are `{ opportunities, problems }`: the first drafts before the one with the last problem, and since the coaching. When a rule is named: `docs/eval/coaching.md`.

**Who can see it:** `/me/progress`, `/me/lasting` and `/me/less-help` are for the junior only: it is live, and `coaching` counts hints and "short on time". Managers get finished months instead.

## Managers

| Endpoint | Status | Takes | Answers |
|---|---|---|---|
| `GET /team/juniors` | built | | `{ juniors: [{ id, name }] }`, only their own |
| `GET /team/overview` | built | `?month=` | `{ month, months, juniors: [{ id, name, skills: [ToldEstimate] }], summary }`; `summary` (M7.5) names no junior |
| `GET /team/juniors/:id` | built | `?month=` | `ManagerView`; adds an entry to the view log |
| `GET /team/juniors/:id/months` | built | | `{ months, hasChecks }` for the form that makes a report: not logged. `hasChecks`: a check counted in the last six finished months |
| `POST /team/juniors/:id/reports` | built | `{ from, to }`, both among the junior's `months` | 201 `{ id }`, a draft ([Readiness reports](reports-and-admin.md)) |

`ManagerView = { junior: { id, name }, month, months, skills: [ToldEstimate], sharedExamples, questions }`. `month` is by default the last finished one; an unfinished month gives 422. `months` lists what can be chosen. A junior who isn't theirs: 404 `junior_not_found`. The team overview isn't logged; `viewed_thing` has only the junior's page and reports.

- **`ToldEstimate`** is an `Estimate` without what would tell about a single mistake ([below](#small-counts)).
- **Until its slice:** `summary` is `null` (M7.5).
- **`questions`** is `[{ id, skill, from, to, text, answer: { text, by } | null }]`, oldest first: those about this month, and every unanswered one, because nothing else tells a manager about it. `from` and `to` are months; there are no days. `by` is `null` once that manager's account is deleted.
- **`month`** is refused with `fields: ["month"]` when it isn't a finished month. **`months`** are the frozen ones, newest first; for the team, those of any of its juniors.
- **`skills`** has only the skills frozen for that month. It is empty when nothing was: before the junior started, or in the first hours of a new month until the snapshot job has run. A skill without evidence is there, with zeros.
- **`trend.label`** is the frozen one. `now` and `before` are added up from the frozen months, and are also `null` when those no longer lead to that label: a trend is named from events, which can differ a little from frozen counts.
- **`sharedExamples`** is `[{ id, type, title, note, content }]`, newest first, but without a date: nothing a manager gets is dated to a day.
- **An ended assignment** counts at once, and answers like a junior who doesn't exist.

### Small counts
"1 of 1" is one mistake, so below 5 checks a manager gets the number of checks and not the number of problems. The junior reads the same under "What my manager sees" and in reports; `/me/progress` keeps every count. The rule is `tellablePeriods` in `packages/core/src/skills/small-counts.ts`.

- **A skill or month** with fewer than 5 checks (also none) has `problems`, `rate` and `range` `null`.
- **A longer period** is left out when the small month could be calculated from it and the others: 4 of 23 in three months, less 1 of 10 and 2 of 10, is 1 of 3. So months with 1 to 4 checks are put together, oldest first, until a group has 5 checks. A total is told only if it has each group completely or not at all. This is for a report's numbers, the halves of a `change`, and the periods of a `trend` (then `now` or `before` is `null`).
- **Left out as well:** the label of a report's later months (`change.now`, D-033) when their number is.
- **Not left out:** the number of checks, the `label` of a whole period, the name of a trend and the lists of a report. **Known limit:** a label is calculated from all checks, so someone who knows the formula can sometimes narrow down a small month, for example when 0 of 25 is "Strong" and three more checks make it "Strong or Developing".
- **Numbers that change** after an upheld dispute can be compared with what was read before. Nothing here prevents that.

### What managers can never read

| Endpoint | Comes only from | So it can't contain |
|---|---|---|
| `GET /team/juniors` | `users`, `manager_assignments` | anything but names |
| `GET /team/overview` | `skill_snapshots` | short on time, disputes, hints, single mistakes, live numbers, work text |
| `GET /team/juniors/:id/months` | `skill_snapshots` | anything but months, and whether a check counted |
| `GET /team/juniors/:id` | `skill_snapshots`, `shared_examples`, `number_questions` | the same; work text only if the junior shared it |
| `GET /playbook/hard-for-everyone` | the database function `app_hard_for_everyone`, which returns counts per rule | names, or a rule with fewer than 5 juniors who had enough checks |
| Reports, all endpoints below | `skill_snapshots`, `readiness_reports`, `number_questions`; `app_hard_for_everyone` as a yes or no per skill | short on time, disputes, hints, work text; which rule is hard, or for how many |

Three locks: row-level security gives managers no row of `shared_examples` (they get the submitted version through the function `app_shared_examples`), `mentor_threads`, `mentor_messages`, `disputes`, `findings`, `checks`, `work_items` or `evidence_events`; `skill_snapshots` has no column for coaching; and a test (M5.5, M7.1) fills all of them and compares every manager answer with the shapes on this page.

A manager can report a problem that the checker missed in shared work ([missed-problems.md](missed-problems.md)). The answer says only that it was sent.

There is no endpoint that tells a manager about one mistake, that something just happened, or that a junior is working.

## Shared examples, questions and the view log

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /me/shared-examples` | junior | built | | `{ examples: [{ id, workItemId, type, title, note, reports, sharedAt }] }`; `reports` counts those of managers about missed problems | |
| `POST /me/shared-examples` | junior | built | `{ workItemId, note }`; the note has up to 1,000 characters and may be empty | 201 `{ id }` | 404 `work_item_not_found`, 409 `not_submitted`, `already_shared`, `text_cleared` |
| `DELETE /me/shared-examples/:id` | junior | built | | `{ deleted: true }` | 404 `example_not_found` |
| `GET /me/views` | junior | built | `?report=` an id; `?before=` a day | `{ views: [{ viewer: { id, name } or null, day }], next }`: who opened the page about them, or that report. Ten days with an opening at a time; `next` is the `before` of the next part | 404 `report_not_found` |
| `POST /me/number-questions` | junior | built | `{ skill, month or reportId, text }`, up to 1,000 characters | 201 `{ id }` | 404 `report_not_found`; 409 `already_asked`, `report_final` |
| `PUT /number-questions/:id/answer` | manager | built | `{ text }`, up to 1,000 characters | `{ answered: true }` | 404 `question_not_found`; 409 `already_answered` |

- A shared example is the **submitted** version with the junior's note. Never an earlier draft, the findings or the conversations. In `ManagerView` it has `content`, and neither `workItemId` nor `sharedAt`.
- It ends when the junior stops sharing it, and when the text of the work is cleared: sharing doesn't keep the text any longer.
- **Who can see it:** the junior and their managers. The view log is for the junior alone; the manager's pages say that they are logged.
- **What is logged:** each time a manager gets a junior's page or a report, in the transaction that reads it. If the entry can't be written, the manager gets an error and no page; if reading fails, there is no entry. Not logged: the team page, the list of reports, the months for a new report.
- **What is shown:** one line for each manager and day (UTC). There is no count, because the web app also reads a page again when its tab gets the focus.
- **A draft report's** openings are shown once it is shared: before that the junior doesn't know about it. They go with a draft that is deleted.
- **A question about a report** is about all of its months. It holds back every report that covers one of them, also other ones, for ten working days at most ([details](reports-and-admin.md#questions-without-an-answer)). Either manager can answer, once; the junior can ask again.
- **After a report is final** the months can still be questioned on the junior's page. That changes nothing in the final report, and can hold back the next one.
