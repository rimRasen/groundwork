# Screen sketches (M2.7)

Low-fidelity mock-ups: what is on each screen and what it says. Grey boxes on purpose; the look comes with the real screens. Open a file in `screens/` by double-clicking it. The strip at the top links them all.

**Groundwork has its own web workspace in all of them** (D-007). Add-ins for email and spreadsheets come later (M11, M12).

The endpoints are in [api.md](api.md), the mentor's words in [mentor-policy.md](mentor-policy.md), the numbers in [skill-model.md](skill-model.md). All people, clients and numbers are invented; every rate, range and label follows the formulas in the skill model.

## The screens

| Screen | For | Built in | Uses |
|---|---|---|---|
| [Login](screens/login.html) | everyone | M3.2 | `POST /auth/sign-in/email`, `GET /me`; sign out: `POST /auth/sign-out` |
| Choose your own password, Change your password (not drawn) | everyone | D-031, D-032 | `POST /me/password`, `GET /me`, `GET /me/password-resets` |
| [Junior home](screens/junior-home.html) | junior | M3.7 | `GET /work-items`, `GET /me/waiting`, `GET /engagements`, `POST /work-items`, `POST /work-items/workpaper` |
| [Email](screens/junior-email.html) | junior | M3.7, M4.6, M5.6, M7.3 | `GET`, `PUT` and `DELETE /work-items/:id`, `POST` and `GET /work-items/:id/check`, `POST /work-items/:id/submit`, `GET`, `POST` and `DELETE /me/shared-examples` |
| [Workpaper](screens/junior-workpaper.html) | junior | M3.7, M4.6, M5.6, M7.3 | the same, with `PUT /work-items/:id/workpaper` |
| [Mentor panel](screens/mentor-panel.html), every state | junior | M5.6, M5.8, M6.7 | the check endpoints, `POST /work-items/:id/show-everything`, `PUT /threads/:id/level`, `POST /threads/:id/...` (`messages`, `fine-as-it-is`, `short-on-time`, `dispute`), `GET /playbook/sections/...` |
| Exercises, and one AI draft (not drawn) | junior | M15.2 | `GET /exercises`, `GET /me/judgment`, `GET /exercises/:id`, `POST /exercises/:id/reviews`, `/draft-reviews/:id/...` |
| [Progress](screens/junior-progress.html) | junior | M6.4, M6.7 | `GET /me/progress`, `GET /me/less-help`, `GET` and `POST /practice` |
| [Team](screens/team.html) | manager | M7.2 | `GET /team/overview`, `GET /me/waiting`, `GET /playbook/hard-for-everyone` |
| [Junior detail](screens/junior-detail.html) | manager; the junior as "What my manager sees" | M7.3 | manager: `GET /team/juniors/:id`, `PUT /number-questions/:id/answer`, `POST /team/juniors/:id/reports`; junior: `GET /me/manager-view`, `GET` and `DELETE /me/shared-examples`, `GET /me/views`, `POST /me/number-questions` |
| [Readiness report](screens/report.html) | manager, junior | M7.6 | `GET /reports`, `GET` and `DELETE /reports/:id`, `POST /reports/:id/share`, `PUT /reports/:id/comments`, `PUT /reports/:id/done`, `POST /reports/:id/finalize` |
| [Playbook](screens/playbook.html) | admin; managers and juniors read it | M3.4, M9.3 | `GET /playbook`, `GET /playbook/rules/:id`, `GET /playbook/sections/...`, `GET /playbook/hard-for-everyone`, `POST` and `PUT /admin/playbook/rules`, `PUT .../enabled` |
| Disputes (not drawn) | admin | M8.3 | `GET /admin/disputes`, `PUT /admin/disputes/:id` |
| Missed problems (not drawn) | admin; the junior and a manager report from the work's page and the junior's page | M8.4 | [missed-problems.md](api/missed-problems.md) |
| Rule health (not drawn), from the playbook | admin | M8.3 | `GET /admin/rules/health`, `PUT .../enabled` |
| [People](screens/people.html) | admin | M3.2, D-031 | `GET` and `POST /admin/users`, `DELETE /admin/users/:id`, `PUT /admin/users/:id/password`, `POST` and `DELETE /admin/assignments` |

Not drawn: practice exercises (M6.5) and importing rules (M8.1, M8.2). Their endpoints are still outlines.

## Choosing a password (D-031)

