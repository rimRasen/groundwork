# Sheets in any layout (M17.5, D-039)

A firm says which words it uses, never where something stands. The reader (`packages/core/src/work/sheet`) finds the parts; this page says what is stored, asked and answered around it.

## The firm's words: `sheet_words`

One row per organization, none for a firm that uses our template.

| Column | Holds |
|---|---|
| `words` | the reader's `SheetWords`: words for parts and columns, the firm's own parts, the direction of its difference, the order of its dates |
| `required` | the parts and columns that always have to be there |
| `marks` | the firm's standard tick marks with what they mean, and which of them mark an exception; null = our way (a legend on the sheet, `X`) |
| `changed_by`, `changed_at` | who and when; the name goes with that person's account |

- **Policies:** every member reads, only admins write, and only in their own name. No row means our words, with every part of our template required.
- **`GET` and `PUT /admin/sheet-words`**, admins only. Refused: a word for two parts, no word for a total, a description or an amount, and a required part without a word, because every sheet would then have a finding.

## A stored sheet

`work_item_revisions.content` keeps the form of M3.6 and can have one part more, `layout`: the name of the sheet, the cell and label of each part, the letter and header of each column, the firm's own parts, what each date means, the direction of the difference, what wasn't used, and the answers a person gave.

- **No `layout` means our template**, where every cell is known. So sheets stored before are read as they are, nothing is rewritten, and a sheet in our template is still stored in the old form.
- **A part that isn't on the sheet** isn't in `layout.parts`. Its value is empty and its row 0. Ask `placesOf` (`packages/core/src/work/places.ts`), never the value.
- **What was true when it was read stays:** the day a date means and the direction of the difference. Marks and required parts are the firm's rules, so a check takes today's.
- It is work text like the rest: the retention job clears it with the row's content.

## Uploading

`POST /work-items/workpaper` and `PUT /work-items/:id/workpaper` take two more fields: `anyLayout=true` (this page can ask and draw) and `answers` (JSON).

| The sheet | Answer |
|---|---|
| read | `201`/`200` as before. `GET /work-items/:id` says how it was read |
| unclear | `422 sheet_unclear` with `questions`, `sheet`, `soFar` (only for showing), `unused` and `around`. Nothing is stored, so there is no check, mark or message |
| refused | `422 not_the_template`, or `sheet_unreadable` with `why` |

- **Which words:** the firm's. If they find no table and the file is our template, that is read instead. A firm without words of its own: our template first, then any layout with our words.
- **A question** names what is open (`about`), why, the candidate cells, and `asks`: for each part what an answer has to say (`wants`), from which cells, and whether the part can be absent. More than one sheet that fits is a question too.
- **To recognise the place:** `around` has the filled cells near the first question's candidates, with the header row. In `asks`, `word` is the firm's word for a part, and `isSignOff` says that it is initials and a date.
- **An answer** repeats `about` and `wants` of what was asked and has `cells`, `absent: true` or `option` (`packages/core/src/work/sheet/choices.ts`). The page sends all answers for this file each time. Words where a number should be can't be answered away: the sheet has to be corrected. The reader asks again after each one, and an answer counts only if it fits a question that is open then. Any other is `invalid_input`.
- **Limits of a file:** 2 MB, 50 sheets, 1,000 rows and 100 columns a sheet, 30,000 filled cells in all, 30 answers. A sheet that was cut is refused as `file_too_large`, never read in part. The columns of our own template don't count toward the 30,000.
- **The next version** starts with the stored answers whose named cells still say the same. The others are asked again. They belong to the piece of work and never change the firm's words. With `askAgain=true` (`PUT` only) no earlier answer counts, for somebody who answered wrongly.

**Without `anyLayout`** only our template is taken, as before; our pages always send it (M17.6). Wherever the API hands out a sheet that isn't in our cells, `content` is null and the sheet is in `sheet` instead, so no page can draw it as ours (`apps/api/src/work/shown-sheet.ts`). Managers and admins get it without answers and unused cells, and the database functions that hand it to them leave these out too. Shared work of this kind is in `sharedSheets` beside `sharedExamples`.

## Checks

- Cells come from the layout. A finding is at the cell the part was found in.
- **An absent part that is required** is a finding of the rule about it, without a cell. Any **other absent part**: the rules that need it don't apply. `GET /work-items/:id` lists those rules in `notApplying`, and in `missing` each part and column that wasn't found, with the firm's word and whether it is `required`.
- What a rule needs follows from its check and its location. A rule judged by the model that compares two parts says so in `applies_when.judged`: there the model decides whether it applies.
- The model gets our template exactly as before, letter by letter. Another sheet is shown with its own labels, its columns in their order, and the firm's own parts.

## The pages (M17.6)

- **One component draws every sheet:** `Sheet` (`apps/web/src/components/work/sheet.tsx`). Our template keeps its fixed rows. Any other sheet is drawn from `placesOf`, its headers and its unused cells (`any-rows.ts`), so shared work, disputes and missed problems show only what the API gave them.
- **Questions** (`use-sheet-questions.ts`, `sheet-question.tsx`) come one at a time. The chosen file stays in the page, and all answers go with each request, together with the same bytes. A newer save of a followed file drops the answers about the older one, and the stored version stays until everything is answered.
- **How it was read** (`how-read.ts`, `sheet-reading.tsx`) is open until the first check and folded afterwards. Our template gets one line.
- **The firm's words** (`components/sheet-words`, `/sheet-words`) are for admins only. They never see a junior's answer, so they type a word themselves. After a `409` what they typed stays, and they choose.
