# Spike: simulated juniors try the coaching (M2.9)

> **No run yet.** The design and the decision rule below were written before any result existed. Don't change them after the first run; add a dated note instead.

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
_None yet._
