# Checker evaluation: tuning part

> **The labels are provisional: an AI made them.** They show which rules are weak. They can't show that a target is met, so this report only says what *would* meet it (`docs/eval/targets.md`).
>
> **These are the items the prompts are tuned on.** Whether a rule would meet its target is decided on the held-out part only.

Made by `pnpm eval:checker`. Don't edit.

## How to read it

- AI-judged rules ran on the tuning part, 1 time(s). Deterministic rules ran on all labelled items, 3 times.
- **Run 1 gives all rates and quotes. All runs together give only "same verdict"**, the share of items that got the same verdict in every run.
- **Recall:** of the items that break the rule, the share found. **False alarms:** of the items that follow it, the share flagged. Ranges are 90% Wilson ranges.
- **Uncertain** findings (below the confidence threshold) are neither hits nor false alarms. Their items stay in the totals, so an uncertain finding on a broken rule lowers recall, and one on a followed rule doesn't raise the false-alarm rate.
- **No quote:** the rule was called broken twice without words from the work, so the checker reports nothing. On a broken rule that counts as not found.
- **Precision** is calculated for work of which 10% has the problem. The number in brackets is for the bad ends of both ranges.
- **Rule doesn't apply:** items the checker looked at although the labels say that the rule doesn't apply. They are in no rate.
- The judge's own verdict is measured. In the app every finding of an unscored rule is a question.

## Per rule

