# Readiness reports and admin

Part of [api.md](../api.md).

## Readiness reports

Made with `POST /team/juniors/:id/reports` ([Managers](progress-and-managers.md#managers)).

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /reports` | manager, junior | built | `?junior=` | `{ reports: [{ id, junior, from, to, state, createdAt }], deletedDrafts: [{ id, junior, from, to, deletedAt }] }`, newest first | |
| `GET /reports/:id` | manager, junior | built | | `Report`; a manager's visit is logged | |
| `DELETE /reports/:id` | the manager who wrote it | built | | `{ deleted: true }`, a draft only | 409 `report_not_a_draft`; 403 `not_your_draft` |
| `POST /reports/:id/share` | manager | built | | `{ state: "shared" }` | 409 `report_not_a_draft` |
| `PUT /reports/:id/comments` | junior | built | `{ comments: [{ section, text }] }`: all comments, at most one per section and 2,000 characters each; can be changed until it is final | `{ state: "commented" }`, or `"shared"` when none is left | 409 `report_final` |
| `PUT /reports/:id/done` | junior | built | `{ done }`: "I'm done", or taken back; until it is final | `{ done }` | 409 `report_final` |
| `POST /reports/:id/finalize` | manager | built | | `{ state: "final" }` | 409 `waiting_for_junior`, `report_final`, `unanswered_question` |

```
Report = {
  id, junior: { id, name }, manager: { id, name } | null,
  from, to, state: "draft" | "shared" | "commented" | "final",
  notes: ["measured_before_groundworks_help", "other_tools_may_have_been_used", "people_decide",
          "only_about_written_work", "junior_has_not_commented"?],
  skills: [ToldEstimate & { hardForMany }],
  strengths: [Statement], needsSupport: [Statement],
  comments: [{ section: "skills" | "strengths" | "needs_support", text }],
  questions: [{ id, skill, from, to, text, answer: { text, by } | null,
                askedOn, holdsUntil }],                      // a day in UTC; a moment or null
  createdAt, sharedAt, doneAt, finalizedAt
}
Statement = {
  skill, opportunities, problems, rate, range, label,        // the whole period
  reason: "level" | "change",
  change: { label: "improving" | "slipping", before: Period | null,
            now: Period & { range, label } | null } | null,  // the later months
  hardForMany
}                                                            // M7.5 adds the text
```
- 404 `report_not_found`, also for the junior while it is a draft.
- `manager` is who made it. Every manager the junior has now can read, share and finalize it.
- No score and no recommendation: there is no field for one.
- **`notes`** are what a reader must always be told; the web app has the sentences. The first four are always there (D-016, D-020, D-030), also on a report made final before one of them existed: they are how to read a report, not part of what it froze.
- **`skills`** has every skill of the firm, also those without evidence, in a fixed order that is no ranking. `months` are those of the period, and `trend` is the one frozen for the last month.
- **Small counts:** `problems`, `rate`, `range` and the periods can be `null`, also when the period has 5 checks or more ([why](progress-and-managers.md#small-counts)). The label, the list and the reason stay. A final report has all counts in its stored content; they are left out each time it is read, so this holds for old reports too.
- **The later months** (D-033): `change.now` has their own `label` and `range`, because with the reason `change` they decided the list, and `label` of the whole period can say the opposite. Both follow from the counts beside them (`tellChange` in `packages/core/src/skills/readiness.ts`), so they tell nothing new. When the counts aren't told, `now` is `null`, label included. Calculated on every reading and never stored, so final reports from before have them too.
- **`hardForMany`** (D-029): `true` when at least half of the juniors find a rule in this skill hard. See [below](#when-many-juniors-find-a-rule-hard).
- `unanswered_question`: a question holds the report back ([below](#questions-without-an-answer)). A final report keeps the questions it was made final with.
- A PDF is the browser's print of the page, not an endpoint.

### Which skills are named
Fixed rules (`packages/core/src/skills/readiness.ts`) over the period's frozen counts. A skill is in one list at most. The first that fits:

1. **Strength, `change`:** clearly improved between the first and the second half of the period, and the second half can't be "Needs work".
2. **Needs support, `change`:** clearly slipped, and the second half can't be "Strong".
3. **Needs support, `level`:** the period's label is "Needs work", so the whole likely range is above 30%.
4. **Strength, `level`:** a problem in at most 10% of at least 20 checks, a range that can't be "Needs work", and no clear slip.

"Clearly" is the test of a trend (D-018). With an odd number of months the first half has one more. Everything else is in `skills` only: too little evidence, an early signal, or in between.

### When many juniors find a rule hard
A skill can need support because of the standard or the training, and not because of the person. So `hardForMany` is `true` for a skill when at least one of its rules was hard for everyone (`skill-model.md`) in the 90 days up to the end of the period's last month.

The sentence on the page (M7.6): "At least half of the juniors with enough checks find a rule in this skill hard. That can be the standard or the training, and not the person." (Not "most": the rule is flagged from exactly half on.)

- **Wherever the skill is:** in `skills` and in its statement, whichever list that is in. It never decides or changes the list.
- **Yes or no only:** not which rule, how many juniors or who. It needs at least 5 juniors with enough checks.
- **`false` claims nothing.** It also stands for "too few juniors to say", and for a report made final before this field existed. So show the sentence for `true`, and nothing for `false`.
- **Like the numbers,** it is read live until the report is final, and then frozen with it.

### The steps
draft → shared → commented → final. Nothing goes back to a draft.

- **When it can become final (D-030):** once the junior says "I'm done" (`doneAt`), or 7 days after sharing, whichever is first. `waiting_for_junior` before that. A saved comment alone never makes it possible.
- **"I'm done"** is the junior's alone, needs no comment, and can be taken back until the report is final. Saying it twice keeps the first moment. Both read `doneAt`.
- **Without a comment** the report has the note `junior_has_not_commented`: that isn't agreement.
- **Reports that were shared before D-030** follow it too: they wait for "I'm done" or the 7 days, also those with a comment. Final ones stay as they are.
- **A junior who takes every comment back** makes it "shared" again. The 7 days still count from sharing.
- **Until it is final** a report has no numbers of its own: each reading takes them from the snapshots. A month corrected after an upheld dispute is therefore right for both at once. **Final** freezes the numbers and the lists, and those months are no longer corrected (D-024).
- **Making the same draft twice** answers the first one.
- **When the junior gets another manager,** the new one carries on and the old one is out at once.

### Questions without an answer
A question about one of the report's months holds it back until it is answered, and for ten working days at most (D-030).

- **Ten working days** are Monday to Friday, in UTC, without holidays, from the day after it was asked to the end of the tenth: asked on Friday 25 December, it holds until Saturday 9 January, 00:00 UTC. The database calculates it (`app_question_holds_until`). `holdsUntil` stays there when it is over, so compare it with the time.
- **`holdsUntil` is null** when the question doesn't hold this report: it has an answer, was asked after "I'm done", or the report is final. When the junior takes "I'm done" back, it counts again.
- **Every question is in the final report.** One without an answer is there as "Asked on 9 December 2026, not answered by the time this report became final." Answering it later changes nothing in that report; the answer is on the junior's page.
- Nobody else is asked, and nobody gets a message.

### Deleting a draft
- **Who and what:** the manager who wrote it, while it was never shared. A shared report can't be deleted by anyone. When that manager's account is gone, nobody can delete the draft.
- **What stays** (`deletedDrafts`), for the junior and their managers alike: whose draft, its months and when it was deleted. No numbers, no text, and not who deleted it. So trying several periods can be seen.

**Who can see it:** the junior and their managers, the same content. As a draft only the managers, but every number in it is already on the junior's page.

## Admin: disputes and rule health

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /admin/disputes` | built | `?status=open` (default), `decided` or `expired`; `?limit=` up to 100; `?after=` an id | `{ items: [Dispute], next }` | |
| `PUT /admin/disputes/:id` | built | `{ decision: "upheld" or "rejected" }` | `{ id, status }` | 404 `dispute_not_found`; 409 `already_decided`, `dispute_expired` |
| `GET /admin/rules/health` | built | | `{ month, rules: [RuleHealth] }` | |
| `GET /admin/sheet-words`, `PUT /admin/sheet-words` | built | `{ settings: { words, required, marks }, changedAt }`, null the first time | the settings, `changedAt`, `changedBy`; ours if the firm stored none ([sheets.md](../sheets.md)) | 409 `changed_elsewhere` |
| `GET /admin/missed-problems`, `PUT /admin/missed-problems/:id` | built | | reports of problems the checker missed, and the decision: [missed-problems.md](missed-problems.md) | |
| `POST /admin/playbook/imports`, `GET /admin/playbook/imports/:id` | M8.1 | | upload a document; the proposed rules with their passage | |
| `PUT /admin/playbook/proposals/:id` | M8.2 | | edit, approve or reject a proposal | |
| `POST /admin/playbook/rules/test` | M8.2 | | run a rule on its own good and bad example | |

**Who can see it:** admins. Managers can call none of these.

```
Dispute = {
  id, status: "open" | "upheld" | "rejected" | "expired", disputedOn, reason,
  rule: { id, version, newestVersion, rule },   // as in the version the work was judged by
  places: [{ id, kind, location, span, quote }],
  type: "email" | "workpaper", content          // the one revision; null once deleted
}
RuleHealth = {
  id, enabled, version, scored, title,
  opportunities, findings,                      // both null below 5 juniors
  disputes, waiting, upheld,
  missed,                                       // null below 5 juniors
  falseAlarms: { rate, range } | null, hardForEveryone
}
```

### The queue
- **Nothing says whose work it is:** no name, no id of the work or the conversation, only the day of the dispute. A signature in the text can still show it.
- **All places** of the disputed rule in that revision, because a decision is about all of them.
- `open` has the longest waiting first, since its text is deleted first. The others have the newest first.
- **`expired`:** the text was deleted before anyone decided (schema.md, "Retention"). Nobody can judge it any more, so it can't be decided, the first draft stays as it was, and it is never counted as upheld or rejected.

### A decision
Once, for good. Everything happens in one transaction. Of two admins at the same moment one decides, the other gets `already_decided`.

- **Upheld:** the conversation closes as `disputed_upheld`, also one that had closed otherwise. The first draft counts as correct, and its month is corrected unless a final report uses it (D-024).
- **Rejected:** the conversation goes on where it stopped ([conversations.md](conversations.md#after-a-decision)).

### Rule health
- **Counted per piece of work**, however often it was checked.
- **Which versions:** those that check the same as the newest. An edit of the title, severity, source or guiding questions keeps the counts, any other starts again.
- **Fewer than 5 juniors:** `opportunities`, `findings` and the rate are null. They would be close to one person's error rate. Disputes are always there: an admin sees each one anyway.
- **`falseAlarms`** is upheld disputes out of findings, from 5 findings on, with the range it is likely in. It is what is *known*: a false alarm nobody disputed isn't in it.
- **`missed`:** [missed-problems.md](missed-problems.md#rule-health).
- `hardForEveryone` is about `month`, the last finished one, as in `GET /playbook/hard-for-everyone`.
