# Known issues (M9.3)

Found in the walkthrough of 25 December 2026 and not fixed, because each needs a decision or more than a small change. Ranked by how much it hurts the person using it. The numbers stay with their problems. Solved since: 1 (own passwords, D-031), 4 (labels in reports, D-033), the part of 7 about explanations, and 2, 3, 5, 6, 8 to 17 (list in the [README](README.md)).

| # | Hurts | Who | Problem | Proposal |
|---|---|---|---|---|
| 7 | some | everyone | The mentor panel repeats "Short on time" and "I think this is wrong" under every folded conversation, and says up to three times that part of a check failed. (The explanations before the first number are folded now) | Show the two links only in the unfolded conversation. screens.md asks for them everywhere, so this changes a decision |
| 19 | some | junior | Juniors have no page with the firm's rules; managers and admins do. The API leaves out only the guiding questions for juniors (`withoutQuestions` in `apps/api/src/playbook/playbook.ts`). `GET /playbook` and `GET /playbook/rules/:id` still send `examples.good`, which is the worked example that the mentor shows as the last hint (`shownExample` in `apps/api/src/mentor/example.ts`), and how the rule is checked. No page shows a junior any of it, but the answer can be read outside of the app | Decide what a junior may look up. Then leave the examples and the check out of the API's answer for juniors, and give them a page with the requirement and the section |
| 18 | a little | junior | The line "Your question about a number has an answer" stays for a week, also after the junior read the answer. Nothing stores that they did | Store when it was read; needs a migration |

Not a bug, but good to know: with saved AI answers most free texts end with "Part of the check didn't work". With a live key that shows only when the model really fails.
