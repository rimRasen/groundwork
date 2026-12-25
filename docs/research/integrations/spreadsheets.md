# Spreadsheets: the ways in, one by one

Part of [integrations.md](../integrations.md). Numbers in brackets are [sources](sources.md), all read on 2026-12-25; what was tried since stands in part 1. Sign-in and what people must be told: [sign-in-and-privacy.md](sign-in-and-privacy.md).

**The same for every way:** the firm's template is an .xlsx file with one sheet, `WP`. `parseWorkpaper` in `packages/core` takes plain rows of cells, so it doesn't care where they come from. It wants dates as text, and reads values, not formulas.

**Marks.** Today our page draws the sheet and marks cells there. In Excel or Sheets there is no colour that is only for the junior: as far as I found, colouring, comments and conditional formats all become part of the file. A manager or client who opens it would see them. So the only clean way inside the program is to **select the cell** a finding is about.

## 1. Our page follows the saved file (chosen: D-035, built in M3.9)

**How.** Chrome and Edge let a web page read a file that the person picked, and read it again later [22]. Since Chrome 133 a page can also be told when the file changes [23]. So: pick the workpaper once, work in Excel, save, and our page takes the new version by itself or after one click. Nothing has to be installed.

**Limits.**
- It sees only what was saved.
- The permission lasts while a tab of ours is open; after that the browser asks again [22].
- Being told about changes isn't a web standard yet, and MDN advises against relying on it [24]. Looking at the file's date every few seconds does the same job without it.
- **Saving by swapping files works** (tried, below). For a moment the file can be missing or locked.
- Chrome refuses files in system folders. We saw it for `AppData`, where attachments opened from a mail program can lie. A normal upload still takes them.
- Files that live only in OneDrive or Google Drive don't work, unless they are also on the computer.
- Not in Firefox or Safari, as far as I could tell [22].

**Tried on 25 December 2026,** Windows 11, Chromium 159, with a real file and the handle the browser gives for a dropped file. The headless shell and the full browser (without a window) behaved the same:

| What happens to the file | What the same handle does |
|---|---|
| (a) Written in place | Reads the new content. A `File` object from before can't be read any more |
| (b) Deleted, and a temporary file renamed to its name; or renamed over it | Reads the new content. Between the two steps: `NotFoundError` |
| (c) Windows' `ReplaceFile`, with and without a backup | Reads the new content |
| (d) Another program has it open and shares nothing | Date and size yes, content `NotReadableError`; works again once it is closed. If the program lets others read: no problem |
| (d) Half written | Reads the half without any error, so the page has to notice it itself |
| (e) Deleted, moved or renamed | `NotFoundError`. If a file with that name comes back, the handle works again, also when its date is older |
| LibreOffice's own save, twice, with the file open | Locked for about 10 milliseconds, then the new content |

Permission was "granted" for reading and never given for writing. **Not tried:** real Excel, which isn't on this computer; its way of saving is imitated by (b) and (c). Also not: the browser's own window for choosing a file, files on a network drive or in a OneDrive folder, and how long the permission lasts in a tab that stays in the background for hours.

**What it needs.** Nothing new: `http://localhost` counts as safe enough for this [25]. Sign-in and origin stay as they are, because it is our own page.

**API.** `PUT /work-items/:id/workpaper` already replaces the file of a workpaper. Following only sends more versions, and says which version each one follows on. A check should still start with a click: a check at every save would create evidence nobody asked for.

## 2. Excel add-in (Office.js)

**Reading.** Everything in the open workbook, also what isn't saved, with events for each change [26].

**Permission.** Microsoft's newer interface for Excel **always needs "read/write document"**, even for code that only reads [27]. So Excel would tell people that we may change their workbook, although we never do. An older interface can hand over the whole file with a read permission [27]; our upload route could take it unchanged. Microsoft contradicts itself on whether that works in Excel on the web: one page says only as PDF [28], another says yes [29]. The same older interface can jump only to named places, not to any cell [30], so selecting cells probably needs the wider permission after all.

**Panel: yes,** in the task pane, as in Outlook.

**To try it.**
- *Excel on the web* is free with a Microsoft account [31]. You upload the manifest yourself, no administrator; the browser forgets it when its data is cleared [32]. HTTPS is a must there [15]. The uncertainty about a server on this computer is the same as for [Outlook](email.md#2-outlook-add-in-officejs).
- *Excel on the desktop* costs money. There the server on this computer is the normal way to develop, sometimes after one command as administrator [33].

**Fragility: low.** I found no announced end for anything we would use.

## 3. Google Sheets add-on

**Reading: yes,** and with the narrow permission for only the open spreadsheet [34]. A sidebar may show our own HTML [35].

**What speaks against it:**
- Its code runs at Google and can't reach this computer. The sidebar could try from the browser, but runs under a Google address, inside another page, and only with HTTPS [36]. We would have to let that address use our API, and other people's scripts may run under similar ones.
- So it needs a hosted server, which is undecided.
- The template is an Excel file. It would first have to become a Google sheet. I couldn't confirm what add-ons may do with an .xlsx opened in Sheets.
- For others to test it unpublished, they need edit rights to the script and an account in the same domain [37].

## 4. Browser extension on Excel for the web

**Not recommended.** I found no documented way for another program to read the grid from the page. Spreadsheets in a browser are often drawn as a picture without text, and usually sit in a page inside the page, which an extension may enter only with more permissions. I haven't looked at Excel's page, so this is a judgment.

## 5. A small program that watches a file

Node can watch a file, but its own documentation says that this isn't consistent across systems and is unreliable on network drives [38]. The program would need its own sign-in, installation and start with Windows, and could read every file of its user. Way 1 gives the same result with permission for one file. **Not recommended.**

## 6. Staying with upload

Works today. Each correction means saving, switching, picking the file again. That is the step that makes revising tiresome.

## What of ours could be used again

| | Follow the file | Excel add-in | Google Sheets |
|---|---|---|---|
| `packages/core` | Nothing new needed | `parseWorkpaper`, if we read cells | Same |
| Mentor panel | All of it, as it is | Nearly all, like in Outlook | In principle; must be packed into one page |
| Marked sheet | `sheet.tsx`, `marked-cells.ts` as they are | Not needed: the sheet is Excel | Not needed |
| API | As it is | As it is with a file; with cells, one new route that uses the same parser | One new route, sign-in, hosting |

## What the slices would have to say instead

| Slice | If following the file | If Excel add-in |
|---|---|---|
| M12.2 Skeleton and login | Not needed | HTTPS and sign-in inside another page. `parseWorkpaper` from `packages/core`, but no checks in the pane |
| M12.3 Findings as cell highlights | Becomes: pick a file once, take each saved version, keep the conversations. Highlights exist already | **Rewrite:** no highlights in the workbook. The pane lists findings and selects the cell. "Highlights on the right cells" becomes "selects the right cells" |
| M12.4 Mentor pane | Not needed: the panel is beside the sheet already | Stays, merged with the list of findings |

Decided (D-035): follow the file now, as M3.9. M12.2 to M12.4 stay in the plan for later.
