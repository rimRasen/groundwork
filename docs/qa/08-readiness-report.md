# 8 · Readiness report

Two windows: `manager@simulated.example` and `steady@simulated.example` (Pavel Stern). About 10 minutes.

| | Who | Do | Expected |
|---|---|---|---|
| 1 | Manager | "Reports", "Make a report", Pavel Stern, "Make the draft" | A draft of the finished months. It says what must be known before the numbers. If one of the months has fewer than 5 checks of a skill, it gives the number of checks and says why the number of problems isn't shown |
| 2 | Pavel | Open the address of the draft | "This report isn't here" |
| 3 | Manager | "Share with Pavel Stern" | A dialog: it can't be taken back, Groundwork sends no message, when it can become final |
| 4 | Pavel | "Reports", open it | The same report. Above it: you can ask about a number, add comments, and say when you are done, with "Go to your part" |
| 5 | Pavel | Write a comment | "I'm done" is off until the comment is saved |
| 6 | Pavel | "Save my comments", "I'm done" | "You have said that you are done." It can be taken back |
| 7 | Manager | Reload, "Make final" | A dialog about what stays as it is, then "This report is final now." |
| 8 | Both | Read it; "Print or save as PDF" | The same text. On paper no navigation, and the state on every sheet |

**Run on 25 December 2026:** passes. Step 4 said nothing about the junior's part, which starts after several screens; fixed. The left-out number was run with the month made for script 7, step 8. Paper by the automated test `reports.spec.ts`; step 2 with another junior's report. Open: a "strength" labelled "Developing or Needs work" (known issue 4), and Pavel has to be told that there is a report (2).
