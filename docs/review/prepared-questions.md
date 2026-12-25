# Prepared questions: the review (M5.1, D-023)

**Status: drafted by an AI (Claude), reviewed by Rasen on 2026-12-23.** The 34 approved questions are in `data/firm/playbook.yaml`. **The questions of the three rules added later (WP-EVID-01, WP-EVID-02, WP-CONC-04; D-030) are drafted below and wait for a review. Until then they are not in the playbook, and the mentor skips level 1 for these rules.** COMM-CONF-01 and WP-SIGN-01 have none on purpose: the mentor skips level 1 for them and goes from the flag to the section.

## How to review
1. Read only the question, not the rule. Ask: **could someone fix the work from this question alone?** If yes, it leaks: reject or rewrite it.
2. Then read what the rule checks. Would the question make a junior look at the right thing? If not, reject it.
3. Write in the last column: `yes`, `no`, or your own wording. One good question per rule is enough; a second one helps against repetition.

A question asks about the reader or the effect and names nobody. It never states the rule, what is missing, the corrected words, or an answer. The junior sees it next to the highlighted place, word for word.

## How an approved question gets into the playbook
Add it to its rule in `data/firm/playbook.yaml`, then run `pnpm seed playbook` (an admin can also edit the rule in the app once M3.4 is built):

```yaml
    questions:
      - What could the client tell their board after reading this sentence?
```

One or two per rule, each one sentence that ends with a question mark, at most 160 characters. This makes a new version of the rule, and the rule keeps its scored status (D-019).

## Client emails

| Rule | What it checks | Draft question | Why it doesn't leak | Your decision |
|---|---|---|---|---|
| COMM-STR-01 Subject starts with the engagement code | code in brackets at the start of the subject | If the client searched for this email in three months, how quickly would they find it? | about finding the email; no word about codes or what a subject contains | yes |
| | | What can the client tell about this email before opening it? | only names the moment of reading | yes |
| COMM-STR-02 Requests say what and by when | exact item and date in a request | How easily can the client do what you ask, using only this email? | the policy's own example; doesn't say what they would lack | yes |
| | | What would the client do first after reading this on a busy Monday? | asks for the effect; the junior has to notice what stops the client | yes |
| COMM-STR-03 One topic, main point first | main point in the first two sentences | What would a busy client remember of this email an hour later? | says nothing about order or number of topics | yes |
| | | If the client had ten seconds for this email, what would they know at the end of them? | about time; **borderline**, as it hints that the start matters | yes |
| COMM-STR-04 Mentioned attachments are attached | "attached" without an attachment | What will the client do right after reading this sentence? | the junior has to think of the client looking for the file | yes |
| COMM-STR-05 Complete signature block | name, role, firm, phone | What would somebody at the client who has never met you make of this email? | doesn't mention contact details or who signs | yes |
| COMM-DIS-01 Draft figures carry the draft disclaimer | fixed sentence next to draft amounts | If this email were forwarded outside the client's company, what might a reader do with what it says? | about the effect; no word about figures, drafts or a disclaimer | yes |
| | | What might someone decide after reading this email? | the same, shorter and vaguer | yes |
| COMM-DIS-02 No assurance before sign-off | nothing that reads as an audit result | What could the client tell their board after reading this sentence? | doesn't say that the sentence promises something | yes |
| | | If this sentence were read out at the client's bank, what would people take from it? | the same effect with another reader | yes |
| COMM-CONF-01 Confidentiality notice at the end | fixed notice after the signature | Who else might end up reading this email, and what would they make of it? | doesn't mention a notice or a mistake; **weak**, see below | no |
| COMM-CONF-02 No other clients named | another client named or described | What could a competitor learn from this email? | close to the policy's own example of a question that doesn't leak | yes |
| | | Which part of this email would surprise the client most? | doesn't say what is surprising | yes |
| COMM-CONF-03 No internal material | workpaper references, review notes, internal phrases | What would the client understand from this sentence? | doesn't say that the words are internal | yes |
| | | What questions might the client ask you after reading this? | only asks for the effect | yes |
| COMM-TONE-01 Professional and courteous | sarcasm, pressure, blame, over-familiarity | How would the client feel after reading this sentence? | the policy's own example | yes |
| | | How would this sound if the client read it aloud to a colleague? | doesn't say how it sounds | yes |
| COMM-TONE-02 No informal language | emojis, abbreviations, "!!" | What impression of the firm does this give someone who has never met you? | doesn't mention style or words to replace | yes |
| | | How would this look in the client's files a year from now? | the same, over time | yes |

