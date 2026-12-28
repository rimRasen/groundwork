# Playbook and rule model (contract, D-011, amended by D-022 and D-023)

A playbook is a firm's standards as checkable rules. The checker (M4) runs them, the mentor (M5) teaches them, the skill model (M6) counts them, and admins edit them (M3.4, M8). Everything here is a contract: changing it means a new decision in the private decisions log.

- **File format:** `groundwork-playbook/1`, YAML. Example: `data/firm/playbook.yaml`.
- **Code:** `packages/core/src/playbook/` (`vocabulary.ts` fixed words, `schema.ts` shape, `parse.ts` cross-checks and constants).
- **Validate a file:** `parsePlaybookYaml(text)` throws a `PlaybookError` listing every problem with its path.

## File

| Field | Meaning |
|---|---|
| `format` | always `groundwork-playbook/1` |
| `organization` | the firm's name |
| `documents` | short name → path of each source document (`CCS: data/firm/client-communication-standard.md`) |
| `constants` | named values rules share (exact disclaimer text, client names, patterns). A param written `"$name"` is replaced by the constant. |
| `skills` | `id` (`comm.disclaimers`), `area` (group shown in dashboards), `name`, `description` |
| `rules` | the rules, below |

## Rule

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | `AREA-TOPIC-NN`, for example `COMM-DIS-01`. Never reused for a different requirement. |
| `title` | yes | short name for admin screens |
| `statement` | yes | the requirement in one sentence; shown with the fix at hint level 3, never before (`mentor-policy.md`) |
| `skill` | yes | one skill from `skills` |
| `severity` | yes | `critical` (compliance or confidentiality risk), `major` (the work is wrong), `minor` (presentation) |
| `source` | yes | `{ document, section }`: where the requirement is written; the mentor points here at level 2 and shows the section's text |
| `applies_to` | yes | `email` or `workpaper` |
| `applies_when` | yes | when the rule is an opportunity (below) |
| `check` | yes | how it is checked (below) |
| `location` | yes | where findings point (below) |
| `examples` | yes | `{ good, bad }`: one passing and one failing example, used in prompts, tests and admin screens |
| `questions` | no | one or two guiding questions for hint level 1, written and reviewed by a person and shown word for word (D-023). Each is one sentence that ends with a question mark, at most 160 characters. Without them the mentor skips level 1. Drafts waiting for review: `docs/review/prepared-questions.md` |
| `enabled` | no | default `true`; a switched-off rule is neither checked nor counted |

Unknown fields are errors, so a typo can't pass silently.

### When a rule applies: `applies_when`

An **opportunity** is one time a rule applied, whether the junior got it right or not. Error rates are findings ÷ opportunities, so this decides what is fair.

- `scope`: `item` (default): at most one opportunity per work item per check. `each_line`: one opportunity per line of the workpaper table (for rules about every line, such as "every line has a source").
- `when`: named conditions that must all hold. `[]` means always.

| Condition | Work type | Holds when |
|---|---|---|
| `recipient_is_client` | email | the email goes to a client (not internal) |
| `body_contains_amount` | email | the body contains a monetary amount |
| `audit_report_unsigned` | email | the engagement's audit report has no signing date, or it is after the check (D-022) |
| `body_mentions_attachment` | email | the body says something is attached or enclosed |
| `has_workpaper_references` | workpaper | a source reference points to another workpaper: it has the `ref_pattern` of a `cross_references_exist` rule, for any other rule the form C-2; can't be told, so no opportunity, when the engagement has no workpaper index |
| `has_tick_marks` | workpaper | any tick mark is used |
| `has_legend_entries` | workpaper | the legend has at least one entry |
| `has_conclusion` | workpaper | the conclusion isn't blank |
| `has_exceptions` | workpaper | an `X` tick, a non-zero difference or an unreconciled difference exists |

- `judged` (AI-judged rules only): a sentence the model uses to decide whether the rule applies, on top of `when` (for example "The email asks the client to provide or do something"). If the model says it doesn't apply, there is no opportunity.

### How a rule is checked: `check`

