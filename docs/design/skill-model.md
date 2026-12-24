# Evidence, outcome and skill model (contract, D-012, amended by D-018, D-019, D-020 and D-024)

How checks and coaching become numbers about a junior's skills. These numbers reach managers and readiness reports, so they must be fair, explainable in one sentence, and hard to game. Changing this document means a new decision in the private decisions log.

## Principles

1. **The first draft is the skill signal.** It shows the work before Groundwork's help. Hints change later drafts, not the record. It is not proof of unaided skill: Groundwork can't know whether another AI tool helped, so no text may claim it (D-020).
2. **Per opportunity, never per error.** A rate is problems ÷ times the rule applied (opportunities, `playbook.md`).
3. **Uncertainty is shown.** Every rate comes with a likely range, and no rate is shown on fewer than 5 opportunities.
4. **The checker's mistakes aren't the junior's.** An upheld dispute turns the result back into "correct", and only rules the checker is measured to be good at are scored (D-019).
5. **Coaching data stays with the junior.** How many hints a junior needed, and every "short on time", is shown to the junior only, never to managers (D-013, D-014).

## Evidence events

Every check and every closed coaching thread writes evidence events. They are the only source for every number about a junior.

| Field | Meaning |
|---|---|
| `id`, `organization_id`, `junior_id` | whose evidence |
| `skill_id`, `rule_id`, `rule_version` | which rule (and the version it was checked with) |
| `work_item_id`, `check_id` | where it came from |
| `occurred_at` | time of the check (first draft) or of the thread's close (coaching) |
| `kind` | `first_draft`, `coaching` or `practice` |
| `result` | `first_draft` and `practice`: `correct` or `error` |
| `outcome` | `coaching` only: one of the outcomes below |
| `lines_total`, `lines_failed` | `each_line` rules only, for detail |
| `status` | `counted`, `corrected` (an upheld dispute turned an error into correct), or `not_scored` (coached, but left out of every rate; see below) |

### Which events a check writes

- **The first check of a work item** writes one `first_draft` event per opportunity: `error` if the rule has a finding, `correct` otherwise. Later checks of the same item write no `first_draft` events.
- **`each_line` rules** write **one** event per work item, not one per line: `error` if any line fails, with `lines_total` and `lines_failed` for detail. A 30-line workpaper doesn't count 30 times more than a 5-line one.
- **AI-judged rules with a `judged` condition** write an event only if the model said the rule applies.
- **Practice exercises** (M6.5) write `practice` events. They appear on the junior's own page, never in rates managers see.

### Coached but not scored (D-019)

Everything the checker finds can be coached. A `first_draft` event counts toward a rate only if the checker is reliable enough. It gets the status `not_scored` when:

- **the rule version isn't scored.** A rule version is scored once the evaluation (M4.7) shows it meets its target in `docs/eval/targets.md`. New rules start unscored. An edited rule keeps its status only if nothing but its title, severity, source or prepared questions changed. This is stored with the rule version in the database, not in the playbook file.
- **the finding is a "question"**: an AI-judged finding below the confidence threshold (M4.4). It counts as neither error nor correct, because calling it correct would flatter the junior.

The status is set when the check runs. Scoring or unscoring a rule later changes future events only.

### Drafts written with other AI tools (D-020)

A junior can mark a work item as AI-assisted. The mark is optional, never changes a number, and is junior-only, like coaching data (principle 5). Groundwork doesn't try to detect AI-written text. Reviewing AI work is measured directly in M15.

### Coaching outcomes

When a thread on a finding closes, it writes one `coaching` event with its outcome:

| Outcome | Meaning |
|---|---|
| `fixed_after_flag` | fixed after level 0 (the area was highlighted) |
| `fixed_after_question` | fixed after level 1 |
| `fixed_after_pointer` | fixed after level 2 |
| `revealed` | the junior reached level 3 (the fix was shown) |
| `short_on_time` | the junior pressed "Short on time" (D-014) |
| `overridden` | the work was submitted with the finding still open |
| `disputed_upheld` | the junior's dispute was accepted: the finding was wrong |
| `disputed_rejected` | not used: after a rejected dispute the thread reopens and closes later with another outcome. The dispute itself says it was rejected |

A first draft without the problem is `first_draft: correct`; there is no coaching event because there was nothing to coach.

### Disputes

