# API contract (M2.6)

Every endpoint of the MVP: who may call it, what it takes, what it answers, and who can see it. The screens that use them are in `screens.md`.

**Status column:** `built` means it is on `main` and described as the code behaves. A slice number (`M4.5`) means that slice builds it. `outline` means the path and purpose are agreed, and the slice settles the details. A change to anything else here needs an update of this page.

## Rules for every endpoint

| | |
|---|---|
| Address | The web app calls `/api/...`. The proxy removes `/api`, so paths here start without it. |
| Signing in | A session cookie. No cookie, or an expired one: 401 `not_signed_in`. |
| Role | Checked before the input: the wrong role gets 403 `forbidden`. |
| Someone else's data | 404, never 403, so an answer doesn't confirm that something exists. The database refuses it too (row-level security, `schema.md`). |
| Format | JSON in and out. Uploads are `multipart/form-data`. |
| Unknown fields | Ignored, except inside an email's `content` and inside a rule, where they are an error. |
| Moments | ISO 8601 in UTC: `2026-12-08T09:30:00.000Z`. The web app shows local time. |
| Days and months | `2026-12-08` and `2026-12`. A month runs from its first to its last day in UTC. |
| Rates | Unrounded fractions, `0.15`. The web app rounds to whole percents. |
| Text | Codes and data, never interface sentences. Exceptions, because they are content: playbook text, the mentor's messages, and the wording of summaries and reports (M7.5). |
| Missing values | `null`. The text of old work is `null` once it has been cleared (M3.8). |

### Errors
```
{ "error": { "code": "invalid_input", "fields": ["content.subject"] } }
```
`fields` comes with `invalid_input`, `issues` with `not_the_template`. Any endpoint can answer:

| Status | Code | When |
|---|---|---|
| 401 | `not_signed_in` | no valid session |
| 403 | `forbidden` | signed in with the wrong role |
| 404 | `not_found` | no such path |
| 422 | `invalid_input` | wrong input; `fields` names it by its path |
| 500 | `internal_error` | our fault. Today also a body that isn't readable JSON or form data |

The tables below list only further errors. `/auth/*` is the exception to the format: Better Auth answers `{ "code": "INVALID_EMAIL_OR_PASSWORD", "message": "..." }`.

### Long lists
Most lists are short (one firm, one junior) and come whole. Lists that only grow, marked **paged**, take `?limit=` (1 to 100, default 50) and `?after=`, and answer `{ items, next }`. Pass `next` as `after` for the next page; `null` means the end. Newest first.

## Signing in

| Endpoint | Who | Status | Takes | Answers |
|---|---|---|---|---|
| `POST /auth/sign-in/email` | anyone | built | `{ email, password }` | 200 and the cookie; 401 for a wrong email or password, without saying which |
| `POST /auth/sign-out` | signed in | built | `{}` | 200 |
| `GET /me` | signed in | built | | `{ user: { id, name, email }, organization: { id, name }, role }`, role `junior`, `manager` or `admin` |
| `GET /health` | anyone | built | | `{ status, database }`; 503 when the database doesn't answer |

Better Auth answers more paths under `/auth`. The web app uses only these two. Signing up is switched off.

## People (admin)

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /admin/users` | built | | `{ users: [{ id, name, email, role, managerIds }] }`, by name | |
| `POST /admin/users` | built | `{ name, email, password, role }`, password 12 to 128 characters | 201 `{ id }` | 409 `email_taken` |
| `POST /admin/assignments` | built | `{ managerId, juniorId }` | 201 `{ assigned: true }`, also when it already was | 422 `invalid_assignment`: not a manager and a junior of this firm |
| `DELETE /admin/assignments/:managerId/:juniorId` | M3.2 (new) | | `{ assigned: false }`, also when it already was | |
| `DELETE /admin/users/:id` | M3.8 | | `{ deleted: true }`. Everything of theirs goes too | 404 `person_not_found`, 409 `cannot_delete_yourself` |

Without the `DELETE` on assignments, a junior who changes manager stays visible to the old one.

**Who can see it:** admins see names, email addresses and who manages whom. Never skills, coaching or work.

## Playbook

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /playbook` | signed in | built | | `{ documents: [{ id, path }], skills: [{ id, area, name, description }], rules: [RuleNow] }` | |
| `GET /playbook/rules/:id` | signed in | built | | `RuleNow` and `versions: [{ version, scored, createdAt, rule }]`, newest first | 404 `rule_not_found` |
| `GET /playbook/sections/:document/:section` | signed in | M5.2 | `CCS`, `2.2` | `{ document: { id, name }, section, title, text }` | 404 `section_not_found` |
| `GET /playbook/hard-for-everyone?month=` | signed in | M7.1 | a month, default the last finished one | `{ month, rules: [{ id, title, skill, juniors }] }`; `juniors` is how many had enough checks. Never who | |
| `POST /admin/playbook/rules` | admin | built | a rule (`playbook.md`) | 201 `{ id, version }` | 409 `rule_exists` |
| `PUT /admin/playbook/rules/:id` | admin | built | `{ version, rule }`, the version the admin was looking at | `{ id, version }`; the same version if nothing changed | 404 `rule_not_found`, 409 `rule_changed`: someone else saved first |
| `PUT /admin/playbook/rules/:id/enabled` | admin | built | `{ enabled }` | `{ id, enabled }` | 404 `rule_not_found` |

