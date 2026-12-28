# Marks after a new version of a workpaper (M3.10)

After a new version, uploaded or followed, a mark of the last check stays until the next check if nothing it is about has changed (D-037). Code: `apps/api/src/checker/still-there.ts`.

## When a mark stays

All of this, compared with the version that was **checked**, not with the one before. So a cell that was changed and changed back has its mark again.

1. Every cell it covers says the same.
2. It is clear where the line is now (below).
3. What else the rule looks at says the same (the table).
4. The rule's named conditions still hold, such as "there are exceptions".

No rule is run again. A mark that went away says that something changed, never that it was corrected. If something isn't clear, the mark goes: none until the next check is better than one at the wrong place.

## Where a line is now

- A line is known by its description, a legend entry by its symbol.
- **Same names in the same order:** each one is where it was, also after an empty row was added. Its other cells may have changed.
- **Anything else** (a line was added, removed, renamed, moved or split): the same name with the same two amounts is the same line, wherever it is. A split line has other amounts, so its marks go.
- **A name that is there twice, or empty:** only if the names and their order are the same and nothing in that line changed.
- All other parts exist once, so each is where its label is now, also in another layout (M17.5, [sheets.md](sheets.md)). A column is followed by its name, not by its letter.

## What each rule looks at besides its marked cells

| Rule | Must also be the same | Why |
|---|---|---|
| WP-REF-01 header complete | nothing | an empty field stays empty |
| WP-REF-02 objective (AI) | title | an objective that repeats the title is wrong |
| WP-REF-03 source on every line | nothing | |
| WP-REF-04 cross-references exist | nothing | the index isn't in the sheet |
| WP-SIGN-01 preparer | nothing | initials and date are one mark if both are wrong |
| WP-SIGN-02 reviewer | both sign-offs | it compares the two |
| WP-TICK-01 tick marks in the legend | the legend's symbols | corrected by adding an entry |
| WP-TICK-02 legend entries (AI) | the whole entry | each entry is judged by itself |
| WP-ACC-01 totals | that column in every line | corrected by changing a line |
| WP-ACC-02 lines cross-foot | both amounts of that line | any of the three can be the wrong one |
| WP-ACC-03 trial balance | the total, the trial balance, the unreconciled difference | showing the difference is right too |
| WP-CONC-01 conclusion present | nothing | |
| WP-CONC-02 conclusion answers the objective (AI) | title, objective, totals, trial balance, unreconciled difference | it has to answer the objective and give the amount |
| WP-CONC-03, WP-CONC-04, WP-EVID-01, WP-EVID-02 (AI) | the whole sheet | an exception, or what the work rests on, can be anywhere |

**Any other rule looks at the whole sheet.** A test names each check function and each AI-judged rule of the demo playbook without an entry. For the AI-judged rules an entry also holds a fingerprint of the rule's words: if a firm changes them, the rule looks at the whole sheet again, and for the demo playbook a test asks for a new decision. The same if the model found its evidence in another part of the sheet than the rule's own.

## What the page gets

The API compares and sends `newVersion` in the junior's own `CheckView` ([work-and-checks.md](api/work-and-checks.md)): finding ids with their cells in the new version. Nothing of the older sheet, no rule, and nothing about what is held back (M6.7). There is no new table; once the retention job has cleared the older text, no mark stays. The page draws them only if the answer is about the version it shows, and takes in the new sheet and its marks in one step.

**A known limit:** which change makes a mark go can hint at what the problem is about. The junior sees that only after changing the sheet.
