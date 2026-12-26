# 1 · Admin setup

Sign in as `priya@quillmont.example`. About 5 minutes.

| | Do | Expected |
|---|---|---|
| 1 | Sign in | "People": everyone with role and manager, and that you see nobody's skills, and work only under “Disputes” or “Missed problems” |
| 2 | "Add a person". Name Tess Moreau, email `tess@quillmont`, role Junior, a password of 12 characters, "Add" | The email field says what is wrong and has the focus. What you typed is still there |
| 3 | Correct it to `tess@quillmont.example`, "Add" | "Tess Moreau was added." and a row with "Nobody yet" |
| 4 | "Assign" in that row, choose Maya Okafor | It says what a manager will see, then "Maya Okafor now manages Tess Moreau." |
| 5 | "Playbook", open "No informal language", "Edit", change the title, save | "Saved as version 2.", with the change in the list of versions |
| 6 | Switch the rule off and on again | One sentence each time about what it means for new work |
| 7 | "Playbook", "See how each rule does" | Counts per rule, or "Fewer than 5 juniors" instead of a number |
| 8 | In another window sign in as Tess with that password | "Choose your own password", with the reason, and no navigation. Any other address leads back here |
| 9 | Enter a wrong "Password from your admin"; a new one under 12 characters; two that differ; the same as before | A sentence at the right field each time, or the browser's own for a short one |
| 10 | Choose a password | "My work" is empty and says how to start. The address `/people` leads back to "My work" |
| 11 | As Priya: "Set a new first password" in Tess's row | It says that the old one stops working, that Tess is signed out everywhere and must choose again. Your own row doesn't have it |
| 12 | In Tess's window go to another page, then sign in with the old and with the new password | "Your session has ended." The old one is refused, the new one leads to "Choose your own password" |
| 13 | "Change password" at the top | "Your password was changed. You are signed out everywhere else." |

**Run on 25 December 2026:** all as expected. Steps 8 to 13 are new since own passwords (D-031) and were run on the merged code. The first page asked for the "Current password"; it now says "Password from your admin". At phone width the buttons in "People" were off to the right; now each person is a card there, and so is each rule in step 7 (`narrow-tables.spec.ts`).