- `RuleNow` is `{ id, enabled, version, scored, rule }`. Read `enabled` there: inside `rule` it is always `true`.
- When a rule is refused, `fields` holds paths inside the rule: `check.params.pattern`.
- M5.1 adds `questions` to `rule` (D-023).
- Juniors may read the whole playbook. That gives nothing away as long as no finding says which rule it is about, so the web app must never guess the rule from a place.

## Work items (junior, their own)

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /engagements` (any role) | built | | `{ engagements: [{ code, client, clientName }] }` | |
| `GET /work-items` | built | | `{ items: [{ id, type, engagement, title, updatedAt, state }] }`, last changed first | |
| `POST /work-items` | built | `{ type: "email", engagement, content, aiAssisted? }` | 201 `{ id }` | |
| `POST /work-items/workpaper` | built | form: `engagement`, `file` (.xlsx, 2 MB), `aiAssisted?` (`"true"`) | 201 `{ id }` | upload errors |
| `GET /work-items/:id` | built | | `{ id, type, content, state, engagement: { code, client }, aiAssisted, revision, updatedAt, submittedAt }` | |
| `PUT /work-items/:id` | built | `{ content, aiAssisted? }`; leaving `aiAssisted` out keeps it | `{ revision }` | 409 `not_an_email` |
| `PUT /work-items/:id/workpaper` | built | form: `file` | `{ revision }` | 409 `not_a_workpaper`, upload errors |
| `POST /work-items/:id/submit` | built | | `{ checkId, revision }` | see below |
| `POST /work-items/:id/check` | M4.5 | | `CheckView` | |
| `GET /work-items/:id/check` | M4.5 | | `CheckView` of the newest check | 404 `not_checked_yet` |
| `PUT /work-items/:id/self-review` | M5.8 | `{ looksClean, marks: [{ location, span }] }` | `{ saved: true }` | 409 `already_checked` |
| `POST /work-items/:id/missed-problems` | M8.4, outline | `{ location, rule?, note }` | 201 `{ id }` | |

- **Any `:id`:** 404 `work_item_not_found`. **Any change:** 409 `already_submitted`, and from M3.8 409 `work_item_closed`.
- **Upload errors:** 413 `file_too_large`, 422 `not_an_xlsx_file`, 422 `not_the_template` with `issues: [{ cell?, problem, expected? }]`; `problem` is `sheet_missing`, `label_expected`, `number_expected`, `section_missing`, `no_lines` or `text_too_long`.
- **`content` of an email:** `{ to, subject, body, attachments }`. `to` is `{ type: "client", client, name }` or `{ type: "internal", name }`; attachments are file names. Limits: subject 300, body 20,000 characters, 20 attachments. **Of a workpaper:** the parsed sheet (`packages/core/src/work/workpaper.ts`).
- **`state`:** `draft`, `checked` (the current text has been checked), `submitted`, `closed`. Editing a checked item makes it `draft` again. Only the nightly job closes items (M3.8).
- **`revision`** goes up with the first save after a check.
- Self-review can be skipped: then nothing is sent and nothing is recorded.

**Who can see it:** the junior only. Never their manager. An admin sees one revision, and only when the junior disputes a finding on it.

## Checking

Exact checks answer at once; the AI-judged ones can take up to about 20 seconds.

1. The web app saves, then calls `POST .../check`. The exact checks run and are stored before the answer is sent. If AI-judged rules are left, `status` is `running` and they go on in the background.
2. While `status` is `running`, the web app asks `GET .../check` every 2 seconds.
3. It stops at `done` (every rule was handled) or `failed` (some rules could not be checked; what was found is kept). An AI verdict whose quote isn't in the work counts as not checked, after asking once more. So in a `done` check, a rule without a result didn't apply.

**Why ask again** instead of a stream or a second call per rule: one extra `GET` that is needed anyway for reloading the page, nothing to reconnect, and about ten small requests at most. All results of the AI-judged rules arrive together.

### Pressing it again
`POST .../check` looks at the newest check of the current text. It never answers with an error just because of a second click.

| Newest check | On a draft | On a submitted item |
|---|---|---|
| none for this text | starts a check | can't happen |
| `running` | returns it, starts nothing | the same |
| `done` | returns it: the same text gets the same answer | the same |
| `failed` | **runs the same check again**, only for the rules without a result | **the same: this is how a locked item is retried** |

- The item's row is locked while this is decided, so two quick clicks give one check.
- A retry changes neither the text nor the first draft, so it is safe on a locked item.
- If the server stopped halfway, a check would run forever. One that started more than 2 minutes ago counts as `failed`. This needs a `started_at` on `checks`, set again by a retry.
- Someone may save and check again while an older check still runs. The older one finishes and is stored, but only the newest check changes conversations.

### Submitting
Submit locks the item and always runs a new check. Today it answers when that check has ended, and with 500 if it broke, although the item is locked by then. From M4.5 it works like `POST .../check`: it answers a `CheckView`, which contains today's two fields, and a check that fails is a `status`, not an error.

### `CheckView`
One shape for everything the workspace needs. Every action on a conversation answers it too, because one action can open the next conversation.

```
{
  checkId, revision,
  trigger: "check" | "submit",
  status: "running" | "done" | "failed",
  startedAt, finishedAt,
  findings: [{ id, threadId, kind, location, span, quote }],
  threads: [Thread],                 // M5.2: open first, then waiting, then the rest
  selfReview: { spotted, total, marks: [{ location, span, spotted }] } | null,   // M5.8, once done
  hidden: 0                          // M6.7: problems it holds back because help is fading
}
```

- **`findings`** are those of this check only. `kind` is `problem`, or `question` when the checker isn't sure. `span` is `{ start, end }` in the subject or body, or `{ cells: ["B11"] }`. It is `null` when something is missing and there are no words to mark: then the whole `location` is marked.
- If `revision` is older than the item's, the text has changed since. The web app then looks for `quote`, and marks nothing if it is gone.

## Conversations (junior, their own)

A **thread** is one conversation: one rule in one work item, with all its places. Its findings point to it with `threadId`. At most three are `open`; the others are `waiting`.

```
Thread = {
  id, state, kind,
  level: 0 | 1 | 2 | 3,              // the highest level shown
  nextLevel: 1 | 2 | 3 | null,       // 2 straight after 0 if the rule has no prepared question
  pending: boolean,                  // this check has no result for its rule (yet)
  outcome, dispute,                  // dispute: null | "open" | "upheld" | "rejected"
  messages: [{ id, author, level, source, text, createdAt }],
  section: { document, section } | null,
  rule: { id, title, statement, goodExample } | null
}
```
`source` is `template`, `generated` or `typed`, so the panel can say when a reply was written by AI. `kind` is `question` only if all its findings are.

### What the client gets at each level
Before level 3 nothing in any answer names the rule. These fields are **left out by the API**, not hidden by the web app.

| | Waiting | 0 · Flag | 1 · Question | 2 · Pointer | 3 · Worked example |
|---|---|---|---|---|---|
| Findings: `kind`, `location`, `span`, `quote` (the junior's own words) | yes | yes | yes | yes | yes |
| `messages` | none | flag | + prepared question, replies | + pointer | + worked example |
| `section` | `null` | `null` | `null` | **yes** | yes |
| `rule` | `null` | `null` | `null` | `null` | **yes** |

**Never sent, at any level:** the finding's confidence, whether code or AI found it, and the rule's criterion, severity and skill. A finding has no field for a rule, so a log or a browser tool shows none either. The fields follow the level, not the state: a problem fixed at level 1 still doesn't show its rule.

**`question` findings** have the same fields. The mentor's words are already phrased as a question, the web app marks them differently, and one action is added.

### Actions

| Endpoint | Status | Takes | Does |
|---|---|---|---|
| `PUT /threads/:id/level` | M5.2 | `{ level }`, which must be `nextLevel` | shows the next level. Level 3 closes it as `revealed` |
| `POST /threads/:id/messages` | M5.2 | `{ text }`, 1 to 2,000 characters | stores it and answers with the mentor's reply, within about 5 seconds. "I don't know" goes one level up, asking for the answer goes to 3 |
| `POST /threads/:id/fine-as-it-is` | M5.2 | | closes a `question` without a trace in any number |
| `POST /threads/:id/short-on-time` | M5.5 | | goes to level 3 and closes as `short_on_time` |
| `POST /threads/:id/dispute` | M5.5 | `{ reason? }`, up to 1,000 characters | stops the mentor until an admin decides |

All answer a `CheckView`. Errors: 404 `thread_not_found`; 409 `level_not_next`, `not_a_question`, or the state (`thread_waiting`, `thread_disputed`, `thread_closed`). Repeating a level, a closing or a dispute that already happened changes nothing and is not an error, so a double click can't skip a level. If the model can't reply, a template does.

| Thread is | Next level | Message | Short on time | Dispute |
|---|---|---|---|---|
| `waiting` | `thread_waiting` | `thread_waiting` | yes | yes |
| `open` | yes | yes | yes | yes |
| `disputed` | `thread_disputed` | `thread_disputed` | shows the fix, stays disputed | nothing changes |
| `closed` | shows more, outcome stays | `thread_closed` | shows the fix, outcome stays | yes, outcome stays until decided |

- When a conversation closes or is disputed, the next waiting one opens in the same answer.
- A more severe finding that arrives late goes to the front of the waiting ones. It never replaces an open conversation.
- **Fixed** needs a result: a thread closes only when the newest check did look at its rule and found nothing, or the rule no longer applies. While `pending` is `true` it stays as it is, also after a check that failed.
- **Submitting** closes open and waiting threads as `overridden`. Their hints stay readable, and help still works as in the row `closed`.

**Who can see it:** the junior only. An admin sees a disputed finding, never the messages.

## Skills and progress (junior, their own)

| Endpoint | Status | Answers |
|---|---|---|
| `GET /me/progress` | M6.2 | `{ window: { from, to }, skills: [Estimate], coaching: { fixedYourself, closed } }` over the last 90 days |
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
How each is calculated: `skill-model.md`. The web app builds the sentence from these fields.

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

## Readiness reports

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /reports` | manager, junior | M7.4 | `?junior=` for managers | `{ reports: [{ id, junior, from, to, state }] }` | |
| `GET /reports/:id` | manager, junior | M7.4 | | `Report`; a manager's visit is logged | |
| `POST /reports/:id/share` | manager | M7.4 | | `{ state: "shared" }` | 409 `report_not_a_draft` |
| `PUT /reports/:id/comments` | junior | M7.4 | `{ comments: [{ section, text }] }`, can be changed until it is final | `{ state: "commented" }` | 409 `report_final` |
| `POST /reports/:id/finalize` | manager | M7.4 | | `{ state: "final" }` | 409 `waiting_for_comment`, `unanswered_question`, `report_final` |

