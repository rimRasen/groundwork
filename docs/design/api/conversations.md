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
| `PUT /threads/:id/level` | built | `{ level }`, which must be `nextLevel` | shows the next level. Level 3 closes it as `revealed` |
| `POST /threads/:id/messages` | built | `{ text }`, 1 to 2,000 characters | stores it and answers with the mentor's reply, within about 5 seconds. "I don't know" goes one level up, asking for the answer goes to 3 |
| `POST /threads/:id/fine-as-it-is` | built | | closes a `question` without a trace in any number: the outcome is `fine_as_it_is`, which never becomes an evidence event |
| `POST /threads/:id/short-on-time` | M5.5 | | goes to level 3 and closes as `short_on_time` |
| `POST /threads/:id/dispute` | M5.5 | `{ reason? }`, up to 1,000 characters | stops the mentor until an admin decides |

All answer a `CheckView`. Errors: 404 `thread_not_found`; 409 `level_not_next`, `not_a_question`, or the state (`thread_waiting`, `thread_disputed`, `thread_closed`). Repeating a level, a closing or a dispute that already happened changes nothing and is not an error, so a double click can't skip a level. If the model can't reply within 4.5 seconds, a template does. Once the work item is closed: 409 `work_item_closed`.

**Typing back, in detail**
- The same text sent again while its reply is on the way isn't stored or answered twice. That second request answers at once, without the reply. If the reply never came (the server stopped), sending the text again after 9 seconds gets one.
- A reply that comes after the conversation closed or went up a level is dropped. One exception: the worked example someone asked for is still shown if the conversation is open.
- "It's fine as it is" on a `waiting`, `disputed` or otherwise closed conversation answers its state.

| Thread is | Next level | Message | Short on time | Dispute |
|---|---|---|---|---|
| `waiting` | `thread_waiting` | `thread_waiting` | yes | yes |
| `open` | yes | yes | yes | yes |
| `disputed` | `thread_disputed` | `thread_disputed` | shows the fix, stays disputed | nothing changes |
| `closed` | shows more, outcome stays | `thread_closed` | shows the fix, outcome stays | yes, outcome stays until decided |

- When a conversation closes or is disputed, the next waiting one opens in the same answer.
- A more severe finding that arrives late goes to the front of the waiting ones. It never replaces an open conversation.
- **Until M5.4:** a closed conversation whose problem comes back stays closed, and the mentor says nothing itself after a revision ("That works now.", or the same hint once more).
- **Fixed** needs a result: a thread closes only when the newest check did look at its rule and found nothing, or the rule no longer applies. While `pending` is `true` it stays as it is, also after a check that failed.
- **Order of `threads`:** open ones in the order they opened, then waiting ones in the order they will open, then the rest. A waiting one whose rule is still `pending` isn't opened.
- **Submitting** (M5.4) closes open and waiting threads as `overridden`. Their hints stay readable, and help still works as in the row `closed`.

**Who can see it:** the junior only. An admin sees a disputed finding, never the messages.
