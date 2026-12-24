# Screen sketches (M2.7)

Low-fidelity mock-ups: what is on each screen and what it says. Grey boxes on purpose; the look comes with the real screens. Open a file in `screens/` by double-clicking it. The strip at the top links them all.

**Groundwork has its own web workspace in all of them** (D-007). Add-ins for email and spreadsheets come later (M11, M12).

The endpoints are in [api.md](api.md), the mentor's words in [mentor-policy.md](mentor-policy.md), the numbers in [skill-model.md](skill-model.md). All people, clients and numbers are invented; every rate, range and label follows the formulas in the skill model.

## The screens

| Screen | For | Built in | Uses |
|---|---|---|---|
| [Login](screens/login.html) | everyone | M3.2 | `POST /auth/sign-in/email`, `GET /me`; sign out: `POST /auth/sign-out` |
| [Junior home](screens/junior-home.html) | junior | M3.7 | `GET /work-items`, `GET /engagements`, `POST /work-items`, `POST /work-items/workpaper`, `POST` and `DELETE /me/shared-examples` |
| [Email](screens/junior-email.html) | junior | M3.7, M4.6, M5.6 | `GET` and `PUT /work-items/:id`, `POST` and `GET /work-items/:id/check`, `POST /work-items/:id/submit` |
| [Workpaper](screens/junior-workpaper.html) | junior | M3.7, M4.6, M5.6 | the same, with `PUT /work-items/:id/workpaper` |
| [Mentor panel](screens/mentor-panel.html), every state | junior | M5.6, M5.8 | the check endpoints, `PUT /threads/:id/level`, `POST /threads/:id/...` (`messages`, `fine-as-it-is`, `short-on-time`, `dispute`), `GET /playbook/sections/...`, `PUT /work-items/:id/self-review` |
| Exercises, and one AI draft (not drawn) | junior | M15.2 | `GET /exercises`, `GET /exercises/:id`, `POST /exercises/:id/reviews`, `/draft-reviews/:id/...` |
| [Progress](screens/junior-progress.html) | junior | M6.4 | `GET /me/progress`, `GET` and `POST /practice` |
| [Team](screens/team.html) | manager | M7.2 | `GET /team/overview`, `GET /playbook/hard-for-everyone` |
| [Junior detail](screens/junior-detail.html) | manager; the junior as "What my manager sees" | M7.3 | manager: `GET /team/juniors/:id`, `PUT /number-questions/:id/answer`, `POST /team/juniors/:id/reports`; junior: `GET /me/manager-view`, `GET /me/views`, `POST /me/number-questions` |
| [Readiness report](screens/report.html) | manager, junior | M7.6 | `GET /reports`, `GET /reports/:id`, `POST /reports/:id/share`, `PUT /reports/:id/comments`, `POST /reports/:id/finalize` |
| [Playbook](screens/playbook.html) | admin | M3.4 | `GET /playbook`, `GET /playbook/rules/:id`, `GET /playbook/sections/...`, `GET /playbook/hard-for-everyone`, `POST` and `PUT /admin/playbook/rules`, `PUT .../enabled` |
| [People](screens/people.html) | admin | M3.2 | `GET` and `POST /admin/users`, `DELETE /admin/users/:id`, `POST` and `DELETE /admin/assignments` |

Not drawn: practice exercises (M6.5), importing rules (M8.1, M8.2) and dispute review (M8.3). Their endpoints are still outlines.

## The mentor panel

The work is on the left, the panel on the right; on a phone the panel is below the work. The junior makes every change in the work. The panel has no button that does.

- **One conversation is unfolded**, the other open ones show their first line. The name of a conversation is its place ("Second paragraph", "Cells B11 and B13"), never the problem.
- **Numbers connect** a conversation with its marks. One rule in two cells has one number.
- **Where you are** is a quiet line: Flag · Question · Section · Example.
- **Always there**, below a dotted line: "Short on time: show me the fix" and "I think this is wrong". Also on waiting conversations.
- **The next step says what it is.** "Another hint" for levels 1 and 2, "Show me a worked example" for level 3, so nobody sees the answer by accident.
- **Replies written by AI say so.** Everything else is prepared text.

| State | What the junior sees |
|---|---|
| Not sure (a `question` finding) | dashed mark with "?", the tag "Not sure", an extra button "It's fine as it is" |
| More than three problems | three open, "2 more waiting" with their places; every mark visible, waiting ones lighter |
| AI-judged checks still running | "Still reading your email…"; what is already there can be used |
| A check failed | "Part of the check didn't work", with "Try again", also on a submitted item. Never "nothing found" |
| Something is missing, so there are no words to mark | a line beside the whole text, and "Take another look at the text of this email." |
| Submitted | conversations closed, their help still readable |

What a mark does, by its conversation (M5.6):

