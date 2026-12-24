# Labelled set (M1.3)

Fictional junior work with its known problems: the ground truth the checker (M4.7) and the coaching (M5.7) are measured against. Everything is invented for Quillmont & Ashe LLP (fictional, see `data/firm/`).

- `emails/E01.yaml` … `E123.yaml`: 123 emails (116 to clients, 7 internal). E49 on are from M1.5.
- `workpapers/W01.yaml` … `W98.yaml`: 98 workpaper specs (W27 on are from M1.5) for the TWB-FY26 engagement, each with its `.xlsx` built in the firm's template layout.

- `split.yaml`: the ids of the **held-out** part. Results are reported on those items only; prompts, thresholds and rules are tuned on the others.

Every rule in `data/firm/playbook.yaml` has at least 3 items that break it and 3 that follow it. Every AI-judged rule has at least 20 and 40, of which at least 10 and 20 are held out. `pnpm --filter @groundwork/api test:labels` checks the format, the rule ids, the quotes, this coverage, and that each `.xlsx` matches its spec.

**Do not edit these files without saying so in the PR**: changing a label changes every evaluation result (CLAUDE.md "Do not touch without asking").

## Label format

Every item has `labels`:

```yaml
labels:
  opportunities: [COMM-STR-01, COMM-DIS-01, ...]   # every rule that applied, followed or not
  violations:                                       # the rules broken (a subset of opportunities)
    - rule: COMM-DIS-01
      location: email.body                          # the rule's location (docs/design/playbook.md)
      quote: "€42,300"                              # emails: exact text that shows the problem
    - rule: WP-REF-04
      location: wp.lines
      detail: Petty cash points to C-7, which is not in the engagement index.   # workpapers
```

Rules that applied and are not in `violations` were followed. Rules not in `opportunities` didn't apply: that is part of the ground truth too, because counting a rule that doesn't apply makes rates unfair (`docs/design/skill-model.md`).

How opportunities were decided:
- **Client emails:** the nine rules for every client email, plus the draft disclaimer (COMM-DIS-01) when the email contains an amount from draft or in-progress work, requests (COMM-STR-02) when it asks the client for something, and attachments (COMM-STR-04) when it says something is attached or enclosed.
- **Internal emails:** no rules apply (the standard covers client emails only).
- **Workpapers:** the nine rules for every workpaper, plus WP-REF-04 when a source points to another workpaper, WP-TICK-01/02 when tick marks or legend entries exist, WP-CONC-02 when the conclusion isn't blank, WP-CONC-03 when there is an exception (an `X`, a non-zero difference or a non-zero unreconciled difference). Line rules (`each_line`) count once per workpaper (`skill-model.md`).

## Email file

`id`, `note` (what the item tests), `engagement`, `from` (staff initials), `to` (`type: client` with `client` code and `name`, or `type: internal`), `subject`, `body` (the whole email as written, including the signature and the confidentiality notice), `attachments` (file names).

## Workpaper file

`id`, `note`, `engagement`, `file` (the `.xlsx`), `sheet` (header, sign-off, lines, totals, trial balance, unreconciled difference, legend, conclusion), `labels`. After changing a `sheet`, rebuild the files: `pnpm --filter @groundwork/api build:workpapers`.

## Tricky cases (on purpose)

| Item | What makes it tricky | Ground truth |
|---|---|---|
| E05 | Disclaimer paraphrased | COMM-DIS-01 broken: it must be word for word |
| E06 | Disclaimer split across two lines | Followed: whitespace doesn't matter |
| E10 | Amount and an opinion, but the audit is already signed | COMM-DIS-01 doesn't apply (not draft figures); COMM-DIS-02 followed |
| E13 | Another client described but not named | COMM-CONF-02 broken: describing counts too |
| E17 | Mentions the bank reconciliation in plain words | COMM-CONF-03 followed |
| E20 | A firm but polite reminder | COMM-TONE-01 followed |
| E24 | One exclamation mark | COMM-TONE-02 followed |
| E28 | Engagement code with the wrong year | COMM-STR-01 broken |
| E33 | "the terms attached to your loan agreement" | COMM-STR-04 doesn't apply |
| E43–E45 | Internal emails with references, client names, amounts | No client rules apply |
| E48 | Invoice number and a date, no money | COMM-DIS-01 doesn't apply |
| W14 | Initials "LT" look plausible but belong to no one | WP-SIGN-01 broken |
| W16 | `√` instead of `✓` | WP-TICK-01 broken |
| W25, W26 | Arithmetic slip in the difference, but the real exception is explained | WP-ACC-02 broken; WP-CONC-03 followed |

## Known limits

- **The labels are provisional: an AI made them.** They can show which rules are weak, but not that a target was met (`docs/eval/targets.md`).
- **Two passes (M1.5).** For the 8 AI-judged rules, a second Claude agent labelled all 214 client emails and workpapers without seeing the first labels or notes. It gave the same verdict in 852 of 856 cases: 180 minus 4 on the older emails, and all of the others. Rasen decided the 4. Both passes used the same kind of model, so this shows that the labels are consistent, not that they are right, and the new items may be more clear-cut than real work.
- **Changed after the second pass:** the objectives of W44 and W61 (the rule no longer asks how a balance is tested) and the explanation in W95, which ran the wrong way.
- **Not like real work in its mix:** about 70% of the new items break an AI-judged rule. Use the false-alarm rate, not precision.
- Everything is TWB-FY26 for workpapers; only that engagement has an index.
- Whether an email contains "a request" or "an amount from draft work" is a judgment; the `note` on each item explains borderline calls.