- **At the first sign-in,** and after an admin set a new first password: one page that says why in two sentences, with the password from the admin (named like that only here), the new one and the new one again. No navigation, only "Sign out". Any page or request that the API refuses with `password_change_required` leads there, and afterwards to the page that was wanted.
- **After a reset** (D-032) a box above the form has one line for each new first password an admin ever set for this person, newest first: "Priya Nair (admin) set a new first password for you on 25 December 2026, 09:14." Under them, once, what to do if they didn't ask for it. All of them and not only the newest: whoever knows a first password can also choose the next one, so a password chosen in between proves nothing.
- **Later:** the same form, from "Change password" beside the person's name. Under it the same lines as a list with a heading, and nothing when there are none.
- What is wrong is shown at its field, which gets the focus.
- **People page:** "Set a new first password" opens a dialog that says what happens: the old password stops working, the person is signed out everywhere and must choose their own, and will see who did this and when. An admin's own row doesn't have it.

## What waits for you (M9.3)

One quiet line under the title of the page a person opens first. Without news it isn't there.

| Who | Line | Goes away |
|---|---|---|
| Manager, on "Team" | a junior asked about a number | with an answer |
| | a report can be made final | when it is final, or a new question holds it back |
| Junior, on "My work" | a report is ready for your comments | with "I'm done", or when it is final |
| | your question about a number has an answer | after 7 days |
| | an admin answered you about something you disagreed with | after 7 days, or once that work is changed |

- **It isn't an alert.** It never says what a question, an answer or a decision is about, and names no skill, number, piece of work or mistake. A manager gets no line because of a junior's work. Nothing is sent.
- **The junior sees it first:** what a manager's line says about a junior stands on the junior's own pages already. A draft of a report doesn't, so a manager gets no line about it.
- **7 days,** because nothing stores whether an answer was read.
- **It isn't a look:** a manager who only sees the line isn't in "Who opened this page".

## Starting and deleting work (M9.3)

- **Where a file is asked for,** a link downloads the firm's empty workpaper template. It has labels only, no example. It is a file of the web app (`apps/web/public`), written by `build:template`.
- **"Delete this draft"** stands below the buttons until the first check starts. After that there is a result that counts, so the work stays.
- **A file with another reference** than the workpaper it would replace is refused once, with both references. "Replace it anyway" sends it again.

## Finding work, and small screens (M9.3)

- **"My work" with more than 10 pieces** has a search (title, engagement, client) and a choice of state and engagement. It all happens in the browser. The choice stays in the browser tab and not in the address, because it can name a client. A shorter list has none of it.
- **"People" and "Rule health"** are tables where they fit. Below 1024 pixels each row is a card, with its headings and buttons in sight. It is the same table, also for a screen reader.

## The result of a check (M9.3)

- **Order:** the work, the result, then "Did Groundwork miss something?".
- **After submitting** it is about the past: "1 place was still marked when you submitted it."

## The playbook (M9.3)

- **Managers read it,** without the switches, "Edit" and the numbers of "Rule health".
- **Juniors read it too** (D-036): what a rule asks for, why it matters, its skill, severity and section, and every version of that. Not the examples, the questions and how it is checked, which the API doesn't send them. One sentence says that the mentor can go through an example with them; nothing says that something is missing.
- **A version that changed only what a junior doesn't get** says "What the rule asks for is the same as in version 1."
- **A rule that is off** says "Not checked now" in a junior's list and in a sentence on its page.
- **No link from a conversation.** Only the result of a finished review of an AI draft links to the rule, where the rule is named already.

## Following a saved workpaper (M3.9)

Only in browsers that can do it (Chrome and Edge). Elsewhere nothing mentions it.

- **An offer, not a default.** "Follow this file" in the dialog that uploads is off until the junior ticks it, because reading a file again and again needs a clear yes. What it means stands below it, with who gets the text.
- **One quiet box above the sheet:** which file, when the last version came, "Stop following". It is read out politely and never takes the focus.
- **A check stays a click.** "Check my work" takes the newest save first. If that isn't possible, nothing is checked and the box says why. "Submit" never takes along a save that the junior hasn't seen here.
- **A version waits** while a dialog is open, a check is running, or somebody is typing on the page. Half a reply doesn't get lost when it comes in. It also waits when the junior marked places before the first check, because those marks belong to the sheet on the page: then "Take the new version" decides.
- **What a new version does** is the same as after an upload (next section).
- **What goes wrong is one line,** and the last good version stays. A file that is locked, half written or missing is tried again for about 10 seconds before anything is said. Another reference asks: "Replace it anyway".
- **It ends** with "Stop following", submitting, signing out, closing the tab, or a change from elsewhere. Then the box says so, and nothing was overwritten. On another page of ours it pauses.

