# Known issues (M9.3)

Found in the walkthrough of 25 December 2026 and not fixed, because each needs a decision or more than a small change. Ranked by how much it hurts the person using it. The numbers stay with their problems. Solved since: 1 (own passwords, D-031), and 2, 3, 5, 6, 8, 15 and 17 (list in the [README](README.md)).

| # | Hurts | Who | Problem | Proposal |
|---|---|---|---|---|
| 4 | some | junior, manager | A report can list a skill under "Strengths" that is labelled "Developing or Needs work", and one under "Needs support" labelled "Strong or Developing" ([why](#number-4-in-detail)) | Show the label of the later months at such a statement. The owner decides, because these rules are agreed |
| 7 | some | everyone | Much to read before the first number. The team page has five paragraphs above its table; on a phone "What my manager sees" is many screens long; the mentor panel repeats "Short on time" and "I think this is wrong" under every folded conversation and says up to three times that part of a check failed | Fold the explanations to one line with "How to read this"; in the panel show the two links only in the unfolded conversation (screens.md now asks for them everywhere, so this changes a decision) |
| 9 | a little | junior | "Did Groundwork miss something?" stands between the work and the result of the check, so on a phone the result is easy to miss | Put it below the result |
| 10 | a little | junior | Three exercises are called "Trade payables: lead schedule", two "Inventory: lead schedule" and two "Inventory count attendance" | A number or a subtitle per exercise |
| 11 | a little | junior | A submitted email says "It can't be changed any more" and "There is 1 thing to look at again" | "1 place was still marked when you submitted it" |
| 12 | a little | junior | The number at a mark in the subject line is cut off at the top | Room above the line in that box |
| 13 | a little | junior | A new version with another workpaper reference (E-1 replaced by C-2) is accepted without a word | Say so, and ask |
| 14 | a little | admin | On a phone, the tables "People" and "Rule health" scroll sideways, and their buttons are out of sight with nothing that says so | Cards instead of a table on a narrow screen |
| 16 | a little | junior | "My work" has no search or filter; a junior of the simulated firm has 98 to 150 rows | Filter by state and engagement |
| 18 | a little | junior | The line "Your question about a number has an answer" stays for a week, also after the junior read the answer. Nothing stores that they did | Store when it was read; needs a migration |

### Number 4 in detail

A statement with the reason `change` compares the two halves of the period and uses the label of the **later** half to decide (`readinessOf`). The page then shows the label of the **whole** period, which still holds the months before the change.

| | First half | Second half | Whole period, as shown |
|---|---|---|---|
| Strength | 18 of 40 (45%), Needs work | 6 of 40 (15%), **Strong or Developing** | 24 of 80 (30%), "Developing or Needs work" |
| Needs support | 2 of 60 (3%), Strong | 8 of 20 (40%), **Developing or Needs work** | 10 of 80 (13%), "Strong or Developing" |

Both statements are right, and both labels contradict them. **Proposal:** at a `change` statement show the later months first ("September to November: Strong or Developing"), then the whole period with its months named. Which skills are listed stays the same. Final reports keep what they froze: the label of the later half can be calculated from the counts they hold. "Strengths" could also be called "Strengths and clear progress", but that alone leaves the wrong label.

Not a bug, but good to know: with saved AI answers most free texts end with "Part of the check didn't work". With a live key that shows only when the model really fails.
