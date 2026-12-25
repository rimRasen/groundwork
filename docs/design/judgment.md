# Judging AI drafts (M15.3)

Three numbers for a junior about their reviews of AI drafts with known problems (M15.2): problems caught, false alarms, and whether being sure means being right. The calculation is in `packages/core/src/skills/judgment.ts`, the reading in `apps/api/src/draft-reviews/judgment.ts`.

**Only the junior sees any of this.** Managers and admins get nothing, in no page, snapshot or report, not even as a sum. Changing that needs a new decision first. Nothing is stored: the numbers are calculated from the reviews on every visit. They never mix with evidence events or skill numbers.

## What counts

- **The first finished review of each draft.** After it the junior knows the answer. Later reviews of the same draft change nothing, also when its text was edited in between.
- **All of them, however old.** There are 27 drafts and each counts once, so a window of 90 days would mostly throw data away. The price: the numbers move slowly and don't show a trend.
- **Ranges and limits are the skill model's** (`skill-model.md`): a 90% Wilson range, and no rate below 5. Below that the page gives the count only. "Clearly more" means what it means for a trend: 10 points or more, and 95% certain.

## The three numbers

| Number | Share of | Counted |
|---|---|---|
| Problems caught | planted problems | those with a mark at their place |
| False alarms | reviewed drafts | those with at least one mark where no problem was planted |
| Being sure | marks "Very sure" | those at a planted problem; compared with all other marks if there are 5 or more of both |

### Why false alarms are a share of drafts

| Share of | One wrong mark by a careful reviewer, in 10 drafts | Problem |
|---|---|---|
| marks | 100%, if it is their only mark | the fewer marks someone makes, the worse one looks; no marks, no number |
| places that were fine | under 1% | depends on how long a draft is and what a "place" is, and flagging a lot still looks small |
| drafts with nothing wrong | 0% or 13% | clean, but there are only 8 such drafts, so a rate would need nearly all of them |
| **drafts, all of them** | **10%** | nine needless marks in one draft count like one |

A draft is one observation, as a workpaper is for a line-by-line rule. It answers a question that matters at work: how often would I send something back without need? Drafts with nothing wrong are in it like the others, and there every mark is a false alarm.

### Why the first two are read together

Someone who marks everything catches everything, and someone who marks nothing has no false alarms. So the page adds one sentence: whether the share of problems caught is **clearly higher** than the share of drafts with a false alarm.

| Reviewer | Caught | False alarms | Clearly higher |
|---|---|---|---|
| marks everything | 100% | 100% | no |
| marks nothing | 0% | 0% | no |
| marks at random | goes up with every mark | goes up faster, because a draft has many places that are fine | no |
| finds most, marks little else | high | low | yes |

The first two are tested with whole reviews of the real drafts (`apps/api/test/judgment.test.ts`). Random marking, and a good and a careless reviewer, are simulated with 200 fixed seeds (`judgment.test.ts` in core): marking at random reaches "yes" in fewer than 3 of 100 runs. In more than 80 of 100 pairs, the good and the careless reviewer's likely ranges don't even touch, for both numbers.

"No" isn't a verdict. It also appears for a good reviewer with few drafts, and the page says "not clearly yet".

### Being sure

One sentence, with "Very sure" on one side and "Fairly sure" and "Not sure" on the other. A chart of certainty against results would need far more marks than 27 drafts give.

## Can do it, but not spot it?

The junior's own first drafts and the planted problems are compared **for the same rules**. A rule takes part when the junior follows it in their own work: 5 or more scored checks in the last 90 days, with a problem in at most 10% (the band "Strong"). The number is the share caught of the problems planted against those rules, from 5 problems on.

It is added up over the rules because no rule is planted more than three times in the 27 drafts: with 5 needed on both sides, a comparison rule by rule could never appear. The page says how many rules, not which. A missed problem doesn't tell which rule it is about before the last hint.

It reads evidence that is there already and writes none.

## What the numbers can't say

- A mark is compared by place, not by reason (`screens.md`). A right place with a wrong reason counts as caught, and a mark just beside a problem counts as a miss and a false alarm.
- Only planted problems are known. A junior who finds something else that is really wrong gets a false alarm for it.
- Marks in one draft, and problems in one draft, aren't independent of each other, so the ranges are somewhat too narrow, most of all for being sure.
- An easy draft counts as much as a hard one. Nobody has measured how hard they are.
- The reviewers in the tests are simulated. No person has been measured yet.
