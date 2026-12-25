# Is the playbook realistic?

Part of [practice.md](../practice.md). Compares the 26 rules in `data/firm/playbook.yaml` and the two standards with published requirements.

**Short answer.** The workpaper rules are realistic: 13 of 14 rest on a standard or on professional guidance at least in part. The email rules are mostly house style. That is normal for a firm, but they shouldn't be presented as professional requirements. What the playbook lacks is more important than what it has: nothing asks whether the *evidence* is good enough.

**Verdicts.** Supported: a standard or professional body asks for it. Partly: the principle is there, the exact form is the firm's. House: fine, but no standard found. Doubtful: evidence or logic speaks against the rule as written.

## Workpaper rules

| Rule | Verdict | Why |
|---|---|---|
| WP-REF-01 header | Supported | ACCA lists client, period, subject, file reference |
| WP-REF-02 objective | Supported | ACCA: a clear objective, usually as an assertion. AS 1215.04: purpose |
| WP-REF-03 source per line | Partly | AS 1215.04 asks for the source. ISA 230.9(a) asks for more: which *items* were tested. "Purchase ledger p.1 and supplier statements" passes our rule and still doesn't say which statements |
| WP-REF-04 references exist | Supported in principle | ICAEW and ISA 230 (A11) rely on cross-references; one that leads nowhere defeats them |
| WP-SIGN-01 preparer, date | Supported | ISA 230.9(b), AS 1215.06 |
| WP-SIGN-02 reviewer | Supported, one part stricter | Who reviewed and when: ISA 230.9(c). Not reviewing one's own work: CPA Journal. But WPS 2.3 says a paper isn't complete until reviewed, while ISA 230 A13 says not every paper needs evidence of review. A house choice |
| WP-TICK-01 legend | Partly | Textbook glossary: marks must be explained in a legend. The standards never mention tick marks |
| WP-TICK-02 procedures | Supported | ICAEW names "I checked this" and "done" as phrases that tell a reviewer nothing |
| WP-ACC-01, -02 totals, cross-foot | Partly | No standard says "foot". It follows from accuracy and from records reconciling (AS 1215.05) |
| WP-ACC-03 agrees to trial balance | **Doubtful as written** | See below |
| WP-CONC-01 conclusion | Partly | AS 1215.04 and ACCA expect one. ISA 230 A2 needs it where it isn't clear from the work. "On every paper" is a common house choice |
| WP-CONC-02 answers objective | Supported | ACCA: conclusions match the results. ICAEW lists vague endings as a weakness |
| WP-CONC-03 exceptions | Supported | AS 2310.20 (exceptions must be evaluated), ISA 230.11 (contradictions must be addressed) |

**WP-ACC-03 compares the wrong column.** *(Our reasoning; no source states it this directly.)* The trial balance is the client's record, so the **per-client** total should agree to it (AS 1215.05: accounting records reconcile to the statements). The per-audit total differs whenever the audit finds something. Two effects:
- A sheet whose client column doesn't agree to the trial balance is never flagged.
- A difference that is found *and explained* must still be called "unreconciled" (XW02, XW06). Once explained, it is a misstatement or a reconciling item.

**Proposed wording, WPS 3.4:** "The `Total` of the per-client column agrees to the trial balance (B-1). If it doesn't, the difference is shown and explained. The difference between the per-client and per-audit totals is the audit difference; it is explained in the conclusion (6.3)." This changes the template, the check and the labelled set, so it needs a decision.

**Rounding.** No standard was found that sets a tolerance. The 0.5 in the checks is a house choice. Proposed sentence for WPS 5.1: "Rounding differences of up to €0.50 are not exceptions."

## Email rules

