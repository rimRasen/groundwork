# Reviewing AI drafts (M15.2, M15.3)

Part of [api.md](../api.md). For juniors only, and only about their own reviews. Someone else's review is a 404. Nothing here writes evidence.

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /exercises` | built | | `{ drafts: [{ id, type, title, engagement, state, finishedAt }] }`, state `new`, `started` or `finished` | |
| `GET /exercises/:id` | built | | `{ type: "exercise", id, engagement, work: { type, content }, review: Review or null }`, the newest review | 404 `exercise_not_found` |
| `POST /exercises/:id/reviews` | built | | 201 `Review`: the open one if there is one, else a new attempt | 404 `exercise_not_found` |
| `POST /draft-reviews/:id/marks` | built | `{ place, reason, certainty }` | 201 `Review` | 409 `review_finished`, `already_marked`, `too_many_marks` (40), `draft_changed` |
| `PUT /draft-reviews/:id/marks/:markId` | built | `{ reason, certainty }` | `Review` | 404 `mark_not_found`, 409 `review_finished` |
| `DELETE /draft-reviews/:id/marks/:markId` | built | | `Review` | the same |
| `POST /draft-reviews/:id/finish` | built | `{ decision }`: `send`, `fix` or `reject` | `Review` with its result | 409 `review_finished`, `draft_changed` |
| `PUT /draft-reviews/:id/problems/:problemId/level` | built | `{ level }`, the `nextLevel` | `Review` with the next hint | 404 `problem_not_found` (also for a found one), 409 `level_not_next` |
| `GET /me/judgment` | built | | `Judgment`: the numbers about the first finished review of each draft | |

All under `/draft-reviews/:id` answer 404 `review_not_found` for a review that isn't there.

```
place = { location: "email.subject" | "email.body", span: { start, end } }
      | { span: { cells: ["D16"] } }                      // the API works out the location
      | { location, span: null }                          // something is missing there:
          // email.body, email.footer, email.attachments, wp.lines, wp.legend
certainty = "not_sure" | "fairly_sure" | "very_sure"
Review = {
  id, attempt, startedAt,
  marks: [{ id, location, span, quote, reason, certainty,
            problems: [problemId] | null }],              // null until finished, [] if none planted there
  result: null | {                                        // null until finished
    finishedAt, decision,
    problems: [{
      id, caught, places: [{ location, span }],
      level, nextLevel,                                   // null for a found one
      messages: [{ level, text }], section: { document, section } | null,
      solution: null | { rule: { id, title, statement }, changes, consequence }
    }]
  }
}
```

```
Judgment = {
  drafts,                                                 // first finished reviews
  found: Share,                                           // of the planted problems
  falseAlarms: Share,                                     // drafts with a mark where none was planted
  tellsApart: true | false | null,                        // found clearly higher than falseAlarms
  certainty: { sure: Share, lessSure: Share,              // marks at a planted problem
               sureIsRight: "more_often" | "less_often" | "no_clear_difference" | null },
  spotting: null | { rules } & Share                      // problems with rules they follow themselves
}
Share = { count, of, rate, range: { low, high } }         // rate and range null below 5
```

- **`/me/judgment`** is live and stored nowhere. How each number is made: [judgment.md](../judgment.md). `spotting` says how many rules, never which.
- **Nothing before finishing** tells whether, where or how many problems were planted. An open review of a fine draft looks the same as one of a bad draft (test on the raw answers).
- **After finishing** a missed problem has its place at once, its question at level 1, its section at level 2, and `solution` only at level 3. A found one has its `solution` at once.
- **A draft is offered** only if the firm's playbook has every rule of its problems, switched on. A draft hidden for that reason isn't in the list.
- **A draft that was edited** since a review began: an open review is dropped at the next start, a finished one stays stored but isn't shown, because its marks point into another text.
