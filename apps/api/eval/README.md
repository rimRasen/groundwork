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

## Rules without labels

`LLM_MODE=live pnpm --filter @groundwork/api eval:flagged --rule WP-CONC-04 --type workpaper` runs AI-judged rules on the tuning part and prints what they flag, with the quote, for a person to read. It measures nothing and saves nothing. Use it for a new rule before anybody has labelled items for it: false alarms on good work show at once. It never touches the held-out part.
