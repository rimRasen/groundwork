# Known issues (M9.3)

Found in the walkthrough of 25 December 2026 and not fixed, because each needs a decision or more than a small change. Ranked by how much it hurts the person using it.

| # | Hurts | Who | Problem | Proposal |
|---|---|---|---|---|
| 1 | a lot | everyone | Nobody can change their password. The admin types the first one and so keeps knowing it: they could sign in as a junior and read drafts, conversations and live numbers, which the app promises only the junior sees. A forgotten password means a new account | A page to change your own password, asked for at the first sign-in; later a way for an admin to start a reset without learning the new one |
| 2 | a lot | manager, junior | Nothing shows that something waits. A manager finds a junior's question only by opening that junior's page or report, although it can hold a report back for 10 working days. A junior finds a shared report or the answer to a dispute only by looking | One quiet line on the page people open first: "A question about a number waits for your answer", "A report was shared with you", "An admin has answered". It names no mistake, so it doesn't break the rule against alerts. Check that with the owner |
| 3 | a lot | junior | "Upload a workpaper" asks for "the firm's workpaper template", and there is nowhere to get it | A link to an empty template in that dialog |
| 4 | some | junior, manager | A report can list a skill under "Strengths" that is labelled "Developing or Needs work", because its rate clearly fell | Call the part "Strengths and clear progress", or split it in two |
| 5 | some | junior | After the worked example the conversation moves to the end of the list while the junior reads it, and the numbers then run 2, 3, 1. "1 open" is shown although three places still need a change | Keep the order while the page is open; count what still needs a change |
| 6 | some | junior | After a reload, a fixed conversation is called "Problem 1" instead of its place | Keep the place with the conversation (the API knows it from the earlier check) |
| 7 | some | everyone | Much to read before the first number. The team page has five paragraphs above its table; on a phone "What my manager sees" is many screens long; the mentor panel repeats "Short on time" and "I think this is wrong" under every folded conversation and says up to three times that part of a check failed | Fold the explanations to one line with "How to read this"; in the panel show the two links only in the unfolded conversation (screens.md now asks for them everywhere, so this changes a decision) |
| 8 | some | junior | A draft that was started by mistake can't be deleted. It stays in the list until it is closed after 90 days without a change | "Delete this draft", only before the first check |
| 9 | a little | junior | "Did Groundwork miss something?" stands between the work and the result of the check, so on a phone the result is easy to miss | Put it below the result |
| 10 | a little | junior | Three exercises are called "Trade payables: lead schedule", two "Inventory: lead schedule" and two "Inventory count attendance" | A number or a subtitle per exercise |
| 11 | a little | junior | A submitted email says "It can't be changed any more" and "There is 1 thing to look at again" | "1 place was still marked when you submitted it" |
| 12 | a little | junior | The number at a mark in the subject line is cut off at the top | Room above the line in that box |
| 13 | a little | junior | A new version with another workpaper reference (E-1 replaced by C-2) is accepted without a word | Say so, and ask |
| 14 | a little | admin | On a phone, the tables "People" and "Rule health" scroll sideways, and their buttons are out of sight with nothing that says so | Cards instead of a table on a narrow screen |
| 15 | a little | junior | The first button to go on is called "Another hint", although there was no hint yet | "Give me a hint" for the first one |
| 16 | a little | junior | "My work" has no search or filter; a junior of the simulated firm has 98 to 150 rows | Filter by state and engagement |

Not a bug, but good to know: with saved AI answers most free texts end with "Part of the check didn't work". With a live key that shows only when the model really fails.
