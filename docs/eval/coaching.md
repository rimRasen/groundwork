# Does the coaching stick? What the numbers can and can't show (M6.8)

`pnpm eval:coaching --firm <slug>` prints, for one firm, how often a coached problem came back. `--rule COMM-DIS-01` prints one rule by the way its problems were closed. It is for the project's owner: it reads as the system, names nobody and writes no file. Managers and admins get none of it, not even as a sum, because how coaching went is private to the junior (D-013).

The calculation is in `packages/core/src/skills/lasting.ts`.

## What is counted

A **coached problem** is a closed conversation about a scored rule. For each one, three first drafts are looked up, of the same junior and the same rule:

| Follow-up | The first draft that answers |
|---|---|
| next opportunity | the first one after the conversation was closed, however late |
| 2 weeks | the first one from day 14, before day 28 |
| 6 weeks | the first one from day 42, before day 70 |

If that draft broke the rule, the problem was **repeated**.

| Question | Decision | Why |
|---|---|---|
| What is an opportunity? | A scored first draft that the rule applied to, handed over after the close | Later versions show Groundwork's help |
| No follow-up yet? | Counted as "no answer yet" | Silence isn't success |
| No draft in the window? | "Too late" | A check after four months says nothing about two weeks |
| Several problems closed before the same draft? | The draft counts once, for the problem closed last. The others are "shared" | Counting one draft twice makes the range too narrow |
| The rule was coached again in between? | Still counted, and shown separately | Leaving it out would drop exactly those who failed early |
| Rule not scored, or the finding was only a question? | Left out, and their number is printed | The checker's mistakes aren't the junior's (D-019) |
| The rule changed? | A change to what is asked starts a new rule. A new title, severity, source or prepared question doesn't | Breaking a new requirement doesn't repeat an old problem |
| Disputed problems, exercises? | Left out | It may not have been a problem; exercises aren't real work |

A rate needs at least 5 answers. It always has its counts and its 90% likely range (Wilson, as in `skill-model.md`).

## What it can't show

- **Not that one way to close a problem teaches more.** Nobody was assigned to a hint level. People who ask for the answer may have less time, a harder problem or less practice than people who don't. A difference between two rows is a question to look into, not a result.
- **Not that coaching works.** Someone who seldom breaks a rule will seldom repeat it, coached or not. The report therefore shows each problem's rate **before** it, from the junior's earlier first drafts with that rule. The draft with the problem itself is left out: it was broken by definition, and including it would make any follow-up look like progress (regression to the mean). If coaching changed nothing and nobody learned, before and after would be equal on average.
- **A fall from before to after isn't proof either.** Juniors also learn from practice, colleagues and time. The simulated fast learner falls from 42% to 15% after six weeks although coaching changes nothing for them. Showing cause would need a trial that closes some problems differently by chance.
- **After 2 and 6 weeks, the first coaching is rarely the only one.** In the simulation below, 9 in 10 problems were coached again before their 6-week check. So differences between outcomes, clear at the next opportunity, are nearly gone by then. "Not coached again in between" shows a single coaching's effect, but looks too good with real people: whoever failed early is missing from it.
- **The range is about these juniors' work, not about juniors in general.** It assumes that the checks are independent. Many checks from one person aren't independent evidence about people: 200 checks of 2 juniors say a lot about those 2 and little about a third. That is why every row says how many juniors it rests on.
- **Many rows, some misses.** About 1 range in 10 doesn't contain the truth. With 29 rules and 3 follow-ups, several rows look special by chance.
- **An earlier draft can be handed in late.** Only the time of the first check is known. A draft written before the coaching but checked after it counts as a follow-up.

## Does the calculation find the truth?

Checked with simulated juniors. **That shows the calculation works. It doesn't show that coaching works.**

**Juniors who forget at a known rate** (`apps/api/simulation/forgetting.ts`). The chances were chosen before the first run and are made up. 1,000 simulated firms of 8 juniors with 4 rules:

| Follow-up | Problems worked out: chosen → found | Fix shown: chosen → found |
|---|---|---|
| next opportunity | 10% → 10.1% | 25% → 25.2% |
| 2 weeks, not coached again | 25% → 24.9% | 40% → 39.8% |
| 6 weeks, not coached again | 40% → 39.6% | 45% → 42.0% (only 872 problems, 1.8 standard errors away) |

- A test over 200 firms checks that each rate found is within four standard errors of the chosen one.
- For all problems, coached again or not, the found rate was at most 0.3 points from the average true chance of the same drafts in every outcome.
- The 90% ranges missed the truth in 8 to 12% of the firms, as they should.
- A test reads the printed report of one firm and finds the chosen rates in its ranges.

**The five juniors of the simulated history** break rules whether they were coached or not, so their repeat rate must equal their error rate:

| Follow-up | Repeated | Range | True rate of the same drafts |
|---|---|---|---|
| next opportunity | 651 of 1,822, 36% | 34–38% | 33% |
| 2 weeks | 458 of 1,350, 34% | 32–36% | 30% |
| 6 weeks | 338 of 1,191, 28% | 26–31% | 27% |

**The first two ranges miss the truth.** The cause is the random numbers of this one history: its juniors broke rules more often than their rates say. With 59 other sets of random numbers the difference was zero on average and spread as chance predicts. The history wasn't changed because of this. The tests allow what chance allows, and check the ranges over 20 other sets.

## "What you've made stick"

The junior's progress page names up to three rules. A rule is named when all of this is true:

1. The last problem with it was coached to its end, not handed in as it was.
2. No first draft since then broke it: at least 5 of them, the latest six weeks or more after the coaching.
3. In the first drafts before that problem, at least 5, it was broken clearly more often: a drop of 10 points or more that is 99% certain (Newcombe's method, as for trends).

- **Why 99%, when a trend needs 95%?** All rules are looked at, at every visit, right after a last problem, where a clean stretch begins by definition. So chance gets many tries. For a junior who never changed, simulated over six months, 95% named up to 3 in 100 rules wrongly, 99% at most about 6 in 1,000. With 26 rules that is still a wrong name on roughly 1 page in 10 or fewer.
- **The price:** it is often silent. A junior who really stopped breaking a rule after five coachings was named in 29 to 54% of cases within six months.
- **It doesn't claim a cause.** The simulated fast learner is shown three rules, and coaching did nothing for them. The page says that it doesn't show the reason.

## Not built
Practice that comes back 2 and 6 weeks after a problem needs the exercises of M6.5.