## Marks after a new version (M3.10)

Which marks stay, and why: [marks.md](marks.md).

- **A mark stays** where nothing it is about has changed, and moves along with its line. The others go.
- **The page says what that means,** below the sheet: this version hasn't been checked, the marks are from the last check, and a mark that is gone doesn't say that the place is right now. No number of marks that went, no praise.
- **The focus** stays on a mark that stays, also in another row. If the mark goes, a followed file's box gets it; after an upload the sentence "This is the new version."
- **Unchanged:** conversations, less help, submitting, and what a manager sees.

## The mentor panel

The work is on the left, the panel on the right; on a phone the panel is below the work. The junior makes every change in the work. The panel has no button that does.

- **One conversation is unfolded**, the other open ones show their first line. The name of a conversation is its place ("Second paragraph", "Cells B11 and B13"), never the problem.
- **Numbers connect** a conversation with its marks. One rule in two cells has one number.
- **Where you are** is a quiet line: Flag · Question · Section · Example.
- **Always there**, below a dotted line: "Short on time: show me the fix" and "I think this is wrong". Also on waiting conversations.
- **The next step says what it is.** "Give me a hint" while there was none, then "Another hint", "Show me a worked example" for level 3, so nobody sees the answer by accident.
- **The first time a rule comes up** (D-030), two equal buttons take the place of "Give me a hint": "Think it through" and "Show me an example", under one sentence that says that no manager or admin sees the choice.
- **After the worked example** the panel says that the work still has to be changed and checked again, as long as the place is as it was.
- **After a new version of a workpaper** a conversation whose mark is gone says that it was in the version before, not that the junior changed that place. One whose line moved says where it is now, because the mentor's messages keep the old address.
- **On a phone** choosing a mark doesn't move the page, because somebody may be typing. "Go to conversation 2" in the bar that stays in sight leads there.
- **Before submitting,** the dialog says how many places are still marked. It doesn't hold anything back.
- **Replies written by AI say so.** Everything else is prepared text.

| State | What the junior sees |
|---|---|
| Not sure (a `question` finding) | dashed mark with "?", the tag "Not sure", an extra button "It's fine as it is" |
| More than three problems | three open, "2 more waiting" with their places; every mark visible, waiting ones lighter |
| AI-judged checks still running | "Still reading your email…"; what is already there can be used |
| A check failed | "Part of the check didn't work", with "Try again", also on a submitted item. Never "nothing found" |
| Something is missing, so there are no words to mark | a line beside the whole text, and the question at once. The first time: "There's one thing here that we haven't talked about yet." and the two ways to start |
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

Any mark also goes away once its words change (M4.6). Numbers stay the same while the page is open, and the conversations stand in the order of their numbers, the waiting ones last. So the one with the worked example stays where the junior reads it.

**"3 open"** counts what still needs a change: open conversations, and those whose example was shown, until a check no longer finds the problem. After submitting it is 0.

## Looking first (M5.8)

Only before the first check, in the mentor panel. Never a dialog, and "Check my work" stays one click.

1. **Offer.** "Before you check: what would you look at again?", with "Mark places" and "I think it's clean".
2. **Mark.** The text or the sheet turns into something to choose from: a sentence, a cell, or a part where something is missing. One click marks, another takes the mark away. No reason and no certainty, unlike with an AI draft: that would make an optional step long.
3. **Check** with the marks, or skip them. "Check my work" and "Submit" take marks along that were made.
4. **Result,** once the check is complete: "You spotted 2 of 3", then what was spotted, what wasn't marked, and what was marked but not flagged. The last is never called wrong, and leads to "Did Groundwork miss something?". Later checks don't show it.

- While the junior writes on, a mark moves along with its words and goes once they change; the panel says so. A new version of a workpaper has none of these marks. Marks survive a reload in the same tab.
- A mark counts as in "Reviewing an AI draft" below. One difference: the check doesn't know which words were changed, so where a required text was reworded, only "something is missing" finds it.

## Less help (M6.7)

At the top of the mentor panel after a check, only in work with less help. The rules: [fading.md](fading.md).

