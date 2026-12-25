# What do juniors get wrong, and do we cover it?

Part of [practice.md](../practice.md).

**Short answer.** No published list of first-year mistakes with frequencies was found. What exists points the same way: the costly problems are about evidence and judgment, and juniors are weakest there. Our rules and exercises are mostly about form, where junior staff are already comparatively good.

## What the sources say

| Finding | Source | Strength |
|---|---|---|
| Staff auditors found more *mechanical* errors than seniors, and fewer *conceptual* ones. A pair of one staff member and one senior beat two of the same rank | Harding and Trotman 1999, experiment | Moderate: old, abstract only |
| Reviewers rarely find more than half of the errors planted in workpapers | Gold and others 2010, summing up earlier studies | Moderate, second-hand |
| UK file reviews: weaknesses "not substantially changed": risk assessment, fraud, estimates, experts, analytical procedures, sampling. Revenue, stock and contract balances often decide a poor grade | ICAEW 2026 | Strong for UK firms outside the largest public audits |
| US inspections, 2024: 39% of audits reviewed had a serious deficiency (46% in 2023). For inventory: no test that the client's listing is complete and accurate, no test of old stock, no test of movements after an early count | PCAOB, March 2025 | Strong, but files are partly picked for risk |
| Completeness tested in the wrong direction, for example from the ledger instead of from delivery notes | ACCA monitoring | Good: a regulator's summary, no counts |
| Among the root causes firms name: lack of training, lack of guidance by seniors, inexperienced staff | ACCA, June 2025 | Moderate: firms' own explanations |
| Disclosure checklists too often filled in, wrongly tailored, by inexperienced staff | ICAEW 2026 | Moderate |
| Vague words, work done but not recorded, client papers filed without comment | ICAEW 2025 | Moderate: experts' experience |

**Read this with care.** Inspections judge whole audits and mostly the partner's decisions. They don't say who made an error. That juniors cause these findings is an inference.

## Do our rules cover it?

| Problem | Covered? |
|---|---|
| Vague wording, missing conclusion, unexplained exception | Yes: WP-TICK-02, WP-CONC-01 to 03 |
| Missing source, broken reference, sums, sign-offs | Yes: 7 rules, all checked by code |
| Which items were tested, and why those | **No** |
| Conclusion wider than the work | **No** |
| Client's report trusted without a test | **No** |
| Test in the wrong direction | **No** |
| Email to the wrong person, client data in an AI tool | **No** |

18 of the 26 rules are checked by code. That makes them reliable to check, and also means that software could fix them without a junior.

## Are the AI drafts right?

**What AI really gets wrong.** The UK regulator (FRC, 2026) names five kinds of deficient output: invented facts, omissions, distortions, faulty reasoning and inconsistencies. In a vendor's test of closing a company's books, balances were within 1% after the first month and more than 15% off later (press report). In a benchmark, GPT-4 found a single wrong entry in about 74% of cases, but completed the whole task in only about 4% (synthetic data, older models). **No study was found that counts errors in AI-written workpapers or client emails.**

Our 23 planted problems by kind *(our classification)*:

| Kind | Planted | Comment |
|---|---|---|
| Omission | attachment, date, phone number, disclaimer, source, exception | Good |
| Inconsistency | total, swapped digits, amounts that cancel out | Good; XW01 is the best draft of the set |
| Invented | F-3, initials nobody has | Too few. Add a document, a call or a test that never happened |
| Distortion | "may be subject to change", "inform" for "notify" | Plausible as AI rewording, but trivial |
| Faulty reasoning | "fairly stated" (XE07), "everything looks good" (XW08) | Too few, and the most important kind |

**Less plausible for an AI draft:** "FYI" (XE12) and a preparer signing as reviewer (XW04). These are human habits.

### Drafts whose corrected version is questionable
Each draft is a "clean" text with problems planted in it. In these, the clean text itself has a weakness. A junior who spots one of these gets a false alarm for being right.

| Draft | Problem | Proposed change |
|---|---|---|
| **XW06** | Four chosen customers confirmed €116,400; €31,600 was only agreed to the client's own ageing. The clean version still concludes that €148,000 exists. Hand-picked items can't be extended to the rest (AS 1105) | End with: "The four confirmed balances exist, apart from this €600 timing difference. They cover €116,400 of trade receivables of €148,000; the remaining €31,600 was only agreed to D-2." |
| **XW07** | €7,800 of "other suppliers" is agreed only to the purchase ledger, then called complete. Agreeing to the ledger can't show what is missing from it (ACCA) | Add to the conclusion: "For the other suppliers (€7,800), completeness rests on the search in F-2." |
| **XW03** | Looks at invoices up to 12 January only and concludes "complete" | Say why 12 days are enough, or extend the period |
| **XW02** | "Five invoices", not named (ISA 230.9(a)) | Name them in the source column |
| **XW02, XW06** | A difference that is fully explained is labelled "unreconciled" | Follows from WPS 3.4, see [part 1](1-playbook.md) |

XW06 and XW07 matter most. As they stand, they teach the two mistakes that inspectors criticise. The planted problems in XW06 change these same sentences, so their `find` texts and marked words must change too, and the exercise test must run again (not done here).

### Consequences that claim too much
- **XE06**, "inform" instead of "notify": the text says the firm would rely on wording it never agreed to. Given how little such notices do, propose: "The firm uses one notice everywhere, so that nobody has to compare wordings. This one is slightly different, so someone has to."
- **XE03**, "may be subject to change": propose: "The firm uses one agreed sentence. A softer version starts a discussion about what was meant."

### Too easy?
Nobody knows. Reasons to suspect it *(judgment)*:
- 19 of 23 problems break rules that code checks. They can be found by comparing with a list, without understanding the audit.
- One page, at most three problems, and the playbook at hand.
- Nothing requires comparing two documents. Real errors often sit between a sheet and its source.

**What would show it:**
1. **Share found per problem.** If over about 85% find it at the first try, it is too easy to teach much; under about 20%, unclear or unfair. *(Rules of thumb, not from a source.)*
2. **Known groups.** People with audit experience should clearly beat people without. If they don't, the drafts test proofreading.
3. **Script test, possible today.** Run only the code checks: whatever they find needs no judgment. Counted by rule, that is 19 of 23.
4. **Simulated readers** can find ambiguous drafts, but can't measure difficulty for people.
5. **False alarms on clean drafts**, with the reason given. Several people with the same reason means the draft is wrong.

**Proposed new drafts:** (1) a conclusion wider than the sample; (2) a "test" of completeness that starts from the ledger; (3) a confident sentence about a call nobody recorded; (4) a sheet with an extract of its source, where one figure was copied wrongly; (5) a client listing used without a test. All five need the new rules in part 1 first.

## Not found
First-year error rates; a survey of seniors about juniors' mistakes that could be opened; studies of juniors reviewing AI-written workpapers. A survey of what novice auditors do exists ("More than Making Copies", 2023), but refused access.

Sources, links and how much of each was read: [sources.md](sources.md#2-mistakes-and-ai-errors).
