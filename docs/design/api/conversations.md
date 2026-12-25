# Conversations with the mentor

Part of [api.md](../api.md).

## Conversations (junior, their own)

A **thread** is one conversation: one rule in one work item, with all its places. Its findings point to it with `threadId`. At most three are `open`; the others are `waiting`.

```
Thread = {
  id, state, kind,
  level: 0 | 1 | 2 | 3,              // the highest level shown
  nextLevel: 1 | 2 | 3 | null,       // 2 straight after 0 if the rule has no prepared question;
                                     // null while waiting or disputed, and after level 3
  exampleFirst: boolean,             // the first time this rule comes up: 3 is allowed as well (D-030)
  pending: boolean,                  // this check has no result for its rule (yet)
  outcome, dispute,                  // dispute: null | "open" | "upheld" | "rejected"
  messages: [{ id, author, level, source, text, createdAt }],
  places: [{ id, kind, location, span, quote }],  // where the last check that found the problem
                                     // found it: findings, so also there once it is fixed
  section: { document, section } | null,
  rule: { id, title, statement, goodExample } | null
}
```
`source` is `template`, `generated` or `typed`, so the panel can say when a reply was written by AI. `kind` is `question` only if all its findings are.

### What the client gets at each level
Before level 3 nothing in any answer names the rule. These fields are **left out by the API**, not hidden by the web app.