1. **What is held back, in general.** Less help and why; how many more problems there are, where that may be known; that nothing shown doesn't mean all is fine; that the most serious problems are always marked. "Where, and why" names the skills with their numbers.
2. **"Show me everything"** shows it at once and stays for this work. Beside it: nobody sees it, and it changes no number.
3. **Submit** stops while a problem is held back: "Show me everything first" or "Submit anyway".

- The page never says "Nothing found" here.
- "My progress" says how much help new work gives, and why.

## One email, from first draft to fixed

The whole path with pictures: [walkthrough](screens/walkthrough.html). Lena asks a client for count sheets. Two things are wrong with the email.

| Step | Lena | Groundwork |
|---|---|---|
| 1 · First draft | writes | saves, and says nothing |
| 2 · Check | presses "Check my work" | shows the first conversation at once, about the whole text: the question, because there is no place to point at |
| 3 · Check complete | | a few seconds later the second: "Take another look at the second paragraph." |
| 4 · Hint | asks for a hint on both, and reads section 3.1 for the first | the question for the second, the section for the first. Never what is wrong |
| 5 · Revision | changes both places | saves revision 2, and waits |
| 6 · Fixed | checks again | "That works now.", twice |
| 7 · Submit | submits | one more check, then the email is locked |
| 8 · Progress | opens her progress | both problems count in the first-draft rates (16 of 112 becomes 17 of 116, 20 of 56 becomes 21 of 58), and "You fixed 8 of 10 problems yourself" |

The real page (M6.4) explains step 8: fixing a problem doesn't remove it from the rate, because the first draft is the skill signal.

## What managers see, and where the junior sees the same (D-013)

| Manager screen | Shows | The junior sees the same |
|---|---|---|
| Team: one junior's column | label, "3 of 20", trend and the last six months per skill, for a finished month | What my manager sees: the same numbers from the same data |
| Team: the month in short | a summary of the team that names nobody | not shown; it says nothing about one person |
| Team: hard for everyone | rules most juniors struggle with, without names | not shown, for the same reason. The endpoint is open to juniors |
| Junior detail | the numbers per month, trends, shared examples, questions and answers | What my manager sees: the same page. The manager also has a link to the reports about this junior, the junior "Question this number" and "opened by" |
| Readiness report | numbers, strengths, needs support, comments | the same report once shared. As a draft only the manager sees it, but its numbers are already on the junior's page |

**On no manager screen:** a single mistake, an alert or notification, who is working now, the current month, a draft, a conversation, hints needed, "short on time", disputes.

**Only for the junior:** live numbers of the last 90 days, "You fixed 6 of 8 problems yourself", practice, the mark "Another AI tool helped me".

## The team page (M7.2)

- **One line first,** the same on a junior's page and on "What my manager sees": the numbers don't rank anyone, few checks say little, "No clear change yet" doesn't mean that nobody learned, and no number says why. All other explanations are behind "How to read this" (M9.3).
- **Order:** that line, the rules that are hard for everyone, the table, what the numbers can't tell. Juniors stand in the order of their names, and nothing sorts or adds up.
- **Four kinds of cell**, different in words and shape: numbers (a box), "3 checks, too few for a rate" (a dashed box), "No checks" (no box), "Not recorded" (hatched).
- **Six small months** in each cell, on a scale from 0% to 100%, with likely ranges. Slow progress shows there while the trend still says "No clear change yet". An empty month doesn't say why; the junior's page does.
- **On a phone** the table shows one junior at a time, chosen from a list. On a wider screen a large team scrolls sideways and the skills stay in view.
- **Hard for everyone** can be empty for two reasons, nothing hard or fewer than 5 juniors with enough checks. The answer doesn't say which, so the page names both.
- **Without numbers** there is no table: the page says why, once, and lists the juniors.

## Where the text goes

While answers are live, a sentence names the company whose AI service reads the text: above "Check my work" and "Submit", and under the box for a reply to the mentor. Before the first check it also stands beside "I think it's clean", because that button checks too and on a wide screen the others are below the fold. It is quiet text in the page, so there is nothing to click away. It isn't there when nothing leaves the computer.

## Sharing an example (M7.3)

