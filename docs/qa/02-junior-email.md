# 2 · Junior: an email

Sign in as `lena@quillmont.example`. About 10 minutes.

**The text** (three problems; with saved answers the AI part of its check doesn't work): engagement TWB-FY26, name Ben Clarke, subject `Bank statements`, message:

> Dear Ben,
>
> Thx for your help. Northgate Logistics sent theirs last week.
>
> Could you send the December 2026 statements for the savings account by Friday 15 January?
>
> *(signature and confidentiality notice as in `data/labelled/emails/E26.yaml`)*

| | Do | Expected |
|---|---|---|
| 0 | With a live AI service only: look above "Check my work" | "When you check or submit this, an AI service of Google reads the whole text, with the names and amounts in it." With saved answers the line isn't there, because no text leaves the computer |
| 1 | "Write an email", "Start writing", then "Delete this draft" | It says that nobody can bring it back. "My work" doesn't have it any more |
| 1b | "Write an email", choose the engagement, fill it in | "Saved" by itself. A reload keeps everything |
| 2 | "Mark places", choose the sentence about Northgate, "Check with my mark" | Marks in the text with numbers, "3 open" in the mentor panel, never what is wrong. What you spotted is compared only after a complete check |
| 3 | Choose a mark. At phone width: then "Go to conversation 3" at the top | Its conversation is open and in sight |
| 4 | Change "Thx" to "Thank you" | The mark goes away. "You changed this place. Check again to see if it works now." |
| 5 | "Submit" | The dialog says how many places are still marked, and that you can't change it afterwards. "Cancel" |
| 6 | Correct the rest, "Check my work" | "Fixed" at each conversation, still named after its place, also after a reload. "0 open". "Delete this draft" is gone since the first check |
| 7 | "Submit" twice | "Submitted … It can't be changed any more." How many places were still marked is said in the past tense. Help can still be read |
| 8 | "Share as an example" | It shows what the manager will see before anything is shared, and says that an admin reads the text if the manager reports a missed problem |
| 9 | "Playbook", open "No other clients named", "Read the section" | Requirement, "Why it matters", skill, severity, source and the section's text. No example, no question, nothing about how it is checked, and one sentence about the mentor |

For a complete check, copy the whole of `data/labelled/emails/E19.yaml` (with the empty last line): step 2 then says "You spotted 1 of 2.", and one place is marked "Not sure".

**Run on 25 December 2026:** passes. Steps 3 and 5 failed at first (nothing led to the conversation on a phone, the dialog was silent) and were fixed. Step 0 was looked at without a real AI service: the browser was told that one is set up, and nothing was sent. A draft couldn't be deleted, and a fixed conversation was called "Problem 1" after a reload; both fixed. Fixed later: the result of the check now stands before "Did Groundwork miss something?", submitted work speaks in the past tense, and the number at a mark in the subject isn't cut off. Step 9 came later (D-036): run on 26 December 2026 by an automated test, and looked at in the browser at both widths.