| | Waiting | 0 · Flag | 1 · Question | 2 · Pointer | 3 · Worked example |
|---|---|---|---|---|---|
| Findings and `places`: `kind`, `location`, `span`, `quote` (the junior's own words) | yes | yes | yes | yes | yes |
| `messages` | none | flag | + prepared question, replies | + pointer | + worked example |
| `section` | `null` | `null` | `null` | **yes** | yes |
| `rule` | `null` | `null` | `null` | `null` | **yes** |

**Never sent, at any level:** the finding's confidence, whether code or AI found it, and the rule's criterion, severity and skill. A finding has no field for a rule, so a log or a browser tool shows none either. The fields follow the level, not the state: a problem fixed at level 1 still doesn't show its rule.

**`exampleFirst`** is true for an open conversation at level 0 that is the junior's first about its rule (`docs/design/mentor-policy.md`). It tells the junior that a rule is new to them, not which one. A conversation about something with no place to mark opens at level 1 instead of 0, unless it is the first.

**`question` findings** have the same fields. The mentor's words are already phrased as a question, the web app marks them differently, and one action is added.

### Actions

| Endpoint | Status | Takes | Does |
|---|---|---|---|
| `PUT /threads/:id/level` | built | `{ level }`, which must be `nextLevel`, or 3 while `exampleFirst` | shows the next level. Level 3 closes it as `revealed` |
| `POST /threads/:id/messages` | built | `{ text }`, 1 to 2,000 characters | stores it and answers with the mentor's reply, within about 5 seconds. "I don't know" goes one level up, asking for the answer goes to 3 |
| `POST /threads/:id/fine-as-it-is` | built | | closes a `question` without a trace in any number: the outcome is `fine_as_it_is`, which never becomes an evidence event |
| `POST /threads/:id/short-on-time` | built | | goes to level 3 and closes as `short_on_time` |
| `POST /threads/:id/dispute` | built | `{ reason? }`, up to 1,000 characters | stops the mentor until an admin decides |

All answer a `CheckView`. Errors: 404 `thread_not_found`; 409 `level_not_next`, `not_a_question`, or the state (`thread_waiting`, `thread_disputed`, `thread_closed`). Repeating a level, a closing or a dispute that already happened changes nothing and is not an error, so a double click can't skip a level. If the model can't reply within 4.5 seconds, a template does. Once the work item is closed: 409 `work_item_closed`.

**Typing back, in detail**
- The same text sent again while its reply is on the way isn't stored or answered twice. That second request answers at once, without the reply. If the reply never came (the server stopped), sending the text again after 9 seconds gets one.
- A reply that comes after the conversation closed or went up a level is dropped. One exception: the worked example someone asked for is still shown if the conversation is open.
- "It's fine as it is" on a `waiting`, `disputed` or otherwise closed conversation answers its state.

| Thread is | Next level | Message | Short on time | Dispute |
|---|---|---|---|---|
| `waiting` | `thread_waiting` | `thread_waiting` | yes | yes |
| `open` | yes | yes | yes | yes |
| `disputed` | `thread_disputed` | `thread_disputed` | shows the fix, stays disputed until decided | nothing changes |
| `closed` | shows more, outcome stays | `thread_closed` | shows the fix, outcome stays | yes, outcome stays until decided |

- **Short on time** shows only the worked example: no flag or question first, also on a `waiting` one. Once level 3 was shown it changes nothing.
- **A dispute** is one per conversation, for good, and is stored on the first place that the newest check with a result found. An admin can read that revision and every place where its check found the rule, nothing else. The mentor answers with one fixed sentence. No answer repeats the reason. A reason of only spaces counts as none.
- Pressed at the same moment, short on time and a dispute both count. The first one decides whether the conversation is `closed` or `disputed`.
- When a conversation closes or is disputed, the next waiting one opens in the same answer.
- A more severe finding that arrives late goes to the front of the waiting ones. It never replaces an open conversation.
- **Fixed** needs a result: a thread closes only when the newest check did look at its rule and found nothing, or the rule no longer applies. While `pending` is `true` it stays as it is, also after a check that failed.
- **Order of `threads`:** open ones in the order they opened, then waiting ones in the order they will open, then the rest. A waiting one whose rule is still `pending` isn't opened.

### After a revision
What the next check does to a conversation. The mentor speaks at most once per conversation and check, when the result of its rule comes in.

| The problem | `open` | `waiting` |
|---|---|---|
| is gone | "That works now.", closes as `fixed_after_*`, by its level | closes the same way, without a word |
| is gone, but the text there didn't change (AI-judged rules only) | "I looked at this again, and it's fine as it is.", closes as `fine_as_it_is` | closes the same way, without a word |
| is still at one of its places | if the text there changed: the same hint again, once per level, then nothing. If it didn't: nothing | nothing |
| is only at new places | "That works now." and a flag for the new place, in the same conversation; the level stays | nothing |

- **The same place** is a best guess (`apps/api/src/mentor/match.ts`): in an email the words that took the place of the old ones, in a workpaper the same column of the same line (by its description) or legend entry (by its symbol). If something is missing, it is the same `location`.
- **The text didn't change** means its whole paragraph and the words right before and after it, or its whole row in a workpaper. A model that finds the problem elsewhere on unchanged text gets the row "still at one of its places".
- **A problem of another rule** gets its own conversation.
- **A fixed problem that comes back** reopens its conversation as `waiting`: the outcome is cleared, the level stays, and its turn starts with an ordinary flag. If the junior has read the worked example since, it stays closed and the outcome becomes `revealed`. `revealed`, `short_on_time` and `fine_as_it_is` always stay closed.
- **While a dispute is open** no check changes the conversation, whatever it finds: a `disputed` one stays disputed, and a `closed` one keeps its outcome, also when its problem comes back. Its rule keeps the version it was disputed under.

### After a decision
An admin decides once ([reports-and-admin.md](reports-and-admin.md#a-decision)). `dispute` says how, and the web app has the sentence for it; the mentor says nothing of its own.

- **Upheld:** closed as `disputed_upheld`, for good. No later check opens it again, also not for a new problem of the same rule in this piece of work.
- **Rejected, still `disputed`:** it becomes `waiting` at the level it had, and the newest check decides as for any other: its turn starts with an ordinary flag, it closes as fixed if the problem is gone, or as `overridden` if the work was submitted with it. If the junior had read the fix meanwhile ("short on time"), there is nothing left to hint at, so it closes as `short_on_time`.
- **Rejected, already `closed`:** it keeps its outcome. A fixed one whose problem came back while the dispute was open reopens now.

### A rule that is switched off
Its open and waiting conversations close at the next check as `fine_as_it_is`: the junior fixed nothing, and it counts nowhere.

### On submit
Submitting runs a new check, and its results close every open and waiting thread. A disputed one stays disputed:

| The problem | Outcome |
|---|---|
| is found | `overridden`, without a word |
| is found, but only as an uncertain question | `fine_as_it_is`, which counts nowhere (mentor policy, "Outcomes") |
| is gone | as after a revision |
| has no result yet, or the check failed | none: it stays as it is until the check, or its retry, has one |

Nothing opens any more. The hints stay readable, and help still works as in the row `closed`.

**Who can see it:** the junior only. An admin sees a disputed finding, never the messages. Managers and other juniors never learn that there was a dispute.
