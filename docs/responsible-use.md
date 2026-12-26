# Responsible-use notes

What Groundwork does with people's data, who decides, what is kept, and how that compares with EU law. Written from the code, December 2026.

- What a junior would be told: [notice.md](responsible-use/notice.md)
- The code or test behind each claim: [proof.md](responsible-use/proof.md)

**Groundwork is a personal project with a fictional firm and invented people.** This page says what would matter if a real firm used it. **It isn't legal advice**, and no lawyer has read it.

## In short

- No model writes anything for a manager. But one judges some rules, which count in the numbers once they are scored.
- The manager side would, in my reading, be **high-risk AI** in the EU. The coaching alone probably not.
- **It isn't ready for real people.** The biggest gap: nothing records what an admin opens.

## Who sees what

| | Junior | Their manager | Admin |
|---|---|---|---|
| Drafts, findings, conversations, hints, "short on time" | yes | no | only the text and places of a disputed finding or a reported missed problem, without the name. A signature can show it |
| Submitted work the junior shares | yes | yes, until sharing ends | as above |
| Monthly checks and problems per skill | yes | yes, for finished months | no |
| Readiness report | once shared | yes, drafts too | no |
| Who opened the page or a report | yes | no | no |
| Practice on AI drafts and its numbers | yes | no | no |
| Which admin set a new first password for them, and when (everybody sees this about their own account) | yes | no | no |

Limits of this table:
- Whoever runs the server and its database can read everything.
- People choose their own password at the first sign-in (D-031), and an admin doesn't know it. But an admin can set a new first password and sign in with it as that person. The person's own password then no longer works, and at their next sign-in Groundwork tells them which admin did it and when (D-032). It doesn't tell them what was opened.
- Managers see counts, never which mistake. Below 5 checks they get only the number of checks, and no total from which the rest follows. A label or a corrected month can still hint at it.

## What the AI sees

The provider is Google's Gemini API. Text leaves the server only with `LLM_MODE=live`, which isn't the default. Then the app tells the junior beside the buttons and the reply box. Three things send it:

| When | What is sent |
|---|---|
| **Every check and every submit**, once for each AI-judged rule that may apply and sometimes a second time | The rule, and **the whole work**. Email: recipient's name, subject, attachment names, body with signature. Workpaper: client, all lines and amounts, initials, dates, conclusion |
| **The junior types to the mentor** | The rule, the marked words, up to ten earlier messages, the new message. Often a second call with the drafted reply, to check it for leaks of the fix |
| **An admin adds a made-up example** for an AI-judged rule | The rule and the example |

Not added by us: account name, email address, firm, skill numbers. They can still be in the text. Never sent: dispute reasons, notes about missed problems, report comments, questions about numbers, practice reviews. Buttons ("Another hint") use fixed sentences and send nothing.