## Workpapers

| Rule | What it checks | Draft question | Why it doesn't leak | Your decision |
|---|---|---|---|---|
| WP-REF-01 Header complete | no blank header field | If this sheet turned up on its own in two years, what could a reader tell about it? | doesn't mention the header or an empty field | yes |
| WP-REF-02 Objective states what is tested and why | balance and purpose in the objective | What would a colleague who has never seen this file expect to find in it after reading this? | doesn't say what an objective contains | yes |
| WP-REF-03 Every line has a source reference | source filled in on every line | How would a reviewer go about repeating your work on this line? | doesn't mention where the figure comes from | yes |
| WP-REF-04 Cross-references exist | reference to a workpaper that isn't in the index | What would a reviewer find if they tried to trace this line back? | the junior has to follow the trail to see that it ends | yes |
| WP-SIGN-01 Preparer initials and date | preparer's initials and date | What could someone outside the team say about this work from these cells alone? | doesn't mention a person or a date; **weak**, see below | no |
| WP-SIGN-02 Reviewer fields used correctly | filled by the preparer, or dated too early | What would the next person who opens this sheet believe has already happened? | doesn't say who should fill it in | yes |
| WP-TICK-01 Every tick mark is in the legend | symbol without an explanation | What could a new colleague tell about this line from the sheet alone? | doesn't mention the mark or the legend | yes |
| WP-TICK-02 Legend entries describe procedures | vague words such as "checked" | What would a reviewer learn from this entry? | doesn't say that it should describe work done | yes |
| WP-ACC-01 Totals foot | total equals the sum of the lines | If a reviewer picked one number on this sheet to test first, would you be happy with this one? | doesn't mention adding up; used in M2.1 without leaking | yes |
| WP-ACC-02 Lines cross-foot | difference = per client − per audit | What would this line tell a reviewer who reads it from left to right? | doesn't say which number is off or how it is calculated | yes |
| WP-ACC-03 Total agrees to the trial balance | total against trial balance, difference shown | What would a reviewer ask you first about this part of the sheet? | doesn't say that two numbers differ | yes |
| WP-CONC-01 Conclusion present | conclusion isn't blank | What would somebody with one minute for this sheet take away from it? | doesn't mention an ending or a conclusion | yes |
| WP-CONC-02 Conclusion answers the objective | says whether the objective was met | What could a partner decide after reading only this part? | doesn't mention the objective, the amount or the wording | yes |
| WP-CONC-03 Exceptions are explained | every difference explained in the conclusion | Which questions would a reviewer still have after reading this part? | doesn't say that something in the table is left out | yes |
| | | What would a reader who skips the table believe about this balance? | names the table, not the exception; **borderline** | yes |
| WP-EVID-01 Tested items can be found again | which items were tested, how chosen, out of how many | Could a colleague repeat exactly this test tomorrow? | doesn't mention items or a selection | *waiting* |
| WP-EVID-02 Client reports are tested before use | whether a client's report was tested before relying on it | What does everything on this line depend on? | doesn't mention the report or a test | *waiting* |
| WP-CONC-04 Conclusion goes no further than the work | amount and assertion covered by the recorded work | If somebody asked you to show what this sentence rests on, what would you show them? | doesn't say that something isn't covered | *waiting* |

## Where a question can't do much
- **COMM-CONF-01 and COMM-DIS-01 need fixed wording.** No question can lead to the exact words; at best it leads to the idea. The section has the words. For COMM-CONF-01 every clearer question I tried ("What would a stranger do if this reached them by mistake?") practically quoted the notice. Leaving it without a question is reasonable.
- **WP-SIGN-01 is a formality.** A clearer question ("Whom would someone ask about this sheet next year?") says that a name is missing. Leaving it without a question is reasonable too.
- **Empty cells explain themselves.** For WP-REF-01, WP-REF-03 and WP-SIGN-01 the highlight already shows an empty cell, so the question adds the reason to care, not the discovery.