An upheld dispute means the junior was right. Its finding's `first_draft` event changes from `error` to `correct` with status `corrected`, and the rule's count of false alarms goes up ([rule health](api/reports-and-admin.md#rule-health)). The snapshot of the month the work belongs to is calculated again, so managers and the junior both see the corrected number. The one exception: a month used by a readiness report that is already final stays as it was (D-024).

## The skill estimate

For each junior and skill, over a **window** (a calendar month for snapshots and trends; the last 90 days for the live view):

- **Opportunities** `n`: `first_draft` events in the window with status `counted` or `corrected`, never `not_scored`.
- **Problems** `k`: those with result `error`.
- **First-draft problem rate** `k / n`.
- **Likely range**: a 90% Wilson score interval for `k / n` (z = 1.645). Wilson behaves well with small `n` and rates near 0% or 100%, unlike a plain ± margin.
- **Not enough evidence yet** when `n < 5`: no rate, no band, no range; show "`n` of 5 needed".

No prior or smoothing: the range already shows how sure the number is, and a raw rate is easier to explain than a smoothed one.

### Bands

| Band | First-draft problem rate |
|---|---|
| Strong | 10% or less |
| Developing | more than 10%, up to 30% |
| Needs work | more than 30% |

The label names the bands the likely range touches (D-018):

| The range touches | Label |
|---|---|
| one band | that band, for example "Needs work" |
| two neighbouring bands | both, for example "Strong or Developing" |
| all three | "Early signal", no band |

A range touches a band if any part of it falls inside. Naming only single bands would be unfair: with 20 checks or fewer, "Needs work" is the only one that realistically appears (`docs/spikes/skill-signal.md`, table D).

### Trend

**Which periods (D-028).** Two comparisons are possible: this month with the previous one, and the last 3 months with the 3 before.

| Evidence | Compared | Certainty needed |
|---|---|---|
| Less than 6 months of history | months | 95% |
| 6 months or more, but fewer than 20 checks in either month | 3 months | 95% |
| 6 months or more, and 20 checks or more in both months | both (only months, if the 3 months before have fewer than 5 checks) | 97.5% each |

Single months show a sudden change, three months show slow learning. Looking twice gives chance two tries, so each comparison then has to be more certain. If only one of them finds a trend, that is the trend, and its periods are the ones shown. If they contradict each other: no clear change yet. What is compared depends only on the amount of evidence, never on the result.

**Which label (D-018).** Both periods need `n ≥ 5`; otherwise "not enough evidence". **Improving** or **slipping** needs both:

1. the rate moved by at least 10 percentage points, and
2. the range of the change excludes zero, at the certainty in the table above.

Otherwise: **no clear change yet**. That doesn't mean nothing changed, only that the evidence can't show it.

The change has to be more certain than the range of a rate (90%), because a false "slipping" is seen by a manager. For a junior whose true rate never changes, a trend then appears in about 1 month in 20 per skill, and in fewer than 1 in 10 in the worst case. With several skills on a page, one false trend somewhere is still likely now and then, so a single month's trend is never a verdict.

The range of the change is Newcombe's method, with Wilson ranges of the same certainty (z = 1.96 for 95%, 2.2414 for 97.5%). With rates `b` (before) and `a` (after), and their Wilson ranges `b_low–b_high` and `a_low–a_high`:

- lower end: `(a − b) − √((a − a_low)² + (b_high − b)²)`
- upper end: `(a − b) + √((a_high − a)² + (b − b_low)²)`

### What the simulated juniors show (M6.6)

Five simulated juniors with known error rates make about 15 emails and 10 workpapers a month, which gives 12 to 72 checks per skill and month. The reported ranges contain the true rates as often as they should. They also showed that the first trend rule, which compared only months from 20 checks a month on, called a steady learner improving in 5 to 7% of months, about as often as a false trend. D-028 changed that. The chances with 20 to 60 checks a month, calculated and not simulated:

| Junior, with six months of history | Only months (before) | Both comparisons (now) |
|---|---|---|
| Slow but steady, 45% → 25% in six months: "Improving" | 5–7% | 22–58% |
| Sudden slip in the last month, 15% → 40%: "Slipping" | 44–88% | 40–87% |
| Nothing changed: any trend | 2–6% | 2–6% |

So a slow, steady learner still often reads "No clear change yet", although the chart goes down. Fewer than six months of history can't show slow learning at all.

### Coaching independence (junior only)

Over the window: of the coaching events, how many were fixed without the answer (`fixed_after_*`), versus `revealed` and `short_on_time`. Shown on the junior's own progress page as "You fixed 6 of 8 problems yourself". Never shown to managers (principle 5).

### Does it stick (junior only, M6.8)

After each coached problem: did the junior break the same rule again, in the next first draft it applied to, and in the first one after 2 and after 6 weeks? The definitions, and what the numbers can't show, are in `docs/eval/coaching.md`. The junior sees up to three rules they have made stick. Rates over a firm are printed for the project's owner only. Never shown to managers (principle 5).

### Rules that are hard for everyone

For each rule, across the organization's juniors with at least 3 opportunities in the last 90 days: if at least half of them have a problem rate above 50%, the rule is flagged "hard for everyone" on the team dashboard. That usually means the standard or the training is unclear, not that every junior is weak. A readiness report says so for the skill, without naming the rule (D-029).

## What each number says (interface text)

Every number has a one-sentence explanation, the same for juniors and managers:

- Rate: "On first drafts, **3 of 20** checks for *Disclaimers and assurance* found a problem (**15%**). Likely between 6% and 32%."
- Not enough evidence: "Only **3** checks so far; a rate is shown from 5."
- Trend: "Improving: down from 50% in October." or "No clear change yet."
- Two bands: "Strong or Developing: more checks will narrow this down."
- No band: "Early signal: more checks are needed to say how strong this is."
- Beside every first-draft rate, for juniors and managers: "Measured before Groundwork's help. Other tools may have been used."
- Coaching (junior only): "You fixed **6 of 8** problems yourself this month."

## Worked examples

All ranges of rates are 90% Wilson intervals, those of changes 95% (one comparison), rounded to whole percents.

### 1. A skill improving over a month

Lena, skill `comm.disclaimers` (rules COMM-DIS-01 and COMM-DIS-02).

November first drafts:
- COMM-DIS-01 (draft disclaimer): 8 client emails contained amounts → 8 opportunities; 2 lacked the disclaimer → 2 errors.
- COMM-DIS-02 (no assurance): 12 client emails → 12 opportunities; 1 said "the balance looks fine" → 1 error.

`n = 20`, `k = 3` → rate **15%**, range **6–32%**. The range touches all three bands → **early signal**, no band.

October: `n = 20`, `k = 10` → 50% (range 33–67%), band **Needs work**. Lena has less than six months of history, so months are compared. The rate fell 35 points and the range of the change is −57 to −6 points, which excludes zero → trend **Improving**.

Had October been 5 of 20 (25%), the fall would be 10 points with a range of −34 to +15 → **no clear change yet**.

Coaching in November: the 3 findings closed as `fixed_after_question`, `fixed_after_pointer` and `short_on_time` → "You fixed 2 of 3 problems yourself" (junior only). The `short_on_time` doesn't change the 15%, and the manager never sees it.

### 2. A line-by-line rule counts once per workpaper

Omar submits workpaper C-2 with 10 lines. Two lines have no source reference (WP-REF-03, `scope: each_line`).

One `first_draft` event: `error`, `lines_total: 10`, `lines_failed: 2`. In November Omar prepared 6 workpapers and only C-2 had missing sources for WP-REF-03, so that rule contributes `n = 6`, `k = 1`, not `n = 60`.

### 3. A dispute upheld

Chloe's skill `wp.tickmarks` in November: 6 opportunities, 2 errors → 33% (range 12–65%), **Developing or Needs work**.

One of the errors was WP-TICK-02 on the legend entry "B: Agreed to bank statement without exception". Chloe disputes it ("this does describe the procedure"); the admin upholds it. That event becomes `correct` (status `corrected`): `n = 6`, `k = 1` → **17%** (range 4–50%). The range now touches all three bands → **early signal**. WP-TICK-02's false-positive count goes up by one.

### 4. Not enough evidence

Sam has 3 first-draft opportunities for `wp.signoffs` so far, all correct. No rate is shown: "Only 3 checks so far; a rate is shown from 5." The team dashboard shows the skill as "not enough evidence", not as 0%.

### 5. Coached but not scored

In December, Lena's 10 client emails give 10 opportunities for COMM-DIS-02. Two have findings: one confident, one a "question". The question is coached, and its event is `not_scored`, so the rule contributes `n = 9`, `k = 1`. If COMM-DIS-02 had not met its accuracy target, all 10 events would be `not_scored`, and the skill would rest on COMM-DIS-01 alone.
