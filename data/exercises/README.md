# AI drafts with known problems (M15.1)

Emails and workpapers as a capable AI assistant would write them. Juniors review them and look for problems (M15.2). They are the firm's **teaching material**, nobody's work: they stay in these files, out of the database, and never count in a skill number. Everything is invented for Quillmont & Ashe LLP (fictional, see `data/firm/`).

- `emails/XE01.yaml` … `XE12.yaml`: 12 client emails.
- `workpapers/XW01.yaml` … `XW08.yaml`: 8 workpapers for TWB-FY26, the only engagement with an index.

Six drafts have nothing wrong. The others have one to three planted problems ("plants"). This is not the labelled set (`data/labelled/`), which holds junior mistakes for measuring the checker.

## Format

A file holds a **clean** draft and the **changes** that plant problems in it. The draft a junior sees is always computed (`apps/api/src/exercises/plant.ts`), and the answer comes from the same step. Never write a changed draft by hand.

| Field | Meaning |
|---|---|
| `id`, `type`, `engagement` | `XE..` is an `email`, `XW..` a `workpaper` |
| `note` | for people reading the file; never shown to a junior |
| `from` | emails: initials of the person who signs |
| `clean` | emails: recipient, subject, body, attachments. Workpapers: the sheet row by row, each row from column A, so the first entry is row 1 |
| `plants` | none to three problems, each with a different rule |

Each plant:

```yaml
- rule: COMM-CONF-02              # the rule it breaks
  subtlety: subtle                # or obvious: a judgment, not a measurement
  changes:
    - in: body                    # or subject
      find: the same layout your team used last year      # must be there exactly once
      put: the same layout we use with Northgate Logistics
  places:                         # where the checker points
    - { location: email.body, words: Northgate Logistics }
  consequence: >-                 # what would happen if this reached the client
    …
```

`accept` (optional) lists places in the same form where a junior's mark counts as well: the amounts that need a missing disclaimer, or no `words` (no `cells`) for "something is missing here". The page never shows them.

Other changes: `detach: <file name>` for an attachment; `{ cell: C15, from: 23100, to: 32100 }` or `{ cell: A27, find: …, put: … }` for a workpaper. A place in a workpaper names its `cells`. When something is missing from an email, the place has no `words`.

## Adding or changing a draft

1. Write the clean draft first. It must follow every rule, and its figures must agree with each other.
2. Prefer rules checked by code. Use an AI-judged rule only where the change itself proves the problem.
3. Run `pnpm --filter @groundwork/api test:exercises` (needs the test database). The checker must find every plant at its place, nothing else, and nothing in the clean draft. If it doesn't, change the draft or leave it out, never the checker or the playbook.
4. AI-judged rules need saved answers: `LLM_MODE=record pnpm --filter @groundwork/api record:exercises`. Lines that start with `!!` are not as planned.

Editing a draft's text discards the reviews juniors have open on it, and hides finished ones from them (M15.2). Editing only a `consequence` or `note` doesn't.

## Known limits

- No rule checks sums in an email, or an engagement code that belongs to another client. Such problems can't be planted, because nothing could confirm them.
- The place is where the checker points. In XW01 that is the difference (`E11`), while the wrong amount is beside it (`C11`): a junior who marks either has found it.
- No draft has a blaming or impatient sentence. The model found the one there was, but also called it a second topic (COMM-STR-03), so the checker found more than was planted.
- Written by one person (Claude) in one pass. The owner has read and approved the consequence texts. Nobody has yet tried how hard the drafts are.
