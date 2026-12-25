# Help that fades (M6.7)

As a junior gets reliable at a skill, the first answer after a check shows less about it. The evidence for fading is mixed (`docs/research/background/4-hints-and-spacing.md`): in one review of 144 experiments, support that faded did no better than support that didn't. So every number below is a careful guess, and "What would show that it doesn't work" is part of the design.

## The three steps
Per skill, for the junior alone:

| Step | After a check, the junior sees |
|---|---|
| 1 | every problem marked, as before |
| 2 | only how many more problems there are, one number for all skills at this step |
| 3 | nothing about problems in this skill, and a sentence that says exactly that |

**The rule** (`helpStep` in `packages/core/src/skills/fading.ts`), over the same 90 days as "My progress":

| | Step 2 | Step 3 |
|---|---|---|
| Upper end of the likely range | at most 20% | at most 10%, so "Strong" and nothing else |
| Checks | at least 20 | at least 40 |
| Weeks with checks | at least 4 | at least 8 |
| Last 30 days | at least 5 checks, at most 20% with a problem | at least 5 checks, at most 10% |

Giving less help needs certainty, so the first three rows ask for a lot. Giving more needs only a sign, so a few bad weeks, or a month without evidence, are enough to fall back. Without the rows about weeks, one busy good week could be enough.

**With the simulated juniors** (`apps/api/simulation/fading.test.ts`): the fast learner reaches step 3 in one skill in the fourth month, and in most with two more months. The one who plateaus never reaches it, and stays at step 1 in the skill that stays bad. The one who slips gets all help back. Nobody loses help in the first three weeks. These juniors were made up by us, so this shows that the rule does what we meant, not that it helps anyone.

## What is never held back
- **A critical rule**, at any step and any check. Also when it became critical after the first check.
- **A rule that isn't scored.** It gives no evidence, so nothing says the junior is reliable at it.
- **A question** (the checker isn't sure): only the junior can answer it.
- **A problem they marked themselves** before the check (M5.8), one with a dispute, and one the mentor has already spoken about.
- **Anything, once the work is submitted.**

## Before submitting
Submitting locks the work, so nobody may do it believing that all is fine while Groundwork knows better. While a problem is held back, `POST .../submit` answers 409 `problems_held_back` and submits nothing. The junior can look at everything first, or submit anyway and see it afterwards.

A problem written after the last check, or one that a running check is still about to find, comes with the check at submit, as without fading. The first check being the submit holds nothing back.

## The step of a check stays
The steps are decided once per piece of work, in the transaction of its first check and before its results, and stored in `less_help` with the numbers they follow from. A reload, a second check and other work don't change them.

**Why a table,** although the step could be calculated: the same calculation gives another answer later. An upheld dispute corrects old evidence, results of a check that still runs arrive with an earlier time, and a rule can start or stop being scored. And "Show me everything" has to be remembered.

## "Show me everything"
One click, for this piece of work, for good. It deletes the stored steps, so afterwards nothing says that it was used, or that there was less help. Submitting deletes them too. The next work starts from the evidence again.

Nobody else can read the steps: row-level security gives `less_help` to the junior only, and no answer for managers or admins contains anything about it (`apps/api/test/manager-privacy.test.ts`).

## How it combines
| With | What happens |
|---|---|
| Evidence | Unchanged. The first check records the same events with and without less help |
| The API | What is held back isn't sent: no finding, no conversation, no place. `CheckView.lessHelp` is the same whether there is a problem or not |
| Conversations | One that is held back waits, takes none of the three open places and says nothing |
| "You spotted 2 of 3" (M5.8) | Counted problems are part of the total. For step 3 they aren't, and the sentence says that the total can be incomplete |
| AI-judged rules, later | Held back like the others. The number comes only when the check is complete |
| A second check | Same steps. A problem fixed without being shown closes quietly |
| Workpapers | The same, with the skills of workpapers |
| Disputes | Asking and deciding changes nothing about the rest |
| "Did Groundwork miss something?" | Suggests "Show me everything" first |

## Limits
- **"My progress" is live,** so its counts go up after a check. Someone who compares them before and after can work out that a problem was found. Hiding that would mean changing or delaying evidence.
- **With one skill at step 2,** the number says which skill it is about.
- **A problem fixed without being shown** gets the outcome `fixed_after_flag`, because the skill model has nothing better. It is a little too modest about the junior, and M6.8 counts it as coached.

## What would show that it doesn't work
Look at this once there are real juniors, and take fading out if any of it holds:
- In skills with less help, first drafts have more problems in the next 90 days than those of juniors just below the limit who kept all help. Some rise is expected by chance, because the step picks good runs, so the comparison matters and not the rise alone.
- Coached problems come back more often there (M6.8).
- Juniors go back and forth between steps.
- More work is submitted with known problems (`overridden`) than before.
- Juniors say they press "Show me everything" every time. We have to ask them: it isn't recorded, on purpose.

The first sign of success would be juniors who mark more of their problems themselves before the check (M5.8).
