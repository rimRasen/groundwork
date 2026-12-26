# 3 · Junior: a workpaper

Sign in as `omar@quillmont.example`. The files are in `data/labelled/workpapers/`. About 5 minutes.

| | Do | Expected |
|---|---|---|
| 0 | "Upload a workpaper", "Download the empty workpaper template" | An Excel file with the firm's layout and nothing in it. Uploading it works, and shows an empty sheet that "Delete this draft" removes |
| 1 | "Upload a workpaper", choose any file that isn't a real `.xlsx` | A sentence at the field that says what to do. The dialog stays open |
| 2 | Choose `W10.xlsx` for TWB-FY26, "Upload" | The sheet, read-only, with the hint to change it in your spreadsheet |
| 3 | "Check my work" | Cells B11, B12 and F12 marked and numbered, three conversations |
| 4 | Choose cell F12, with the mouse or with the arrow keys and Enter | Its conversation is open |
| 5 | "Give me a hint" (or "Think it through"), then "Another hint" in the first one | A question, then section 3.3 of the standard. Not the answer |
| 5b | "Upload a new version", choose `W01.xlsx`, which has another reference | It says which two references they are, and that the file would take the place of this work. Nothing is replaced until "Replace it anyway". Choose another file instead |
| 5c | In a copy of `W10.xlsx`, write a source in B12 and add a row with a description above row 10. "Upload a new version", choose it | B12's mark is gone. The other two are on B12 and F13 now, because their lines moved. Below the sheet: not checked yet, the marks are from the last check, a missing one doesn't say it is right. Reload: the same |
| 6 | "Upload a new version", choose `W05.xlsx` (the corrected sheet) | "This is the new version." No marks, because each of the three cells is different. Each conversation says that it was in the version before |
| 7 | "Check my work" | Three times "Fixed", "0 open" |
| 7b | In Chrome or Edge: copy `W10.xlsx` to your Documents. "Upload a new version", tick "Follow this file", choose the copy, "Upload" | A box above the sheet names the file and the time of the last version |
| 7c | Open the copy in Excel or LibreOffice, change an amount, save | The new amount is on the page within a few seconds. Nothing is checked, and what you do on the page isn't disturbed |
| 7d | Change it again, save, and press "Check my work" at once | The newest save is checked, not the one before |
| 7e | Change the label in A1, save | One line says what is wrong. The version before stays. Put the label back and save: the line goes away |
| 7f | Rename the file | After about 10 seconds a line says that it isn't there any more. Rename it back: it goes on |
| 8 | "Submit" | Locked, and no button for a new version any more |

**Run on 25 December 2026:** passes. In step 6 every conversation said "You changed this place", also with another file in which that wasn't true; fixed. Step 4 was run with the mouse; `look-first.spec.ts` marks cells with the keyboard. There was nowhere to get the template; fixed. Another reference replaced the sheet without a word; fixed, that is step 5b.

Steps 7b to 7f are new with M3.9 and weren't run by hand. `follow-file.spec.ts` does 7b to 7d and the first half of 7f with a real file that is swapped, but without Excel; 7e is tested with a pretend file.
