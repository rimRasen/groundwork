# Work items and checks

Part of [api.md](../api.md).

## Work items (junior, their own)

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /engagements` (any role) | built | | `{ engagements: [{ code, client, clientName }] }` | |
| `GET /work-items` | built | | `{ items: [{ id, type, engagement, title, updatedAt, state }] }`, last changed first | |
| `POST /work-items` | built | `{ type: "email", engagement, content, aiAssisted? }` | 201 `{ id }` | |
| `POST /work-items/workpaper` | built | form: `engagement`, `file` (.xlsx, 2 MB), `aiAssisted?` (`"true"`), `anyLayout?`, `answers?` ([sheets.md](../sheets.md)) | 201 `{ id }` | upload errors |
| `GET /work-items/:id` | built | | `{ id, type, content, state, engagement: { code, client }, aiAssisted, revision, updatedAt, submittedAt }` | |
| `PUT /work-items/:id` | built | `{ content, updatedAt, aiAssisted? }`; leaving `aiAssisted` out keeps it | `{ revision, updatedAt }` | 409 `not_an_email`, `changed_elsewhere` |
| `PUT /work-items/:id/workpaper` | built | form: `file`, `evenIfOtherReference?` (`"true"`), `updatedAt?`, `anyLayout?`, `answers?`, `askAgain?` (`"true"`: earlier answers don't count) | `{ revision, updatedAt }` | 409 `not_a_workpaper`, 409 `changed_elsewhere` only with `updatedAt`, 409 `other_reference` with `references: { now, uploaded }`: the sheet has another workpaper reference, and the junior hasn't said that they mean it. Upper case and spaces don't matter, and a missing reference isn't another one. Upload errors |
| `DELETE /work-items/:id` | built | | `{ deleted: true }` | 409 `checked_work_stays`: only a draft of which no version was ever checked |
| `POST /work-items/:id/submit` | built | `{ selfReview?, evenIfHeldBack? }` | `CheckView` | 409 `problems_held_back`; see below |
| `POST /work-items/:id/check` | built | `{ selfReview? }` | `CheckView` | with `selfReview`: 409 `already_checked`, `changed_elsewhere` |
| `POST /work-items/:id/show-everything` | built | | `CheckView` with nothing held back, now and later | 404 `not_checked_yet` |
| `GET /work-items/:id/check` | built | | `CheckView` of the newest check | 404 `not_checked_yet` |
| `GET`, `POST /work-items/:id/missed-problems` | built | [missed-problems.md](missed-problems.md) | | |

- **Any `:id`:** 404 `work_item_not_found`. **Any change:** 409 `already_submitted`, and from M3.8 409 `work_item_closed`.
- **Upload errors:** 413 `file_too_large`, 422 `not_an_xlsx_file`, 422 `not_the_template` with `issues: [{ cell?, problem, expected? }]`; `problem` is `sheet_missing`, `label_expected`, `number_expected`, `section_missing`, `no_lines` or `text_too_long`.
- **`content` of an email:** `{ to, subject, body, attachments }`. `to` is `{ type: "client", client, name }` or `{ type: "internal", name }`; attachments are file names. Limits: subject 300, body 20,000 characters, 20 attachments. **Of a workpaper:** the parsed sheet (`packages/core/src/work/workpaper.ts`). One that isn't in our template (M17.5) has `content: null`, the sheet with its `layout` in `sheet`, `notApplying: [{ id, title }]`, the rules it has nothing for, and `missing: [{ name, word, required }]`, the parts and columns that weren't found.
- **`state`:** `draft`, `checked` (the current text has been checked), `submitted`, `closed`. Editing a checked item makes it `draft` again. Only the nightly job closes items (M3.8).
- **`revision`** goes up with the first save after a check.
- **`updatedAt` is the version.** Saving an email sends the `updatedAt` it is based on, as `GET` or the last `PUT` answered it. If a newer one is stored, the answer is 409 `changed_elsewhere` and nothing changes. The item is locked while this is decided, so only one of two saves in the same moment wins. It has milliseconds and goes up by at least one with every save. A workpaper file that somebody just chose replaces the sheet without this question. One that arrives by itself (M3.9) sends `updatedAt` too. The same sheet as the stored one is accepted with any version: it overwrites nothing, and can be one whose answer got lost.
- **`selfReview`** is what the junior marked before the first check (M5.8): `{ updatedAt, looksClean, marks: [{ location, span }] }`. It can be skipped: then nothing is sent and nothing is recorded.
  - It comes with the first check, or with submitting if that is the first check, and is stored in the same transaction. A request of its own could be about a text that changes before the check.
  - `updatedAt` is the version that was marked. If a newer one is stored: 409 `changed_elsewhere`, and nothing is checked.
  - Either `looksClean` is true and `marks` is empty, or the other way round. A place that isn't in the work: 422. `span: null` means that something is missing there.
  - After the first check: 409 `already_checked`, except for the same marks sent twice, which answer the check there is.

**Who can see it:** the junior only. Never their manager. An admin sees one revision, and only when the junior disputes a finding on it, or when the junior or a manager they share it with reports a missed problem in it.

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
- If the server stopped halfway, a check would run forever. One that started more than 2 minutes ago counts as `failed`. The start is `checks.started_at`, set again by a retry. The model gets 90 seconds for all rules together, so a healthy check always ends before that.
- Someone may save and check again while an older check still runs. The older one finishes and is stored, but only the newest check changes conversations.

### Submitting
Submit locks the item and always runs a new check. It answers like `POST .../check`, without waiting for the model. A check that fails is a `status`, not an error.

While a problem is held back (M6.7), submitting is refused with 409 `problems_held_back` and nothing changes, unless the request says `evenIfHeldBack: true`. After submitting nothing is held back.

### `CheckView`
One shape for everything the workspace needs. Every action on a conversation answers it too, because one action can open the next conversation.

```
{
  checkId, revision,
  trigger: "check" | "submit",
  status: "running" | "done" | "failed",
  startedAt, finishedAt,
  findings: [{ id, threadId, kind, location, span, quote }],
  newVersion: { updatedAt, stillThere: [{ findingId, cells }] } | null,
  threads: [Thread],                 // open first, then waiting, then the rest
  selfReview: {                      // only in the first check, and only if the junior looked first
    looksClean,
    marks: [{ location, span, quote, threadIds }],   // [] = the check flagged nothing there
    result: { spotted, total, missed: [threadId] }
  } | null,
  lessHelp: [{ skill: { id, name }, step: 2 | 3, opportunities, problems }],
  hidden                             // how many problems of this check are held back at step 2
}
```

- **`lessHelp`** (M6.7, [fading.md](../fading.md)) names the skills with less help in this work, and the counts that is based on. It is the same whether something is held back or not. Problems that are held back are in neither `findings` nor `threads`.
- **`hidden`** is one number for all skills at step 2, and `null` while the check runs and there is such a skill. That step 3 holds something back is never said, except by refusing to submit.
- **`selfReview.result` and `threadIds`** are `null` until `status` is `done`: "1 of 2" could still become "1 of 3". One rule is one problem, like its conversation, and marking any of its places is enough. Questions count too. The result is calculated when it is read and doesn't change with what happens in the conversations.
- **`threadId`** is `null` only for a check from before conversations existed (M5.2). Checking a changed text gives them.
- **`finishedAt`** is `null` while a check runs, and stays `null` when it counts as `failed` because nobody ended it.
- **`findings`** come in the order of the work: by part, then by place. The order says nothing about the rules. They are those of this check only. `kind` is `problem`, or `question` when the checker isn't sure. `span` is `{ start, end }` in the subject or body, or `{ cells: ["B11"] }`. It is `null` when something is missing and there are no words to mark: then the whole `location` is marked.
- **`newVersion`** (M3.10, [marks.md](../marks.md)) is there when a workpaper has a newer version than the checked one. `updatedAt` says which version it is about, `stillThere` which findings still stand in it and in which cells. A finding that isn't in it may be corrected or not. For an email it is always `null`.
- If `revision` is older than the item's, the text has changed since. For an email, the web app then looks for `quote`, and marks nothing if it is gone or there more than once. While the page is open it follows each edit instead, so words that were removed and typed again aren't marked.
