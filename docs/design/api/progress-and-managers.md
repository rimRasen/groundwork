# Progress, managers and shared examples

Part of [api.md](../api.md).

## Skills and progress (junior, their own)

| Endpoint | Status | Answers |
|---|---|---|
| `GET /me/progress` | built | `{ window: { from, to }, skills: [Estimate], coaching: { fixedYourself, closed } }` over the last 90 days |
| `GET /me/manager-view?month=` | M7.1 | the same `ManagerView` the manager gets, made by the same function |
| `PUT /me/skills/:id/help` | M6.7, outline | takes `{ step: "full" }`: more help again |
| `GET /me/lasting` | M6.8, outline | problems that did not come back |
| `GET /practice`, `POST /practice`, `POST /practice/:id/check` | M6.5, outline | exercises for the weakest skills; never in a number a manager sees |

```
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
- **`trend` in the live view** is about finished months: the last one against the one before, or the three months up to it against the three before. This month joins once it is over. A period is `null` below 5 opportunities.
- **Six months of history** means that the junior's first scored first draft, in any skill, is from the first of the six months or earlier.
- **`months`** are the six finished months up to the one the trend is about, oldest first. `rate` and `range` are `null` below 5 opportunities.
- **`coaching.closed`** counts `fixed_after_*`, `revealed` and `short_on_time` in the same 90 days. Overridden and disputed problems and `not_scored` events are left out.

**Who can see it:** `/me/progress` is for the junior only: it is live, and `coaching` counts hints and "short on time". Managers get finished months instead.

## Managers

| Endpoint | Status | Takes | Answers |
|---|---|---|---|
| `GET /team/juniors` | built | | `{ juniors: [{ id, name }] }`, only their own |
| `GET /team/overview` | M7.1 | `?month=` | `{ month, months, juniors: [{ id, name, skills: [Estimate] }], summary }`; `summary` (M7.5) names no junior |
| `GET /team/juniors/:id` | M7.1 | `?month=` | `ManagerView`; adds a line to the view log (M7.7) |
| `POST /team/juniors/:id/reports` | M7.4 | `{ from, to }`, finished months | 201 `{ id }`, a draft |

`ManagerView = { junior: { id, name }, month, months, skills: [Estimate], sharedExamples, questions }`. `month` is by default the last finished one; an unfinished month gives 422. `months` lists what can be chosen. A junior who isn't theirs: 404 `junior_not_found`. The team overview isn't logged; `viewed_thing` has only the junior's page and reports.

### What managers can never read

| Endpoint | Comes only from | So it can't contain |
|---|---|---|
| `GET /team/juniors` | `users`, `manager_assignments` | anything but names |
| `GET /team/overview` | `skill_snapshots` | short on time, disputes, hints, single mistakes, live numbers, work text |
| `GET /team/juniors/:id` | `skill_snapshots`, `shared_examples`, `number_questions` | the same; work text only if the junior shared it |
| `GET /playbook/hard-for-everyone` | a database function that returns counts per rule | names, or a rule with fewer juniors than the minimum |
| Reports, all endpoints below | `skill_snapshots`, `readiness_reports`, `number_questions` | short on time, disputes, hints, work text |

Three locks: row-level security gives managers no row of `mentor_threads`, `mentor_messages`, `disputes`, `findings`, `checks`, `work_items` or `evidence_events`; `skill_snapshots` has no column for coaching; and a test (M5.5, M7.1) fills all of them and compares every manager answer with the shapes on this page.

There is no endpoint that tells a manager about one mistake, that something just happened, or that a junior is working.

## Shared examples, questions and the view log

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /me/shared-examples` | junior | M7.1 | | `{ examples: [{ id, workItemId, type, title, note, sharedAt }] }` | |
| `POST /me/shared-examples` | junior | M7.1 | `{ workItemId, note }` | 201 `{ id }` | 409 `not_submitted` |
| `DELETE /me/shared-examples/:id` | junior | M7.1 | | `{ deleted: true }` | 404 `example_not_found` |
| `GET /me/views` | junior | M7.7 | **paged** | who opened their page or a report, and when: `{ viewer, viewed, reportId, viewedAt }` | |
| `POST /me/number-questions` | junior | M7.7 | `{ skill, month or reportId, text }` | 201 `{ id }` | |
| `PUT /number-questions/:id/answer` | manager | M7.7 | `{ text }` | `{ answered: true }` | 404 `question_not_found` |

- A shared example is the **submitted** version with the junior's note. Never an earlier draft, the findings or the conversations. In `ManagerView` it also has `content`.
- **Who can see it:** the junior and their managers. The view log is for the junior; a manager's own entries are readable to them but shown nowhere.
- Opening the same page again within an hour adds no second line, or reloading would fill the log.
