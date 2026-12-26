# One reader for both firms (M17.2)

Part of [What doesn't fit the second firm](../second-firm.md): the proposal, what was built, and what remains hard.

**Built** (`packages/core/src/work/sheet`, `readSheet`), and since M17.5 every upload in another layout goes through it ([sheets.md](../../design/sheets.md)). The sketch below is what we started from; what is different is listed under "As built".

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
- **"Two sheets that fit"** isn't part of it: it reads one sheet. The upload asks which one (`api/work/sheet-reading.ts`, M17.5).

**Where a changed sheet reads differently.** A text typed directly under our "Conclusion", or right after it, becomes part of the conclusion, as today. And with only the label columns of the second firm swapped, the sheet itself says "W/P: Brindlecove Outfitters"; the reader still asks about other parts there.

*Theirs:* "W/P" in F2 with its value in G2, "Total" in column B, the result to the right. TQ07 and TQ08 read the same as their originals; TQ09 has no purpose; TQ10 asks.

**What remains hard**

- **Missing or deleted?** If an absent part switches its rules off, deleting the row "Result" removes a critical finding. So the firm says which parts always have to be there (`required`, M17.5).
- **A rule can need two parts.** TW-RES-02 compares the result with the purpose. Its location names only the first, so without a purpose the model has to say that the rule doesn't apply (`applies_when.judged`). A list of its parts in each rule would be exact, but changes the format of the playbook.
- **Where does a blank value belong?** For our blank conclusion the mark is below the label, for theirs beside it. As built: below, if the label stands alone.
- **Sign and dates can't be read off a sheet.** 01/08/2027 is right both ways.
- **Numbers as references.** Typed into Excel, 2100.10 is the number 2100.1.
- **Which column does the ledger's amount belong to?** Per audit with us, per client with them. The row has to be read by column, not by position.
- **Headers that say the wrong thing.** If a person mixes up the two headers, the sheet reads well and is wrong. Only the checks can notice.
- **Not read yet, only reported as unused:** a label and its value in one cell ("Client: Foo Ltd"). A header in two rows and values under a row of labels lead to questions every time, because no word of the firm can answer them. A person's answer can (M17.5).