| Rule | Verdict | Why |
|---|---|---|
| COMM-STR-01 engagement code | House | Useful for filing. No source found |
| COMM-STR-02 what and by when | House, sensible | The Journal of Accountancy advises first-year staff to bundle and clarify requests; it doesn't ask for dates |
| COMM-STR-03 main point first | House | Common writing advice; no professional source found |
| COMM-STR-04 attachment | House | Common sense |
| COMM-STR-05 signature | House | Some countries require company details in emails. Not checked |
| COMM-DIS-01 draft disclaimer | Partly | The danger is real: in an interview study, an audit partner described a draft that a client filed publicly by mistake. The *word for word* part is house style |
| COMM-DIS-02 no assurance | Supported in principle | AS 3110.01: no report before there is enough evidence. An informal "all fine" anticipates it |
| COMM-CONF-01 notice in the footer | **Doubtful as a "major" rule** | See below |
| COMM-CONF-02 other clients | Supported | IESBA R114.1 and R114.2: no disclosure, be alert to accidental disclosure, even if the information has become public |
| COMM-CONF-03 internal material | Partly; severity doubtful | Reasonable. But "per C-2" confuses a client, while naming another client breaks the ethics code. Both are "critical" today |
| COMM-TONE-01 courteous | House | Only a general duty of professional behaviour exists (IESBA 115) |
| COMM-TONE-02 no informal language | House | "FYI" and "asap" are ordinary in many offices |

**The footer rule.** A legal news article summarising the press says such notices are widely thought unenforceable, because one side can't impose a duty on the other, and that courts have hardly tested them. This is weak evidence, but no evidence was found that they protect anyone. The notice is also something an email system adds by itself. **Proposal:** severity `minor`, and say in CCS 4.1: "The email system normally adds this notice. It doesn't replace checking the recipient."

**Severity.** Proposal: `critical` only for COMM-CONF-02, COMM-DIS-02, WP-SIGN-02, WP-CONC-01 and WP-CONC-03. COMM-CONF-03 and COMM-DIS-01 become `major`: serious, but usually repairable. *(Judgment.)*

## What is missing, most important first

| # | Expectation | Source |
|---|---|---|
| 1 | Which items were tested, how they were chosen, out of what | ISA 230.9(a) and A12; AS 1215.10 |
| 2 | The conclusion covers only what was tested. Results of hand-picked items can't be extended to the rest | AS 1105 (selecting items) |
| 3 | Reports from the client are tested for accuracy and completeness before relying on them | AS 1105.10; a recurring finding in PCAOB inspections |
| 4 | The test can answer the question. Completeness is tested from outside documents *towards* the ledger | ACCA monitoring review on completeness |
| 5 | Evidence that contradicts the conclusion is recorded | ISA 230.11; AS 1215.08 |
| 6 | The right recipient, and the right file attached | IESBA R114.1(a). Misdirected email is among the main human-error breaches in UK data (secondary source) |
| 7 | No client data in AI tools the firm hasn't approved | ICAEW 2026 |
| 8 | Papers prepared by the client are marked as such | ACCA |

## Proposed new rules, ready to discuss

**WP-EVID-01 · Items tested can be found again** (skill `wp.referencing`, major, AI-judged)
- *Statement:* The workpaper says which items were tested, how they were chosen and out of how many.
- *Criterion:* Where only part of a balance was tested, the sheet names the items or a way to find them (numbers, dates, a threshold), the reason for choosing them, and the size of the whole. "A sample" or "five invoices" alone violates the rule.
- *Good:* "All 9 invoices above €5,000 out of 212 in the December ledger (numbers in the source column)." *Bad:* "Checked a sample of invoices."
- *Question:* "Could a colleague pull out the same items tomorrow?"

**WP-CONC-04 · The conclusion goes no further than the work** (skill `wp.conclusions`, critical, AI-judged)
- *Statement:* The conclusion covers only the amount and the assertion that the work supports, and says what covers the rest.
- *Good:* "The four confirmed balances (€116,400 of €148,000) exist. The remaining €31,600 is covered in D-2." *Bad:* "Four customers replied. Trade receivables of €148,000 exist."
- *Question:* "Which part of this amount did somebody actually look at?"

**WP-EVID-02 · Client reports are tested before they are used** (skill `wp.referencing`, major, AI-judged)
- *Statement:* When a figure comes from a report the client produced, the sheet says how its accuracy and completeness were tested, or where that was done.
- *Question:* "How do you know that nothing is missing from this report?"

They need AI judgement, so they start unscored (D-019) and need labelled examples.

## Where sources disagree
AS 1215.04 expects every document to show its conclusion; ISA 230 only where it isn't evident. ACCA describes a sign-off on each paper, while ISA 230 and the CPA Journal say that isn't required.

Sources, links and how much of each was read: [sources.md](sources.md#1-the-playbook).
