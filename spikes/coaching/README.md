# Coaching try-out: session guide (M2.9)

`index.html` lets one person improve four short emails in about 20 minutes: two with step-by-step hints, two by reading a corrected version. Double-click it to open it. It needs no internet, uses no AI and sends nothing anywhere. Results go into `docs/spikes/coaching-tryout.md`, which also holds the go, change or stop rule. **Read that rule before the first session and don't change it afterwards.**

## Who to invite
Three to five people who write work emails or soon will: interns, first-year staff, final-year students. No audit knowledge needed. Not people who know this project well.

## Before
- Give out codes in order, without gaps: P01, P02, P03… Never write down which name had which code.
- Use a laptop with a current Chrome or Edge if you can. Rehearse once yourself with P99, delete that file, and press "Start over".

## What to say
> "This is a test of a page, not of you. You'll improve four emails. Please think out loud. I can't help while you work, but tell me what confuses you. You can stop at any time. Please don't type names or personal data."

Then stay quiet. If they ask what to do: "What would you do if I weren't here?" Don't explain a hint, praise an answer, or say which way you hope wins.

## What to watch for (write it down with the code)
- Their face and words at the **question**: thinking, or sighing?
- The first moment they want the answer, and what they say.
- Do they edit after the question, or only after seeing the section or the fix?
- Hints they misread, and highlights they disagree with.

Afterwards ask only: "What was the most annoying moment?" and "What would you change first?"

## Collecting the files
At the end they press "Download the results file" and get `coaching-tryout-P01.json`. If the download fails, the same text can be copied from that screen. Keep the files outside the repository and read the free text for personal data before quoting it. Then press "Start over" for the next person. Reloading is safe; the page continues where it was.

## How the balancing works
The code picks one of six rows (`PLAN` in `index.html`; P07 starts again at row 1). Coached and corrected emails alternate.

| Code | 1st | 2nd | 3rd | 4th |
|---|---|---|---|---|
| P01 | **A coached** | C corrected | **B coached** | D corrected |
| P02 | A corrected | **C coached** | B corrected | **D coached** |
| P03 | **B coached** | A corrected | **D coached** | C corrected |
| P04 | B corrected | **A coached** | D corrected | **C coached** |
| P05 | **C coached** | D corrected | **A coached** | B corrected |
| P06 | C corrected | **D coached** | A corrected | **B coached** |

Each pair of codes sees the same order with the two ways swapped. After an even number of people every email was coached exactly as often as corrected; after an odd number the difference is one.

## Reading the file
- `highestLevel`: 0 highlight only, 1 question, 2 section, 3 fix. `shortOnTime` means they jumped to the fix.
- `fixedAccordingTo`: `page_check` is a simple text check, not the real checker. `own_judgement` means the person said so: read `finalText` to see whether you agree. Problems A2, B2 and C2 are always judged by the person.
- Seconds run from the moment the feedback appeared and count only while the page is visible. Problems in one email overlap in time, so don't add them up.

All texts the coaching shows are in one block in `index.html`, marked `CONTENT`.
