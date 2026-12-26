# What doesn't fit the second firm

M17.1, 26 December 2026. Tessmer Quayle ([`data/second-firm`](../../data/second-firm/README.md)) is an invented US firm with another sheet, other marks, dates and tone. This lists what in Groundwork assumes our first firm, and proposes how one reader can handle both sheets (M17.2).

## In short

1. **None of its ten sheets can be uploaded.** The name of the sheet alone is refused.
2. **The rules mostly fit.** All 24 load in the format as it is. On the same work in our layout, its rules by code find every planted problem they are about, but one (8).
3. **Three misfits are silent, and worse than a refusal:** month-first dates give a false critical finding or miss a real one (6), a rule about references never applies (8), and its exercises are only drafts without a mistake (26).
4. **Emails fit well.** Only 13 to 16 are about them.

**What this can't show:** the firm is made up by the same project that made up the first. It shows where the code bends, not what real firms need.

## Every misfit

The numbers are the tests' names: `apps/api/test/second-firm-misfits.test.ts`, and 26 in `two-firms.test.ts`. They state **today's** behaviour, so the slice that repairs one turns its test around. `core` is `packages/core/src`, `api` is `apps/api/src`, `web` is `apps/web/src`.

| # | The firm needs | Today | Where | It would take | Slice |
|---|---|---|---|---|---|
| 1 | A sheet named `Testwork` | Refused: only `WP` is read | `api/work/excel.ts` | Look at every sheet, ask if two fit | M17.2 |
| 2 | Its own labels and places | 13 wrong labels, 5 missing sections | `core/work/workpaper.ts` | The reader | M17.2 |
| 3 | A seventh column, its own words | Six columns are read, one word per part | same, `excel.ts` | The reader, words per firm | M17.2 |
| 4 | Dates as its sheet shows them | A real date becomes 28.01.2027 | `api/work/excel-worker.mjs` | Keep the day, show it the firm's way | M17.2 |
| 5 | Materiality, sample size, population, work done, follow-up, partner's review | No such parts, so neither checks nor model see them | `core/work/workpaper.ts`, `core/playbook/vocabulary.ts` | Keep unknown labelled parts and show them to the model; new locations are a contract change | M17.2 in part |
| 6 | 01/28/2027 is January 28 | Day first. **A right review is a critical finding, a wrong one is missed** | `dayNumber` in `core/checks/workpaper.ts` | Order of dates as the firm's data | M17.2 |
| 7 | Difference = audit minus client | Only client minus audit; its right sheet would be wrong | `linesCrossFoot`, same file | Direction as the firm's data | M17.2 |
| 8 | References such as 2100.2 | **The rule never applies**: the condition knows only C-2. The check itself takes a pattern | `core/checks/conditions.ts` | Use the rule's own pattern | none |
| 9 | Standard marks, no legend | Every mark is unknown; no setting for a list. An AI-judged rule stands in | `tickMarksInLegend` | A firm-wide legend | none |
| 10 | N marks an exception | Only X does | `conditions.ts` | The exception marks as data | none |
| 11 | Settings that name parts | They name our columns, C, D and E | `core/playbook/params.ts`, `web/components/playbook/rule-form.ts` | Part names; old rules stay readable. **Contract** | M17.2 |
| 12 | Findings at its cells | B1 to B7 and A to F are written into the code, in six files | `core/checks/workpaper.ts`, `api/checker/material.ts`, `api/checker/still-there.ts`, `api/missed/place.ts`, `api/draft-reviews/places.ts`, `web/components/work/marked-cells.ts` | Take the cells from the reader | M17.2 |
| 13 | No files in emails; two reviews; an entry above the posting threshold; sample size = lines | No check can say it | `core/playbook/vocabulary.ts` | New check functions, or AI-judged once 5 is done | none |
| 14 | A finding about an attachment | A model can't quote its name, so the rule counts as not checked | `api/checker/material.ts` | Names of files as quotable words | none |
| 15 | "12,400 dollars" is an amount | It isn't; "12,400 euros" is | `conditions.ts` | One word more | none |
| 16 | A signature without the firm's name | The setting is required anyway | `params.ts` | Make it optional | none |
| 17 | "The top of the sheet" for a missing result | "The end of this sheet" | `api/mentor/place.ts`, `words.ts` | Name the part or its cell. A new sentence needs approval | M17.2 |
| 18 | Reasons and questions for its rules | One general text for all emails, one for all sheets; no question, so level 1 is skipped | `api/mentor/reasons.ts` | Both as part of a rule | M17.3 |
| 19 | Its own reason for an id we use too | It gets ours, about our engagement code | same | Reasons belong to the firm's rule, not to the id | M17.3 |
| 20 | Prompts without our firm | **Fits.** They name no firm and no layout | `api/checker/judge.ts`, `api/mentor/prompt.ts`, `guard.ts` | – | – |
| 21 | The model sees its sheet | It sees our labels, order and an empty legend. The rules had to say "shown as the objective" | `api/checker/material.ts` | The firm's labels; this changes our saved answers unless our sheet's text stays the same | M17.2 |
| 22 | A page that explains and shows its sheet | "The sheet named WP", "Column A"; every sheet is drawn as ours | `web/locales/en.json`, `web/components/work/sheet.tsx` | Draw the found cells | M17.2 |
| 23 | Its own empty template | Everybody downloads ours | `web/components/work/file-field.tsx` | The firm's file, or no link | none |
| 24 | January 8, 2027; ($450) | 8 January 2027; -450 | `web/dates.ts` | A setting per firm | none |
| 25 | Its rules measured | Only our labelled set exists, so its rules stay unscored and **its progress pages stay empty** | `api/labelled/work.ts`, `apps/api/eval` | Labelled work per firm | none (M9.1 is about ours) |
| 26 | Exercises on its own work | **Only our drafts without a problem are offered**, about our clients. "All fine" is always right | `offeredTo` in `api/draft-reviews/reviews.ts` | Its own exercises. Until then offer none if no draft with a problem fits | M17.4 |

