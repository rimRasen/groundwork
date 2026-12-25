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
| 6 | "Upload a new version", choose `W05.xlsx` (the corrected sheet) | "This is the new version." No marks. Each conversation says that it was in the version before |
| 7 | "Check my work" | Three times "Fixed", "0 open" |
| 8 | "Submit" | Locked, and no button for a new version any more |

**Run on 25 December 2026:** passes. In step 6 every conversation said "You changed this place", also with another file in which that wasn't true; fixed. Step 4 was run with the mouse; `look-first.spec.ts` marks cells with the keyboard. There was nowhere to get the template; fixed. Another reference replaced the sheet without a word; fixed, that is step 5b.
