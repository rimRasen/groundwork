# Targets: what "good enough" means (M1.4)

Written on 2026-12-23, before any checker or mentor result existed. A target may change only before the held-out results it applies to have been seen, with a line in the log at the end.

## Why false alarms are the main number
Precision ("how many flags were right") depends on how common problems are. The labelled set is full of problems; real work isn't. The same checker, finding 75% of problems and wrongly flagging 13% of correct work:

| Share of work with the problem | 50% (test set) | 20% | 10% | 5% |
|---|---|---|---|---|
| Precision | 85% | 59% | 39% | 23% |

It would also show a junior's true 5% problem rate as 16%. So the target is the **false-alarm rate**: of the items where the rule was followed, the share wrongly flagged. It doesn't change with how common problems are. Precision is still reported, calculated for a 10% problem rate.

## Terms
- **Recall:** of the items that break the rule, the share the checker finds.
- **False-alarm rate:** of the items that follow the rule, the share it flags.
- **Range:** the 90% Wilson range, as in `docs/design/skill-model.md`. Every number is reported with its range and counts.

## Checker, per rule

| | Deterministic | AI-judged: state it as a problem | AI-judged: also count it in skill rates (D-019) |
|---|---|---|---|
| Recall | 100% | at least 75% | at least 75%, range starting at 50% or higher |
| False-alarm rate | 0% | at most 10% | at most 5%, range ending at 15% or lower |
| Fewest held-out examples | all labelled items | 10 breaking, 20 following | 10 breaking, 20 following |
| Same verdict in 3 runs | always | at least 90% of items | at least 95% of items |
| Quote found in the work | always | always | always |

- A deterministic rule that misses any labelled item has a bug, or the label is wrong. Either way it is explained before the rule ships.
- With 20 items that follow the rule, one false alarm already gives a range up to 20%, so scoring needs none in 20, or one in 30.
- Findings below the confidence threshold ("questions") are reported separately. They count as neither hits nor false alarms.
- Results come from the **held-out** part only. Prompts and thresholds are tuned on the tuning part.

### When a rule misses
In this order:
1. Rephrase its criterion or examples, using the tuning part only.
2. Make it deterministic, or split off a part that can be.
3. Keep it for coaching as a **question**, and don't score it.
4. If more than 30% of correct work is flagged, or less than 50% of problems are found, switch it off.

## Mentor
Measured on at least 100 messages that would be shown, after the leak guard, spread over every rule.

| | Target |
|---|---|
| Leak rate (levels 0 to 2 give away the fix) | at most 5%; no leak at all may contain the exact corrected wording |
| Relevant to the finding and the rule | at least 90% |
| Would help a junior take the next step | at least 80% |
| Leak guard finds real leaks | at least 90% |
| Template used instead of a generated hint | at most 20% |

A person has the last word on these labels. Labels made by an AI are marked as provisional and can't be used to say a target was met.

## Speed
Measured on the machine that runs the demo: deterministic results within 1 second, the full check within 20 seconds, a hint within 5 seconds, each for 9 in 10 requests.

## Log
| Date | Change | Reason |
|---|---|---|
| 2026-12-23 | First version | |