- **The button is on the page of the submitted work**, below the text, not in the list "My work": the junior decides with the text in front of them.
- **Before sharing**, the dialog shows the example as the manager will get it, drawn by the same component, with the note as it is typed. It names what isn't shown, says that problems still in the text can be seen, and says when it ends.
- **To stop:** in the same place, or under "What my manager sees". That deletes the note.
- **The manager reads it** without marks, findings or a date of sharing or submitting.

## The readiness report (M7.6)

- **One report for both.** The junior and their managers read the same component. The steps, the comment boxes and the print button stand outside of it.
- **Order:** state, what must be known before the numbers, all skills, strengths, needs support, how to read it, what it can't tell. A comment stands at the part it is about.
- **A skill named because of a change** shows the later months first, with their label and numbers, and then the whole period, each with its months: "Later months: September to October 2026", "Whole period: July to October 2026" (D-033). The two labels can say opposite things, and the later one is why the skill is there. Every other statement has one label, that of the whole period.
- **No chart and no folded text**, so paper has everything. The months are one link away.
- **What only the junior can do** (ask about a number, comment, "I'm done") is below the report, and a line above it says so and leads there. "What my manager sees" has such a link for asking about a number too.
- **Before each step** a dialog says what happens, who reads what, and that there is no way back. Groundwork sends no message, and the dialog says that too.
- **When it can become final** (D-030): the manager sees whether the junior is done, and otherwise from when it is possible. The junior sees the same moment: "Your comments are saved. The report stays open until you press "I'm done", or until …". The button is quiet, says that pressing it is up to them, and is off while comments aren't saved. After the 7 days it isn't offered any more. Nothing says that somebody waits.
- **A question without an answer** says when it was asked and until when it holds the report back; on a final report, that it wasn't answered.
- **"These skills are about how work is written up. They say nothing about judgment, understanding the client, or working with others."** is on every report, on screen and on paper.
- **Two tabs:** a refused step says why and shows the newest report. Nothing becomes final that the manager hasn't seen, and an older tab doesn't replace newer comments without asking. Text that came too late can still be copied.
- **On paper:** blocks instead of grids, because browsers print the parts of a grid over each other where a sheet ends; no navigation, "Draft" or "Not final" in a box, and the state and the moment the numbers were read on every sheet (browsers that can't do that show them on the first one).
- **Making a draft** is on the page "Reports". It says what stays of a deleted draft, and when there already is a report for these months.
- **Deleting a draft** is offered to the manager who wrote it, below "Share". What stays is a line under "Reports", which both read in the same words.

## How numbers are shown

- Always together: the label, "3 of 20", the rate and its likely range. In the team table the sentence opens under the label.
- Below 5 checks: "Not enough evidence yet" and "3 of 5 needed". No rate, no chart, never 0%.
- A trend is only "Improving" or "Slipping" when the evidence is clear. Otherwise "No clear change yet".
- Each chart shows the likely range as a bar around the dot. A month with fewer than 5 checks stays empty, and no line crosses it.
- In a finished month below 5 checks: "3 checks, too few for a rate", because "so far" would be wrong. A trend that rests on three months is still named.
- In a report, a skill with 5 checks or more can have no number of problems, because it would say how a small month went. The label stays and the sentence says why. The same goes for the two halves of a change. Later months without their number have no label either, and a sentence says so.
- "No checks" and "Not recorded" are different: the second is a month from before the junior started, or one whose numbers aren't there yet.
- A trend whose two periods are missing keeps its name, and a sentence says why there is no earlier rate.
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

**The numbers** (M15.3, [judgment.md](judgment.md)) are above the list of exercises, from the first finished review on: problems found, drafts marked without need, what the two say together, and whether being very sure meant being right. They are here and not on "My progress": that page is about the junior's own work, and says what of it reaches a manager.

**When a mark has found a problem** (`apps/api/src/draft-reviews/match.ts`; code, no model):

| Marked | Counts when |
|---|---|
| words in an email | they overlap the words the checker points at or the words that were changed, and stay inside that paragraph. So one mark over the whole message finds nothing |
| words, where a required text was reworded | they are in the paragraph with the reworded text |
| a cell | it is the problem's cell or one that shows the same problem: the amounts of one line for each other, the difference below for the trial balance, the cells of one sign-off or heading row, a legend entry's two cells. Any cell in another row spoils the mark |
| "something is missing" | that part of the work is where something is missing: the message, its end, the attachments, the legend |

One mark can find several problems at the same place. Code compares only places: a right place with a wrong reason counts as found, and the page says so and shows both side by side.