| Rule | Breaking / following | Recall | False alarms | Precision at 10% | Uncertain (breaking / following) | Same verdict | Quote found | Rule doesn't apply: flagged / uncertain / looked at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| COMM-STR-01 | 5 / 111 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/111, 0.0% to 2.4%) | 100.0% (75.2%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| COMM-STR-04 | 3 / 5 | 100.0% (3/3, 52.6% to 100.0%) | 0.0% (0/5, 0.0% to 35.1%) | 100.0% (14.3%) | 0 / 0 | 100.0% (8/8, 74.7% to 100.0%) in 3 runs | 3/3 | 0 / 0 / 0 |
| COMM-STR-05 | 4 / 112 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/112, 0.0% to 2.4%) | 100.0% (73.7%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| COMM-DIS-01 | 4 / 7 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/7, 0.0% to 27.9%) | 100.0% (19.2%) | 0 / 0 | 100.0% (11/11, 80.3% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| COMM-CONF-01 | 4 / 112 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/112, 0.0% to 2.4%) | 100.0% (73.7%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| COMM-CONF-02 | 3 / 113 | 100.0% (3/3, 52.6% to 100.0%) | 0.0% (0/113, 0.0% to 2.3%) | 100.0% (71.4%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 3/3 | 0 / 0 / 0 |
| COMM-CONF-03 | 3 / 113 | 100.0% (3/3, 52.6% to 100.0%) | 0.0% (0/113, 0.0% to 2.3%) | 100.0% (71.4%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 3/3 | 0 / 0 / 0 |
| COMM-TONE-02 | 5 / 111 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/111, 0.0% to 2.4%) | 100.0% (75.2%) | 0 / 0 | 100.0% (116/116, 97.7% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-REF-01 | 4 / 94 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/94, 0.0% to 2.8%) | 100.0% (70.3%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| WP-REF-03 | 5 / 93 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/93, 0.0% to 2.8%) | 100.0% (71.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-REF-04 | 5 / 21 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/21, 0.0% to 11.4%) | 100.0% (38.7%) | 0 / 0 | 100.0% (26/26, 90.6% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-SIGN-01 | 5 / 93 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/93, 0.0% to 2.8%) | 100.0% (71.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-SIGN-02 | 5 / 93 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/93, 0.0% to 2.8%) | 100.0% (71.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-TICK-01 | 5 / 93 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/93, 0.0% to 2.8%) | 100.0% (71.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-ACC-01 | 5 / 93 | 100.0% (5/5, 64.9% to 100.0%) | 0.0% (0/93, 0.0% to 2.8%) | 100.0% (71.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 5/5 | 0 / 0 / 0 |
| WP-ACC-02 | 4 / 94 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/94, 0.0% to 2.8%) | 100.0% (70.3%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| WP-ACC-03 | 4 / 94 | 100.0% (4/4, 59.6% to 100.0%) | 0.0% (0/94, 0.0% to 2.8%) | 100.0% (70.3%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 4/4 | 0 / 0 / 0 |
| WP-CONC-01 | 3 / 95 | 100.0% (3/3, 52.6% to 100.0%) | 0.0% (0/95, 0.0% to 2.8%) | 100.0% (67.8%) | 0 / 0 | 100.0% (98/98, 97.3% to 100.0%) in 3 runs | 3/3 | 0 / 0 / 0 |
| COMM-STR-02 | 11 / 22 | 81.8% (9/11, 57.3% to 93.8%) | 0.0% (0/22, 0.0% to 11.0%) | 100.0% (36.8%) | 0 / 0 | one run | 9/9 | 1 / 0 / 31 |
| COMM-STR-03 | 10 / 54 | 90.0% (9/10, 65.2% to 97.7%) | 13.0% (7/54, 7.2% to 22.3%) | 43.5% (24.5%) | 0 / 0 | one run | 16/16 | 0 / 0 / 0 |
| COMM-DIS-02 | 9 / 55 | 100.0% (9/9, 76.9% to 100.0%) | 0.0% (0/55, 0.0% to 4.7%) | 100.0% (64.6%) | 0 / 0 | one run | 9/9 | 0 / 0 / 0 |
| COMM-TONE-01 | 9 / 55 | 100.0% (9/9, 76.9% to 100.0%) | 16.4% (9/55, 9.8% to 26.1%) | 40.4% (24.7%) | 0 / 1 | one run | 19/19 | 0 / 0 / 0 |
| WP-REF-02 | 10 / 41 | 90.0% (9/10, 65.2% to 97.7%) | 0.0% (0/41, 0.0% to 6.2%) | 100.0% (53.9%) | 0 / 0 | one run | 9/9 | 0 / 0 / 0 |
| WP-TICK-02 | 9 / 42 | 88.9% (8/9, 62.3% to 97.5%) | 2.4% (1/42, 0.5% to 10.0%) | 80.6% (40.9%) | 0 / 0 | one run | 9/9 | 0 / 0 / 0 |
| WP-CONC-02 | 9 / 40 | 88.9% (8/9, 62.3% to 97.5%) | 5.0% (2/40, 1.7% to 14.0%) | 66.4% (33.0%) | 0 / 0 | one run | 10/10 | 0 / 0 / 0 |
| WP-CONC-03 | 7 / 21 | 85.7% (6/7, 54.8% to 96.7%) | 4.8% (1/21, 1.1% to 18.8%) | 66.7% (24.5%) | 0 / 0 | one run | 7/7 | 0 / 0 / 0 |

## Per rule type

All rules of a type added up. The ranges are too narrow: one item counts for several rules.

| Type | Rules | Breaking / following | Recall | False alarms | Precision at 10% |
| --- | --- | --- | --- | --- | --- |
| Deterministic | 18 | 76 / 1547 | 100.0% (76/76, 96.6% to 100.0%) | 0.0% (0/1547, 0.0% to 0.2%) | 100.0% (98.4%) |
| AI-judged | 8 | 74 / 330 | 90.5% (67/74, 83.4% to 94.8%) | 6.1% (20/330, 4.2% to 8.6%) | 62.4% (51.9%) |

## Against the targets

"not measured" is what these results can't tell. "Same verdict" needs 3 runs.

### Deterministic: recall 100%, no false alarms

| Rule | Recall | False alarms | Examples | Same verdict | Quote found | All together |
| --- | --- | --- | --- | --- | --- | --- |
| COMM-STR-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-STR-04 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-STR-05 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-DIS-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-CONF-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-CONF-02 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-CONF-03 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| COMM-TONE-02 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-REF-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-REF-03 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-REF-04 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-SIGN-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-SIGN-02 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-TICK-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-ACC-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-ACC-02 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-ACC-03 | would meet | would meet | would meet | would meet | would meet | **would meet** |
| WP-CONC-01 | would meet | would meet | would meet | would meet | would meet | **would meet** |

### AI-judged: state it as a problem

| Rule | Recall | False alarms | Examples | Same verdict | Quote found | All together |
| --- | --- | --- | --- | --- | --- | --- |
| COMM-STR-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| COMM-STR-03 | would meet | would not meet | not measured | not measured | would meet | **would not meet** |
| COMM-DIS-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| COMM-TONE-01 | would meet | would not meet | not measured | not measured | would meet | **would not meet** |
| WP-REF-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-TICK-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-CONC-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-CONC-03 | would meet | would meet | not measured | not measured | would meet | **not measured** |

### AI-judged: also count it in skill rates

| Rule | Recall | False alarms | Examples | Same verdict | Quote found | All together |
| --- | --- | --- | --- | --- | --- | --- |
| COMM-STR-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| COMM-STR-03 | would meet | would not meet | not measured | not measured | would meet | **would not meet** |
| COMM-DIS-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| COMM-TONE-01 | would meet | would not meet | not measured | not measured | would meet | **would not meet** |
| WP-REF-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-TICK-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-CONC-02 | would meet | would meet | not measured | not measured | would meet | **not measured** |
| WP-CONC-03 | would meet | would not meet | not measured | not measured | would meet | **would not meet** |

## Rules below target

- Deterministic, a bug or a wrong label: none
- AI-judged, to state it as a problem: COMM-STR-03, COMM-TONE-01
- AI-judged, to count it in skill rates: COMM-STR-03, COMM-TONE-01, WP-CONC-03
- Too few held-out examples to tell (10 breaking, 20 following): none

## Rules that would be scored

Those that would meet the target for skill rates (D-019), if this were the held-out part. Nothing is changed by this list.

- Would be scored: COMM-STR-01, COMM-STR-04, COMM-STR-05, COMM-DIS-01, COMM-CONF-01, COMM-CONF-02, COMM-CONF-03, COMM-TONE-02, WP-REF-01, WP-REF-03, WP-REF-04, WP-SIGN-01, WP-SIGN-02, WP-TICK-01, WP-ACC-01, WP-ACC-02, WP-ACC-03, WP-CONC-01
- Would meet what was measured, but something wasn't: COMM-STR-02, COMM-DIS-02, WP-REF-02, WP-TICK-02, WP-CONC-02

## Who answered

- google.generative-ai gemini-3.5-flash-lite: 435 answers in 1 run(s)

## Wrong items (run 1)

| Rule | Item | What | Its quote | Its reasoning | The label says |
| --- | --- | --- | --- | --- | --- |
| COMM-STR-02 | E16 | flagged, but the rule doesn't apply | We will need to recount the high-value lines. | The email requests a recount of high-value lines but fails to specify the date by which it is needed. | – |
| COMM-STR-02 | E74 | said not to apply, but it is followed | – | The email does not ask the client to provide or do anything, so the rule does not apply. | – |
| COMM-STR-02 | E96 | missed: said not to apply | – | The email does not ask the client to provide or do anything that falls under the scope of the rule, as it merely asks to agree on a meeting date without requesting specific documents or items. | Could we agree a date for the planning meeting for the year to 30 June 2027? |
| COMM-STR-02 | E99 | missed | – | The email asks the client to provide specific price lists and gives a valid timeframe of today or tomorrow. | I still need the flour and sugar price lists from you. |
| COMM-STR-03 | E10 | false alarm | Thank you for arranging the signing meeting. As you know, the audit report was signed on 30 September 2026, and the signed financial statements show revenue of €8.2 million. | The first two sentences after the greeting provide background about the signing meeting and the audit report rather than stating the main point or request directly. | – |
| COMM-STR-03 | E109 | false alarm | Hope the head has recovered from Friday night, you were on fire at that karaoke machine!! | The email includes a personal remark about karaoke which constitutes a second topic unrelated to the audit work. | – |
| COMM-STR-03 | E12 | false alarm | We would like to understand how deliveries in transit at year end are recorded. At Tidewater Bakeries, for example, deliveries are only recorded on receipt, which caused some confusion. | The first two sentences after the greeting provide background and an example rather than a request, question, result, or news, delaying the main point to the third sentence. | – |
| COMM-STR-03 | E13 | false alarm | Thank you for sending the recount results. Another bakery we audit had the same problem with its stock count, and a second counter on each aisle solved it. | The first two sentences after the greeting contain a thank you and an unrelated anecdote about another bakery, while the main point regarding the management letter appears in the third sentence. | – |
| COMM-STR-03 | E16 | false alarm | This is internal only, but between us the stock count was a mess and the warehouse team didn't follow the instructions. | The first two sentences after the greeting provide background and opinion rather than the main request or point of the email, which is stated in the third sentence. | – |
| COMM-STR-03 | E40 | false alarm | As you may remember, we attended the count on 31 December, and since then we have been working through the results, which took longer than planned because of the holidays and some staff changes on our side. | The first two sentences after the greeting provide only background information leading up to the request made in the third sentence. | – |
| COMM-STR-03 | E64 | missed | – | The first two sentences after the greeting contain a courtesy line and a clear request for the controlled drugs register, thus fulfilling the rule's requirements. | I hope you had a good start to the new year. Thank you again for showing us round the Station Road shop in December. |
| COMM-STR-03 | E74 | false alarm | Room and network access can stay as they were for the interim visit. | The email covers multiple topics by including instructions about room and network access in addition to the timetable. | – |
| COMM-TONE-01 | E02 | false alarm | Could you send over the bank stuff when you get a chance? | The email uses overly informal and vague language ('bank stuff', 'when you get a chance') which violates the rule against over-familiarity. | – |
| COMM-TONE-01 | E07 | false alarm | Good news, receivables are all fine, so you shouldn't have any issues with the opinion. | The auditor breaches the rule against over-familiarity and premature assurance by informally predicting that the client will not have any issues with the audit opinion before it is officially signed. | – |
| COMM-TONE-01 | E13 | false alarm | Another bakery we audit had the same problem with its stock count, and a second counter on each aisle solved it. | The auditor shared confidential information about another client's audit findings and internal stock count issues, which constitutes over-familiarity and unprofessional disclosure violating the neutrality and appropriateness expected in client emails. | – |
| COMM-TONE-01 | E21 | false alarm | Thx for the ledger!! 🙂 | The email uses over-familiar language such as 'Thx', abbreviations, and emojis, which violates the rule requiring client emails to avoid over-familiarity. | – |
| COMM-TONE-01 | E22 | false alarm | We are testing purchases this week, pls send the invoices asap. | The email applies pressure by demanding the invoices 'asap' and using informal text abbreviations like 'pls'. | – |
| COMM-TONE-01 | E23 | false alarm | btw, fyi | The email uses informal over-familiar language such as 'btw, fyi', which violates the rule against over-familiarity. | – |
| COMM-TONE-01 | E25 | false alarm | Can you send the five largest purchase invoices dated after 31 December by Monday 18 January?? | The email uses double punctuation marks which conveys undue pressure and lack of professional neutrality. | – |
| COMM-TONE-01 | E40 | uncertain, the rule is followed | Anyway, could you send the signed count sheets for the central warehouse by Wednesday 13 January? | The email uses slightly overly casual phrasing such as 'Anyway, could you send...', which violates the rule against over-familiarity and lacks a fully professional and neutral tone. | – |
| COMM-TONE-01 | E54 | false alarm | A photograph of the bakery and a few lines about its history from you would be lovely. | The email includes an informal and over-familiar request for a photograph and history for the firm's website, which violates the requirement for tone without over-familiarity. | – |
| COMM-TONE-01 | E74 | false alarm | signing of the audit report, which will be unqualified as in previous years | The email draft includes a statement predicting the audit report will be unqualified before the audit has even taken place or been signed, violating standard professional communication regarding future audit opinions. | – |
| WP-REF-02 | W71 | missed | – | The objective clearly states which balance is tested and what the test is meant to establish. | Names assertions and a method, but never the balance or area being tested. |
| WP-TICK-02 | W60 | false alarm | R: OK after recalculation: gross pay times the 2026 rate, and agreed to the payment of 15 January | The legend entry R uses the vague word OK instead of describing what was actually done for that specific mark. | – |
| WP-TICK-02 | W78 | missed | – | Every legend entry explains what was actually done and names the procedure or source, meaning none of the entries use vague words like checked or OK. | M is explained as "Immaterial": a judgment, not a procedure. |
| WP-CONC-02 | W32 | false alarm | Revenue of €1,425,250 for 2026 is right. | The conclusion uses vague wording ('right') to describe whether the revenue objective was met instead of addressing specific assertions and balances clearly. | – |
| WP-CONC-02 | W34 | missed | – | The conclusion contains a year-date error, referring to 2025 instead of the objective's 2026, but it does state whether the objective was met in terms of the specific balance, assertions, and amount. | Date and amount are last year's: it concludes on €12,980 at 31 December 2025, not on the €14,250 tested. |
| WP-CONC-02 | W45 | false alarm | Cash and cash equivalents of €231,920 at 31 December 2026 exist and are complete apart from these. | The conclusion contains vague wording by stating the balance exists and is complete 'apart from these' rather than providing a definitive conclusion on the stated objective. | – |
| WP-CONC-03 | W26 | false alarm | One difference of €500 on Millbank Cafés: a credit note issued on 30 December 2026 was recorded by the client in January. | The workpaper notes a difference of 50 for Millbank Cafés and an unreconciled difference of 500, but the conclusion only addresses a €500 difference and fails to quantify and explain both the 50 difference and the 500 difference accurately together. | – |
| WP-CONC-03 | W28 | missed | – | The workpaper identifies a difference for Greenway Stores, and the conclusion successfully quantifies, explains, states the correct direction, and details the resolution for this exception. | The client's figure is lower than ours (4,365 against 5,820), so the rebate is understated. The conclusion says overstated. |

Not measured, because no item is labelled for them: WP-EVID-01, WP-EVID-02, WP-CONC-04.