Also seen, without a test: the app says "junior" where this firm says "associate", and a firm can only be created by a script (M14.1).

M17.2 builds the reader alone; what the table assigns to M17.2 beyond reading, and 8, 9 and 10, is in M17.5.

## Proposal for M17.2: one reader

**Built** (`packages/core/src/work/sheet`, `readSheet`), and nothing uses it yet. The sketch below is what we started from; what is different is listed under "As built".

A workpaper is a set of named parts, each with the cells it was found in. A firm stores only its words (`words.yaml` is a first try), never positions.

```ts
Part      = { value, cells, label } | null          // null: not on the sheet. value "": left blank
Workpaper = { client, title, reference, period_end, objective, conclusion: Part,
              preparer, reviewer: { initials: Part, date: Part } | null,
              columns: { description, source?, per_client?, per_audit?, difference?, tick? },
              lines: Row[] (at least 1), totals, trial_balance, unreconciled, legend: ... | null,
              others: { label, value, cell }[] }     // "Performance materiality": kept, not understood
Words     = { [part]: string[], difference: "client-audit" | "audit-client", dates: "day" | "month" }
Answer    = { read: Workpaper, not_found, unused } | { ask: { about, candidates }[] } | { refused }
```

- **Needed at least:** a table with a description, one amount column and one line. Everything else is optional.
- **Label:** the whole cell, without case, colon and extra spaces. So "Prepared by client" isn't "Prepared", and "Per support" isn't "Support".
- **Table:** the row with the most column words. Lines go down to the total, which is looked for in the description column.
- **Value:** the cell to the right. If that is empty, the cells below up to the next label. If the cell below is itself a label, the part is blank.
- **Ask:** two candidates for one part; an amount column with an unknown or repeated header; two sheets that fit; the first time also the sign of the difference and the order of dates. An answer can be saved as the firm's word.
- **Refuse:** no Excel file, or no table. **Say, without asking:** which parts weren't found and which rows weren't used.

**Tried by hand.** *Ours:* labels in A, values in B, the conclusion below its label, initials and date without headers of their own (told apart by form). **As built**

It reads all 16 sheets as their `.parts.yaml` say, and all 98 labelled workpapers and 15 exercises (with and without their problems) as today's parser does. Changing the sheets in almost 7,900 ways never gave another value without a word, apart from what is named below (`apps/api/test/sheet-reader-changes.test.ts`). What the sheets showed to be wrong in the sketch:

- **Header row:** not "the row with the most column words", which picks a winner. Any row with the words of two columns is a candidate, and two such rows are a question.
- **An unknown column is asked about whenever a known one is missing**, also for source, tick and text columns. What stands in it is never evidence. If nothing is missing, it is only reported.
- **The total is needed.** Without it nobody knows where the lines end, so the reader asks. A row such as "Subtotal" or "Total hotels" is a question too: a sum read as a line counts twice.
- **"The cells below up to the next label" was too generous:** a note under a blank "Purpose" became the purpose. Text below is taken only if the label stands alone, the text has no gap, and no other label follows directly. Otherwise it asks.
- **Two labels side by side ask.** In "Account | Result", the second could be the value of the first.
- **A value that isn't beside its label asks**, instead of counting as blank.
- **Initials and date** are told apart by their form in both layouts, in either order.
- **Real Excel dates stay days**, so they need no order. A date in text that is impossible in the firm's order, but possible in the other, asks.
- **With a question open, the parts it is about are left out** of the answer, so that nobody can take them for read.
- **"Two sheets that fit"** isn't part of it: it reads one sheet. Choosing one belongs to the upload (M17.5).

**Where a changed sheet reads differently.** A text typed directly under our "Conclusion", or right after it, becomes part of the conclusion, as today. And with only the label columns of the second firm swapped, the sheet itself says "W/P: Brindlecove Outfitters"; the reader still asks about other parts there.

*Theirs:* "W/P" in F2 with its value in G2, "Total" in column B, the result to the right. TQ07 and TQ08 read the same as their originals; TQ09 has no purpose; TQ10 asks.

**What remains hard**

- **Missing or deleted?** If an absent part switches its rules off, deleting the row "Result" removes a critical finding. The firm should be able to say which parts always have to be there.
- **A rule can need two parts.** TW-RES-02 compares the result with the purpose. Its location names only the first, so each rule needs a list of its parts.
- **Where does a blank value belong?** For our blank conclusion the mark is below the label, for theirs beside it. As built: below, if the label stands alone.
- **Sign and dates can't be read off a sheet.** 01/08/2027 is right both ways.
- **Numbers as references.** Typed into Excel, 2100.10 is the number 2100.1.
- **Which column does the ledger's amount belong to?** Per audit with us, per client with them. The row has to be read by column, not by position.
- **Headers that say the wrong thing.** If a person mixes up the two headers, the sheet reads well and is wrong. Only the checks can notice.
- **Not read yet, only reported as unused:** a label and its value in one cell ("Client: Foo Ltd"). A header in two rows and values under a row of labels lead to questions every time, because no word of the firm can answer them.