| Conversation | Mark in the work | In the list "Places to look at again" |
|---|---|---|
| open | full | yes |
| waiting | light: only its line or border | yes |
| closed: example shown, or submitted as it was | full, because the text is still the same. The next check removes it | yes |
| closed: fixed | none, the check doesn't find it any more | no |
| closed: fine as it is | none | no |
| disputed | light, so the conversation keeps its place | no, the junior has answered |

Any mark also goes away once its words change (M4.6). Numbers stay the same while the page is open, although the order of the conversations changes.

## One email, from first draft to fixed

The whole path with pictures: [walkthrough](screens/walkthrough.html). Lena asks a client for count sheets. Two things are wrong with the email.

| Step | Lena | Groundwork |
|---|---|---|
| 1 · First draft | writes | saves, and says nothing |
| 2 · Check | presses "Check my work" | shows the first conversation at once: "Take another look at the text of this email." |
| 3 · Check complete | | a few seconds later the second: "Take another look at the second paragraph." |
| 4 · Hint | asks for a hint on both, and reads section 3.1 for the first | a question each, then the section. Never what is wrong |
| 5 · Revision | changes both places | saves revision 2, and waits |
| 6 · Fixed | checks again | "That works now.", twice |
| 7 · Submit | submits | one more check, then the email is locked |
| 8 · Progress | opens her progress | both problems count in the first-draft rates (16 of 112 becomes 17 of 116, 20 of 56 becomes 21 of 58), and "You fixed 8 of 10 problems yourself" |

The real page (M6.4) explains step 8: fixing a problem doesn't remove it from the rate, because the first draft is the skill signal.

## What managers see, and where the junior sees the same (D-013)

| Manager screen | Shows | The junior sees the same |
|---|---|---|
| Team: one junior's column | label, "3 of 20" and trend per skill, for a finished month | What my manager sees: the same numbers from the same data |
| Team: the month in short | a summary of the team that names nobody | not shown; it says nothing about one person |
| Team: hard for everyone | rules most juniors struggle with, without names | not shown, for the same reason. The endpoint is open to juniors |
| Junior detail | the numbers per month, trends, shared examples, questions and answers | What my manager sees: the same page. The manager also has a box for a new report, the junior "Question this number" and "opened by" |
| Readiness report | numbers, strengths, needs support, comments | the same report once shared. As a draft only the manager sees it, but its numbers are already on the junior's page |

**On no manager screen:** a single mistake, an alert or notification, who is working now, the current month, a draft, a conversation, hints needed, "short on time", disputes.

**Only for the junior:** live numbers of the last 90 days, "You fixed 6 of 8 problems yourself", practice, the mark "Another AI tool helped me".

## How numbers are shown

- Always together: the label, "3 of 20", the rate and its likely range. In the team table the sentence opens under the label.
- Below 5 checks: "Not enough evidence yet" and "3 of 5 needed". No rate, no chart, never 0%.
- A trend is only "Improving" or "Slipping" when the evidence is clear. Otherwise "No clear change yet".
- Each chart shows the likely range as a bar around the dot. A month with fewer than 5 checks stays empty, and no line crosses it.
- With no evidence in any skill, the page says once why, instead of an empty card per skill.
- The team table has a row per skill, not per area: the skill model has no number for an area.
- No colours for good and bad, and no ranking of juniors.
- Beside every first-draft rate: "Measured before Groundwork's help. Other tools may have been used."

## Reviewing an AI draft (M15.2)

"Exercises" is in the junior's navigation, beside "My work" and apart from it. Every page says "Exercise · written by AI" and that only the junior sees what they do there.

1. **Start.** The page says that the draft may have problems or none.
2. **Mark.** The junior chooses a sentence, a cell, or "Something is missing", then writes why and how sure they are. Click, tap, or arrow keys and Enter. Nothing says whether a mark is right, how many problems there are, or whether there are any.
3. **Decide:** send, fix or reject. After that the marks are final.
4. **Result,** on the same page: what was missed, found, and marked where no problem was planted, and what the decision would have led to. With a found problem comes the junior's own reason, the draft with and without the problem, and what would have happened if nobody had noticed. A missed problem is coached: place, question, section, then the same explanation.
5. **Again,** if they like: without marks, as a new attempt.

**When a mark has found a problem** (`apps/api/src/draft-reviews/match.ts`; code, no model):

| Marked | Counts when |
|---|---|
| words in an email | they overlap the words the checker points at or the words that were changed, and stay inside that paragraph. So one mark over the whole message finds nothing |
| words, where a required text was reworded | they are in the paragraph with the reworded text |
| a cell | it is the problem's cell or one that shows the same problem: the amounts of one line for each other, the difference below for the trial balance, the cells of one sign-off or heading row, a legend entry's two cells. Any cell in another row spoils the mark |
| "something is missing" | that part of the work is where something is missing: the message, its end, the attachments, the legend |

One mark can find several problems at the same place. Code compares only places: a right place with a wrong reason counts as found, and the page says so and shows both side by side.