**Deterministic.** `{ type: deterministic, function, params }`. `function` is one of the fixed list in `vocabulary.ts`, each tied to one work type. `params.ts` says which params each function takes. They name parts of a workpaper (`per_audit`), never columns, because firms' sheets differ (D-038); versions stored with our column letters are translated when they are read (`part-names.ts`); a playbook with missing, misspelled or unusable params is refused when it is loaded or edited. Some params name data the checker gets from the engagement rather than from the rule: `recipient_client` (which client the email goes to), `engagement_index` (existing workpaper references), `firm_staff` (staff initials). The condition `audit_report_unsigned` reads the engagement's signing date the same way.

**AI-judged.** `{ type: ai_judged, criterion, hints }`. The model gets the rule's `statement`, `criterion`, `examples`, any `hints`, and the work item, and must return whether the rule is broken plus an exact quote from the work as evidence. The code is `apps/api/src/checker/judge.ts` (M4.4).

- **Conditions first.** The model is asked only when every `when` condition holds. `judged` is then the model's to decide; without it the rule simply applies.
- **Evidence.** The quote must be words the junior wrote; only whitespace may differ. If the quote isn't in the work, the model is asked once more. If the second quote isn't there either, the finding is rejected and the rule counts as **not checked**: nothing is stored, so it can't pass for "followed".
- **Confidence.** The model says high, medium or low, stored as 0.9, 0.6 and 0.3. Below 0.75 the finding is a `question`: the mentor asks instead of asserting. **So is every finding of a rule that isn't `scored` yet**, however sure the model says it is: in the first measurement it said "high" for all 238 verdicts, 19 of them wrong. The bar for asserting is in `docs/eval/targets.md`.
- **Each AI-judged rule gives at most one finding per check**, and no line counts, even with scope `each_line`.
- **When a rule could not be checked** (no answer from the model, or no real quote), the other results are kept and the check ends as `failed`: not every rule was checked. So in a `done` check, an AI-judged rule without a result didn't apply. Running it again asks only about the rules without a result.

### Where findings point: `location`

Email: `email.subject`, `email.body`, `email.signature`, `email.footer`, `email.attachments`.
Workpaper: `wp.header`, `wp.header.objective`, `wp.signoff.preparer`, `wp.signoff.reviewer`, `wp.lines`, `wp.lines.tick`, `wp.totals`, `wp.legend`, `wp.conclusion`.

A finding refines this with a precise span (text offsets for emails, cell references for workpapers); that's part of the finding, defined with the schema (M2.5).

## Versions

The file has no version numbers. When a playbook is loaded (M3.3) or a rule is edited (M3.4), the database compares each rule's content with its latest version and stores a new version if anything changed. Findings and opportunities keep the version they were made with, so editing a rule never rewrites history. Whether a version is scored or only coached is stored with it (D-019, `skill-model.md`); changing only the `questions` keeps it, because they don't change what is checked. A rule is never deleted, only switched off.

## Rules that are not measured yet

WP-EVID-01, WP-EVID-02 and WP-CONC-04 (D-030) ask whether the evidence supports the conclusion. They have **no labelled examples, so nobody knows how often the checker is right about them**, neither how much it misses nor how often it raises a false alarm. Until they are labelled and measured (`docs/eval/targets.md`):

- they stay unscored, in the simulated firm too: their findings are questions and count in no skill number;
- the evaluation leaves them out and says so;
- `labelled-set.test.ts` names them, so a rule can't be without labels unnoticed.

**WP-CONC-04 is switched off** (`enabled: false`, since 26 December 2026). On the practice half of the labelled workpapers the model flagged most of the conclusions it was asked about, also right ones, such as the cash balance that section 6.2 of the standard gives as its example. It did so before and after its criterion was reworded. Two things it needs before it can go on: labelled sheets, and a criterion or model that tells the cases apart. An admin can switch it on; its findings are then questions.

What was read by hand for the other two (no measurement): WP-EVID-01 flagged 5 of 51 sheets; of three that were read, one was wrong. WP-EVID-02 flagged 25 of 51; the three that were read were right, because these sheets use client reports without saying how they were tested.

Their usual mistakes stand in the check's `hints` (`usual_mistakes`), which the model gets with the criterion. Each workpaper check asks the model up to three questions more than before.

## Rules of thumb for writing rules

1. One requirement per rule. "Header complete and objective meaningful" is two rules.
2. Deterministic whenever an exact check is possible; AI-judged only for judgment.
3. The statement must make sense to a junior on its own.
4. The bad example must break only this rule, so it can test the rule in isolation.
5. A rule most juniors fail is a training or playbook problem; the dashboards show it as such (M6.2).
