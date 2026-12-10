# Evidence, outcome and skill model (contract, D-012)

How checks and coaching become numbers about a junior's skills. These numbers reach managers and readiness reports, so they must be fair, explainable in one sentence, and hard to game. Changing this document means a new decision in the private decisions log.

## Principles

1. **The first draft is the skill signal.** What the junior wrote before any coaching shows what they can do unaided. Hints change later drafts, not the record.
2. **Per opportunity, never per error.** A rate is problems ÷ times the rule applied (opportunities, `playbook.md`).
3. **Uncertainty is shown.** Every rate comes with a likely range, and no rate is shown on fewer than 5 opportunities.
4. **The checker's mistakes aren't the junior's.** An upheld dispute turns the result back into "correct".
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
| `status` | `counted`, or `corrected` (an upheld dispute turned an error into correct) |

### Which events a check writes

- **The first check of a work item** writes one `first_draft` event per opportunity: `error` if the rule has a finding, `correct` otherwise. Later checks of the same item write no `first_draft` events.
- **`each_line` rules** write **one** event per work item, not one per line: `error` if any line fails, with `lines_total` and `lines_failed` for detail. A 30-line workpaper doesn't count 30 times more than a 5-line one.
- **AI-judged rules with a `judged` condition** write an event only if the model said the rule applies.
- **Practice exercises** (M6.5) write `practice` events. They appear on the junior's own page, never in rates managers see.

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
| `disputed_rejected` | the dispute was rejected; the thread reopens and closes later with another outcome |

A first draft without the problem is `first_draft: correct`; there is no coaching event because there was nothing to coach.

### Disputes

An upheld dispute means the junior was right. Its finding's `first_draft` event changes from `error` to `correct` with status `corrected`, and the rule's false-positive count goes up (M8.3). Snapshots already taken are not rewritten; the next snapshot includes the correction.

## The skill estimate

For each junior and skill, over a **window** (a calendar month for snapshots and trends; the last 90 days for the live view):

- **Opportunities** `n`: `first_draft` events in the window (counted and corrected).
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

### Trend

Compare this month with the previous month. **Improving** if the rate fell by at least 10 percentage points, **slipping** if it rose by at least 10, otherwise **steady**. Both months need `n ≥ 5`; otherwise the trend is "not enough evidence".

### Coaching independence (junior only)

Over the window: of the coaching events, how many were fixed without the answer (`fixed_after_*`), versus `revealed` and `short_on_time`. Shown on the junior's own progress page as "You fixed 6 of 8 problems yourself". Never shown to managers (principle 5).

### Rules that are hard for everyone

For each rule, across the organization's juniors with at least 3 opportunities in the last 90 days: if at least half of them have a problem rate above 50%, the rule is flagged "hard for everyone" on the team dashboard. That usually means the standard or the training is unclear, not that every junior is weak.

## What each number says (interface text)

Every number has a one-sentence explanation, the same for juniors and managers:

- Rate: "On first drafts, **3 of 20** checks for *Disclaimers and assurance* found a problem (**15%**). Likely between 6% and 32%."
- Not enough evidence: "Only **3** checks so far; a rate is shown from 5."
- Trend: "Improving: down from 50% in October."
- Coaching (junior only): "You fixed **6 of 8** problems yourself this month."

## Worked examples

All ranges are 90% Wilson intervals, rounded to whole percents.

### 1. A skill improving over a month

Lena, skill `comm.disclaimers` (rules COMM-DIS-01 and COMM-DIS-02).

November first drafts:
- COMM-DIS-01 (draft disclaimer): 8 client emails contained amounts → 8 opportunities; 2 lacked the disclaimer → 2 errors.
- COMM-DIS-02 (no assurance): 12 client emails → 12 opportunities; 1 said "the balance looks fine" → 1 error.

`n = 20`, `k = 3` → rate **15%**, range **6–32%**, band **Developing**.

October: `n = 18`, `k = 9` → 50% (range 32–68%). Fall of 35 points, both months `n ≥ 5` → trend **Improving**.

Coaching in November: the 3 findings closed as `fixed_after_question`, `fixed_after_pointer` and `short_on_time` → "You fixed 2 of 3 problems yourself" (junior only). The `short_on_time` doesn't change the 15%, and the manager never sees it.

### 2. A line-by-line rule counts once per workpaper

Omar submits workpaper C-2 with 10 lines. Two lines have no source reference (WP-REF-03, `scope: each_line`).

One `first_draft` event: `error`, `lines_total: 10`, `lines_failed: 2`. In November Omar prepared 6 workpapers and only C-2 had missing sources for WP-REF-03, so that rule contributes `n = 6`, `k = 1`, not `n = 60`.

### 3. A dispute upheld

Chloe's skill `wp.tickmarks` in November: 6 opportunities, 2 errors → 33% (range 12–65%), **Needs work**.

One of the errors was WP-TICK-02 on the legend entry "B: Agreed to bank statement without exception". Chloe disputes it ("this does describe the procedure"); the admin upholds it. That event becomes `correct` (status `corrected`): `n = 6`, `k = 1` → **17%** (range 4–50%), **Developing**. WP-TICK-02's false-positive count goes up by one.

### 4. Not enough evidence

Sam has 3 first-draft opportunities for `wp.signoffs` so far, all correct. No rate is shown: "Only 3 checks so far; a rate is shown from 5." The team dashboard shows the skill as "not enough evidence", not as 0%.