```
Report = {
  id, junior: { id, name }, manager: { id, name } | null,
  from, to, state: "draft" | "shared" | "commented" | "final",
  skills: [Estimate],
  strengths: [{ skill, text }], needsSupport: [{ skill, text }],
  comments: [{ section: "skills" | "strengths" | "needs_support", text }],
  questions: [{ id, skill, text, answer }],
  createdAt, sharedAt, finalizedAt
}
```
- 404 `report_not_found`, also for the junior while it is a draft.
- `unanswered_question`: the junior asked about a number in these months, or about the report, and nobody has answered.
- `waiting_for_comment` until the junior has commented or 7 days have passed since sharing.
- No score and no recommendation: there is no field for one.
- A PDF is the browser's print of the page, not an endpoint.

**Who can see it:** the junior and their managers, the same content. As a draft only the managers, but every number in it is already on the junior's page.

## Admin: disputes and rule health (M8, outline)

| Endpoint | Slice | What |
|---|---|---|
| `GET /admin/disputes?status=` | M8.3 | **paged.** Rule, finding, the revision it is on, the junior's reason. Not who the junior is, though an email's signature may say it |
| `PUT /admin/disputes/:id` | M8.3 | `{ decision: "upheld" or "rejected" }`; 409 `already_decided` |
| `GET /admin/rules/health` | M8.3 | per rule: opportunities, findings, disputes, upheld, false alarms, missed. Counts only |
| `GET /admin/missed-problems`, `PUT /admin/missed-problems/:id` | M8.4 | **paged.** Reports of problems the checker missed, and the decision |
| `POST /admin/playbook/imports`, `GET /admin/playbook/imports/:id` | M8.1 | upload a document; the proposed rules with their passage |
| `PUT /admin/playbook/proposals/:id` | M8.2 | edit, approve or reject a proposal |
| `POST /admin/playbook/rules/test` | M8.2 | run a rule on its own good and bad example |

**Who can see it:** admins. Managers can call none of these.
