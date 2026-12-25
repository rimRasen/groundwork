# Problems the checker missed (M8.4)

Part of [api.md](../api.md). Disputes catch what the checker found by mistake; this is for what it didn't find.

| Endpoint | Who | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /work-items/:id/missed-problems` | junior | | `{ reports: [Report] }`, newest first | 404 `work_item_not_found` |
| `POST /work-items/:id/missed-problems` | junior | `{ rule, place, note, revision }` | 201 `{ reported: true }` | 404 `work_item_not_found`, `not_checked_yet` |
| `POST /team/shared-examples/:id/missed-problems` | manager | `{ rule, place, note }` | 201 `{ reported: true }` | 404 `example_not_found`, `not_checked_yet` |
| `GET /admin/missed-problems` | admin | `?status=open` (default), `decided` or `expired`; `?limit=`, `?after=` as for disputes | `{ items: [Missed], next }` | |
| `PUT /admin/missed-problems/:id` | admin | `Decision` | `{ id, status, ruleApplied? }` | see below |
| `PUT /admin/missed-problems/:id/workpaper` | admin | form: `rule`, `file` (.xlsx), `cells`, `references`, `initials` | the same | the same, and upload errors |

```
rule:  a rule's id, or null                      // null: not known, or there is none
place: { field: "subject" | "body", start, end } | { cells: ["B10"] } | null   // null: something is missing
note:  1 to 1,000 characters
Report = { id, isMine, reporter, reportedOn, rule, location, span, quote, note,
           status: "open" | "accepted" | "rejected" | "expired" }
Missed = { id, status, reportedOn, note, location, span, rule, decidedRule, neededRule, type, content }
Decision = { decision: "rejected" }
         | { decision: "accepted", rule, example }      // an email; a workpaper comes as a form
         | { decision: "found_now", rule }
         | { decision: "rule_needed", neededRule }
```

## Reporting
- **Who:** the junior about their own checked work, and a manager about work the junior shares with them now. The database decides this too (`app_may_report_missed`).
- **The junior sees every report** about their work, word for word, with the manager's name. The manager's page says so before sending.
- **A manager gets no answer about the check:** not what it found, and later not what an admin decided. Either could say something about a single mistake.
- **Nothing else changes:** no evidence, number, month, finding or conversation. A test compares all of them before and after.
- A report about a shared email shows that email to an admin. The junior reads this before they share.

## The queue
As for disputes: no name, no id of the work, nothing about who reported it, and `expired` once the text is deleted. A signature, initials or the note itself can still give a person away, and the page says so.

## A decision
Once, for good. The decision and the example are stored in one transaction. The model is asked before it, so that no transaction waits for an answer; whoever decided in the meantime wins.

- **`accepted`** needs an example that the current checker fails. The checker is run on it: 409 `checker_finds_it` if it finds the problem, 503 `checker_unavailable` if the model doesn't answer, 409 `example_not_checkable` if it can't be tried. Then nothing is stored and the report stays open.
  - **Finding it** means: for an exact rule, a finding that touches the expected place. For a rule the model judges, any problem with that rule, because the model may quote other words.
  - `ruleApplied: false` says that the rule wasn't used on the example at all.
- **`found_now`:** it was missed, but the checker is better by now. No example.
- **`rule_needed`:** no rule asks for this. The admin notes what one should ask.
- **`rejected`:** nothing was missed.

**The example is made up.** 422 `copied_from_work` with `repeated: [words]` refuses, in the example and in `neededRule` (`apps/api/src/missed/copied.ts`):
- six words in a row that are in the work. Shorter ones are ordinary language ("please let me know if");
- a number of 1,000 or more that is in the work, however it is written. Years don't count;
- the recipient, the client, the engagement, and the junior's name if it can be read in the work.

What the playbook itself says, such as the confidentiality notice, may be repeated. **It can't notice** a changed word in every sentence, small amounts, or other people's names. That is why the page asks the admin to change names, amounts and clients.

## Rule health
`missed` is the number of pieces of work in which an admin agreed that the rule had missed something (`accepted` or `found_now`). It is null below 5 juniors, like `findings`. It counts for the version of the rule that checked the work. There is no rate: few people look for missed problems, so the real number is higher.
