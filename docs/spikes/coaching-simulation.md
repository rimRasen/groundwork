# Spike: simulated juniors try the coaching (M2.9)

> **Result (2026-12-24): Change.** The steps lead to the fix, but one question misled two of its three players, and highlights kept pointing at text that was already gone. No real person took part, so this says nothing about whether juniors like it or learn from it.

The design and the decision rule below were written before the run and haven't been changed since.

Real participants aren't available for this project, so agents play the juniors. This replaces the sessions planned in `coaching-tryout.md`. That page stays as it is, for the day someone real can try it.

## What a simulation can and can't show
| Question | Can it answer? |
|---|---|
| Does a hint contain enough to find the fix? | Yes |
| Does a hint give the fix away? | Yes: compare with the same person seeing only the highlight |
| Is a hint unclear, or does it point to the wrong thing? | Mostly: several different players misreading it is a real signal |
| Does the flow have dead ends? | Yes |
| Do people find it annoying, or use it under a deadline? | **No.** A model says what sounds reasonable. Such answers are recorded, never counted |
| Do people learn from it? | **No** |

So a good result here means "nothing is broken", never "people like it" or "it teaches".

## Method
- **Players:** six agents with a fresh context, each with a different profile (writing skill, audit knowledge, patience, English level). They are Claude; the mentor's replies in the app are Gemini, so the player isn't the model it is judging.
- **Same emails and problems** as the page (`spikes/coaching/index.html`): four emails, nine problems, the six orders in `PLAN`. The coached half goes one step at a time.
- **One step at a time, enforced:** a small command-line tool shows a player only what the page would show at that moment and logs every action. Players may use that tool and nothing else, and are told not to open project files.
- **An edit is asked for after every step,** so each level gets its own result: highlight, question, section, fix.
- **Judges:** the page's text checks where they exist. Every edit is also judged by two agents that see the rule and the edited email, but not the level, the player or each other's verdict. Disagreements are listed and settled by reading the edit.

## Decision rule (set before the first run)
Counted over coached problems. "Fixed" means both judges say the rule is followed and nothing new is broken.

| Result | When |
|---|---|
| **Stop** | fewer than 1 in 3 problems are fixed before the worked example |
| **Change** | anything between, or any single question that leaks or is misread by 2 or more players: rewrite that question, keep the rest |
| **Go** | at least 2 in 3 problems are fixed before the worked example, and no question leaks |

A question **leaks** if both judges, shown only the question and the highlighted words, can write the exact missing content (the date, the wording, the name to remove) without the standard.

## Weak points, known in advance
- Models know good business writing far better than an intern. A weak profile is acted, not real, so the share fixed is **an upper limit**.
- Six players from one model are not six independent people. Counts have no likely range.
- Players and judges are both Claude and may share blind spots.

## Results
Six players, 27 coached problems (each of the nine problems three times), four edits per problem. Data: `spikes/coaching/results/simulation.json`.

| Fixed after | Problems |
|---|---|
| the highlight alone | 7 of 27 |
| the question | 16 of 27 |
| the section of the standard | 27 of 27 |
| the worked example | 27 of 27 |

**The highlight's 7 is too high.** Five were already solved while working on the neighbouring problem (C2 three times), or by a worked example that also showed the next fix (D1 shows D2, twice). One player took the engagement code from earlier emails. Only one was a clean fix from the highlight.

| Problem | Fixed by the question | What happened |
|---|---|---|
| D1 main point first | 3 of 3 | The question made the order visible; the highlight didn't |
| A2 request, C3 other clients | 2 of 3 each | The third stopped halfway: "by Monday" without the date, "another client" without the name |
| C1 internal material | 1 of 2 (one had it before) | The other softened the remark about the client instead of removing it |
| A1 subject line | 0 of 2 (one had it before) | **Misread by both:** they improved the topic. Nobody can guess an engagement code |
| B1 draft figures | 0 of 3 | All got the idea ("not final yet"), none could know the firm's fixed sentence |
| B2 assurance | 0 of 3 | Each came closer; the standard is stricter than they thought |
| D2 informal language | 1 of 1 (two had it before) | See above |
| C2 tone | nothing left to fix | See above |

### Go, change or stop
**Change.** 27 of 27 fixed before the worked example passes the bar for "go", but A1's question was misread by two players, and the rule says one such question is enough.

**Leaks: my rule was badly written.** It counts a question as leaking if a judge can write the fix from the highlight and the question. For C1, C3 and D2 both judges could, but mostly because the highlighted words show the problem ("Pls … thx!!"). Read literally, these three leak too, and the result is again "change". Asked whether the *question* gave the exact fix, both judges said no for all nine. I don't count them as leaks. A next run needs judges who see only the highlight, to compare.

### What to change
1. **Highlights must follow the text (M4.6, M5.4).** Three players were told about words they had already removed, one of them four times in a row. A problem that is gone must close without being discussed.
2. **For wording only the firm can know, a question can't lead to the fix.** Go to the standard quickly. This holds for the engagement code (A1) and the disclaimer (B1). B1's question still explained why it matters; A1's led the wrong way.
3. **A worked example shows one fix only.** D1's example also solved D2.
4. **An example may not claim what the email's writer doesn't know.** B2's "no further requests" isn't in the situation; two players noticed.

### How far to trust this
- **27 of 27 is a ceiling, not a success rate.** Every player is a strong writer acting a weaker one.
- **The judges agreed on 60 of 60 edits.** They are the same model, so that isn't two independent opinions.
- **The page's questions aren't the ones in the playbook.** Those were written later, for the rules in general. The one for the subject line is different ("If the client searched for this email in three months, how quickly would they find it?") and hasn't been tried. It also can't lead to the code.
- The corrected versions were shown, but nothing was measured there, so this doesn't compare coaching with correcting.
