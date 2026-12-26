# What doesn't fit the second firm

M17.1, 26 December 2026. Tessmer Quayle ([`data/second-firm`](../../data/second-firm/README.md)) is an invented US firm with another sheet, other marks, dates and tone. This lists what in Groundwork assumes our first firm, and proposes how one reader can handle both sheets (M17.2).

## In short

1. **At first none of its ten sheets could be uploaded.** Since M17.5 the API reads nine and asks about the tenth. The web pages can't show them yet (M17.6), so they still refuse them.
2. **The rules fit.** All 24 load in the format as it is. On the same work, its rules by code find every planted problem they are about, in both layouts and at each one's own cells (`apps/api/test/any-layout.test.ts`).
3. **One silent misfit is left:** its exercises are only drafts without a mistake (26). Month-first dates (6) and references (8) are repaired.
4. **Emails fit well.** Only 13 to 16 are about them.

**What this can't show:** the firm is made up by the same project that made up the first. It shows where the code bends, not what real firms need.

## Every misfit

The numbers are the tests' names: `apps/api/test/second-firm-misfits.test.ts`, and 26 in `two-firms.test.ts`. They state **today's** behaviour, so the slice that repairs one turns its test around. `core` is `packages/core/src`, `api` is `apps/api/src`, `web` is `apps/web/src`.

| # | The firm needs | Today | Where | It would take | Slice |
|---|---|---|---|---|---|
| 1 | A sheet named `Testwork` | **Repaired** where the page sends `anyLayout`: every sheet is looked at, and two that fit are a question | `api/work/sheet-reading.ts` | The pages (M17.6) | M17.5 |
| 2 | Its own labels and places | **Repaired**, likewise | `core/work/sheet`, `core/work/layout.ts` | The pages (M17.6) | M17.5 |
| 3 | A seventh column, its own words | **Repaired:** all columns are read, words are the firm's (`sheet_words`) | `api/sheets/sheet-words.ts` | – | M17.5 |
| 4 | Dates as its sheet shows them | **Repaired:** a real date is stored as its day and shown in the firm's order; in our template it still has the day first | `api/work/excel-worker.mjs` | – | M17.5 |
| 5 | Materiality, sample size, population, work done, follow-up, partner's review | **Repaired in part:** they are read, stored, shown to the model and can be pointed at. No check by code knows them, and a finding about one has the nearest of our locations | `core/work/places.ts`, `core/playbook/vocabulary.ts` | New locations are a contract change | none |
| 6 | 01/28/2027 is January 28 | **Repaired:** the day a date means is stored when the sheet is read | `core/checks/workpaper.ts` | – | M17.5 |
| 7 | Difference = audit minus client | **Repaired:** the direction is the firm's, and stored with the sheet | same | – | M17.5 |
| 8 | References such as 2100.2 | **Repaired:** the condition uses the rule's own pattern | `core/checks/conditions.ts` | – | M17.5 |
| 9 | Standard marks, no legend | **Repaired:** the firm's own list counts beside a legend. TW-MARK-01 is still judged by the model; it could be checked by code now | `tickMarksInLegend` | A decision about TW-MARK-01 | M17.5 |
| 10 | N marks an exception | **Repaired:** the firm names its exception marks | `marksException` | – | M17.5 |
| 11 | Settings that name parts | **Repaired:** they name `per_client`, `per_audit`, `difference`; older rules are translated | `core/playbook/part-names.ts` | – | M17.5 |
| 12 | Findings at its cells | **Repaired in the API:** `placesOf` is the one place that knows which cell is what. The web pages still draw ours only | `core/work/places.ts`, `web/components/work/marked-cells.ts` | The pages (M17.6) | M17.5 |
| 13 | No files in emails; two reviews; an entry above the posting threshold; sample size = lines | No check can say it | `core/playbook/vocabulary.ts` | New check functions, or AI-judged once 5 is done | none |
| 14 | A finding about an attachment | A model can't quote its name, so the rule counts as not checked | `api/checker/material.ts` | Names of files as quotable words | none |
| 15 | "12,400 dollars" is an amount | It isn't; "12,400 euros" is | `conditions.ts` | One word more | none |
| 16 | A signature without the firm's name | The setting is required anyway | `params.ts` | Make it optional | none |
| 17 | "The top of the sheet" for a missing result | **Repaired:** "cell B5 in the header", from words the mentor already had | `api/mentor/place.ts` | – | M17.5 |
| 18 | Reasons and questions for its rules | One general text for all emails, one for all sheets; no question, so level 1 is skipped | `api/mentor/reasons.ts` | Both as part of a rule | M17.3 |
| 19 | Its own reason for an id we use too | It gets ours, about our engagement code | same | Reasons belong to the firm's rule, not to the id | M17.3 |
| 20 | Prompts without our firm | **Fits.** They name no firm and no layout | `api/checker/judge.ts`, `api/mentor/prompt.ts`, `guard.ts` | – | – |
| 21 | The model sees its sheet | **Repaired:** the sheet's own labels, order and parts. The text for our template is the same to the letter | `api/checker/material.ts` | – | M17.5 |
| 22 | A page that explains and shows its sheet | "The sheet named WP", "Column A"; every sheet is drawn as ours | `web/locales/en.json`, `web/components/work/sheet.tsx` | Draw the found cells | M17.6 |
| 23 | Its own empty template | Everybody downloads ours | `web/components/work/file-field.tsx` | The firm's file, or no link | none |
| 24 | January 8, 2027; ($450) | 8 January 2027; -450 | `web/dates.ts` | A setting per firm | none |
| 25 | Its rules measured | Only our labelled set exists, so its rules stay unscored and **its progress pages stay empty** | `api/labelled/work.ts`, `apps/api/eval` | Labelled work per firm | none (M9.1 is about ours) |
| 26 | Exercises on its own work | **Only our drafts without a problem are offered**, about our clients. "All fine" is always right | `offeredTo` in `api/draft-reviews/reviews.ts` | Its own exercises. Until then offer none if no draft with a problem fits | M17.4 |

Also seen, without a test: the app says "junior" where this firm says "associate", and a firm can only be created by a script (M14.1).


## The reader

How one reader handles both sheets, what was tried and what remains hard: [second-firm/reader.md](second-firm/reader.md). What is stored and asked around it: [sheets.md](../design/sheets.md).