**Free or paid** ([Google's terms](https://aistudio.google.com/docs/terms), effective 23 March 2026):
- *Free:* Google uses the text to improve its products, people may read it, and confidential or personal information isn't allowed. For users in the EEA, Switzerland and the UK, the terms apply the paid rules on data to the free service too. Still never real work: see the last point.
- *Paid:* not used to improve products, and covered by a data processing addendum. Prompts and answers are [kept for 55 days](https://aistudio.google.com/docs/usage-policies) to detect misuse.
- *In the EEA, Switzerland and the UK* an app may be offered to users only on the paid service. The app doesn't know which kind its key belongs to.

## Who decides

| Decision | Who |
|---|---|
| Whether work follows a rule | Code or the model. The junior can dispute it once per conversation; an admin's decision is final |
| Whether to change the work | The junior. The mentor never edits it, and submitting with open problems is possible |
| Which label or list a skill gets | Fixed rules in code, from counts. Nobody can edit them, only comment, ask or dispute |
| Making, sharing and closing a report | A manager, after the junior says "I'm done" or 7 days. An unanswered question holds it back for up to 10 working days |
| Hiring, keeping, promoting | People, outside Groundwork. A report has no score and no recommendation, and says so |

The system sends no alerts about a junior, ranks nobody, and has no feature that infers mood or character.

## What is kept, and for how long

| What | How long |
|---|---|
| Text of work, quotes, conversations, dispute reasons, notes | Closed after 90 days without activity, cleared 90 days later: **about 180 days after the last activity**. The junior can delete a draft only until its first check, and can't close work earlier |
| Results per rule, skill events, months, reports with comments, questions, view log, password resets | Until the account is deleted. **No other limit** |
| Sign-in sessions, with browser and, behind a proxy, IP address | Valid for 7 days, renewed by use. An expired row can stay until the account is deleted |
| Made-up examples | No limit |
| Server log | Ids, rule names and error reasons, meant to hold no work text. The app sets no limit |
| Backups, Google's logs | Outside the app |

**Logged for the junior:** each time a manager opens their page or a report, and each time an admin sets a new first password for them. Not logged: the team page, lists, printed copies, and **anything an admin opens**. Not recorded: **which model** made a judgment.

Deleting an account deletes everything of that person, final reports included. Where they acted on others' things, only the name goes.

## EU AI Act

[Regulation 2024/1689](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng), changed by [Regulation 2026/1744](https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng).

Annex III point 4(b) lists AI meant "to monitor and evaluate the performance and behaviour of persons" in work relationships, and AI for decisions on promotion or termination. Article 6(3) exempts some systems, such as those for a preparatory task, but **never one that profiles people**. Profiling (Article 3(52), GDPR Article 4(4)) includes evaluating performance at work by automated means.

**My reading:**

| Part | High-risk? | Why |
|---|---|---|
| Monthly numbers, team page | Very likely | They evaluate a person's work for the employer |
| Readiness report | Very likely | The same, for a decision about a job. Being "only preparatory" or leaving out a recommendation doesn't help, because it is profiling |
| Coaching only the junior sees | Probably not | [Draft guidelines](https://digital-strategy.ec.europa.eu/en/library/draft-commission-guidelines-classification-high-risk-ai-systems) of the Commission (May 2026, point 278) leave out support that flags issues only to the worker. Here the same checks also feed the manager's numbers, so this holds only without the manager side |

*Uncertain:* the draft isn't binding. Plain code may not be "AI" at all, but the numbers mix both kinds. There is no switch for the manager side: without an assigned manager nobody reads the months, but they are still calculated.

**Dates.** The high-risk duties for Annex III apply from **2 December 2027**, moved from 2 August 2026 (Article 113). Already in force: AI literacy (Article 4) and telling people that they talk to an AI (Article 50(1)). The mentor labels replies written by AI. A finding that a model made isn't labelled where the junior works, only on the rule's page.

| Duty | Today |
|---|---|
| Human oversight (14, 26(2)) | Partly: disputes, questions, comments. No trained, named person |
| Records (12, 19, 26(6): at least 6 months) | Partly: results are kept, but not the model, and the text goes after about 180 days |
| Tell workers and their representatives first (26(7), 26(11)) | A draft notice only |
| Explain a decision (86) | Partly: each number has its counts, but older ones can't be traced to a text |
| Risk management, documentation, tested accuracy, registration (9 to 17, 43, 49) | Mostly missing |

## GDPR

[Regulation 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng). Changes to it are proposed; I found none adopted.

**Article 22 and the report.** It covers decisions "based solely on automated processing" with legal or similarly serious effects. In my reading it doesn't apply while a manager really weighs the report. But the Court of Justice ([C-634/21](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62021CJ0634)) found that a credit score is itself such a decision when someone who decides "draws strongly" on it, and the [authorities' guidelines](https://ec.europa.eu/newsroom/article29/items/612053/en) want human involvement to be meaningful. **A manager who just follows the report could bring it under Article 22.**

| Article | In the design | Missing |
|---|---|---|
| 5 Principles | Text is cleared; managers get counts and shared work | A time limit for numbers and reports |
| 6 Legal basis | – | The firm must choose one. Consent is weak between employer and employee (recital 43) |
| 13 Information | Explanations on the pages, also where the text goes | Showing the whole notice before first use |
| 15 to 17, 20 Access, correction, deletion, portability | Own pages, disputes, deletion by an admin | An export; a way to ask |
| 28, 44 onwards Provider | – | Agreement, transfers outside the EEA |
| 35 Impact assessment | – | Very likely required |
| 88 Work | – | National law, works councils (not checked) |

## What a firm would still have to do

1. Use the paid service, sign the provider's data processing terms, and check transfers. Check that client contracts allow it.
2. Show juniors the whole notice before first use. The app names only the provider.
3. Log what admins open.
4. Do an impact assessment, choose a legal basis, and involve employee representatives.
5. Set limits for numbers, reports, sessions and logs. Build an export.
6. Record which model judged what, and measure its errors, also between groups (such as second-language writers).
7. Name and train the people who decide. A report must never be the only basis.
8. Before December 2027: the AI Act's high-risk duties, or run it without the manager side.
9. The [hosting list](qa/security-checklist.md#what-matters-where) of the security review.
