# Checker evaluation (M4.7)

The other report here, `pnpm eval:coaching`, is about whether coached problems come back: `docs/eval/coaching.md`.

`pnpm eval:checker` runs the checker on the labelled items, compares it with the labels and writes `eval/results/checker-<part>.md`. The numbers and targets are defined in `docs/eval/targets.md`.

| Option | What it does |
|---|---|
| `--part tuning` (default) or `--part held-out` | Which items the AI-judged rules run on. Deterministic rules always run on all |
| `--runs 3` | Runs, 1 by default. "Same verdict in 3 runs" needs 3 |
| `--rule COMM-TONE-01` | Only this rule; can be repeated. Prints the report and leaves the file alone |
| `--dry-run` | Says how many calls are needed and how long they take. Makes none |

- It replays saved answers. `LLM_MODE=record` asks for what is missing and keeps what is there, so an interrupted recording goes on where it stopped.
- Each run has its own folder: `cassettes/<part>/run-<n>/`.
- **Three rules are not measured:** WP-EVID-01, WP-EVID-02 and WP-CONC-04 (D-030) have no labelled items, so the evaluation leaves them out and says so. Nobody knows yet how often the checker is right about them.
- **Don't look at the held-out answers.** The report on them has counts only, and nobody reads `cassettes/held-out/`: knowing which items went wrong would leak into later tuning.
- After a prompt, rule or label changes, answers that no longer fit are reported as missing. Delete the old ones.

## What tuning on the practice half taught

One run with `gemini-3.5-flash-lite`, on labels made by an AI. The gains are small numbers and on examples that were read before rewording.

- **Say what is wrong, not what isn't.** COMM-TONE-01 with a list of what other rules cover ("emojis never violate this one") flagged 10 of 55 good emails instead of 9, so its old wording stayed.
- **A list of words is searched for, not understood.** WP-TICK-02 had vague words as a hint. Without it: 8 of 9 found instead of 6, and 1 of 42 good sheets flagged instead of 3.
- **Name each case and the order to look in.** WP-CONC-03 goes row by row now: 6 of 7 instead of 5.
- **What is left of COMM-TONE-01** is mostly not a matter of wording: its false alarms are on sentences that another rule flags rightly.

## Rules without labels

`LLM_MODE=live pnpm --filter @groundwork/api eval:flagged --rule WP-CONC-04 --type workpaper` runs AI-judged rules on the tuning part and prints what they flag, with the quote, for a person to read. It measures nothing and saves nothing. Use it for a new rule before anybody has labelled items for it: false alarms on good work show at once. It never touches the held-out part.
