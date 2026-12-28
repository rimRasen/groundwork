# Tessmer Quayle PLLC (fictional)

**Everything in this folder is invented**: the firm, its people and its clients. It is the second firm (M17.1). It works differently from the first one ([`data/firm`](../firm/README.md)) on purpose, to show what in Groundwork assumes our own way of working. What didn't fit: [`docs/research/second-firm.md`](../../docs/research/second-firm.md).

**Names:** on 26 December 2026 the firm's name and the four clients' were each searched on the web, with the name in quotation marks. No result was a business with that name. No company or accountancy register was searched, and the people's names weren't checked. If one turns out to be real, change it.

## The firm

A regional US audit firm. Partners read the top of a sheet and stop if the answer is clear, so the result comes first. Emails are friendly and carry no files.

| Person | Role | Initials |
|---|---|---|
| Marguerite Tessmer | Audit partner | MLT |
| Desmond Quayle | Quality director (owns the standards; Groundwork admin) | DAQ |
| Renata Ocampo | Audit manager (manages the associates) | RMO |
| Caleb Nystrom | Senior associate (detail review) | CJN |
| Imani Brooks, Wyatt Sandoval, Noor Rahimi | Audit associates ("juniors" in Groundwork) | ITB, WES, NKR |

| Code | Client | Year end | Contact |
|---|---|---|---|
| BRO | Brindlecove Outfitters, Inc. | December 31, 2026 | Dana Whitlow, Controller |
| PGC | Pellwick Grain Cooperative | August 31, 2026 (report issued) | Luis Ferrante, CFO |
| VTD | Varnholt Tool & Die Co. | December 31, 2026 | Greta Holm, Finance Manager |
| LDP | Lindqvale Dental Partners, P.C. | December 31, 2026 | Owen Achterberg, Administrator |

## How it differs

| | First firm | This firm |
|---|---|---|
| Sheet | `WP`, columns A to F | `Testwork`, columns A to G |
| Conclusion | Last, under its label | Near the top, beside its label ("Result") |
| Sign-off | Rows 6 and 7 | At the bottom, with a third one for the partner |
| Table | Tick last, client's amount before the audit's | Mark first, audit's amount ("Per support") before the client's ("Per books") |
| Difference | Client minus audit | Audit minus client, negative in parentheses |
| Agreed to the trial balance | The audit's total | The client's total |
| Marks | Symbols, explained in a legend on each sheet | Letters from the manual, never explained on the sheet |
| Only here | Legend, unreconciled difference | Work done, population, sample size, materiality, posting threshold, follow-up |
| References, dates | C-2, 08.01.2027 | 2100.2, 01/08/2027 |
| Tolerance | 0.50 | 1 |
| Emails | Code in brackets, formal, disclaimer and notice, attachments allowed | Three parts with bars, first names, numbered requests, one line about the portal, no attachments |

## Files

- [`client-email-guide.md`](client-email-guide.md) (CEG) and [`testwork-manual.md`](testwork-manual.md) (TWM): the two standards.
- [`playbook.yaml`](playbook.yaml): 24 rules, in the format as it is. No rule has prepared questions yet, and none is scored.
- [`register.yaml`](register.yaml): clients, engagements, index and staff.
- [`words.yaml`](words.yaml): the firm's words for the parts of a sheet. Words only, no positions.
- `workpapers/`: the sheets, below.

Load it with `pnpm seed second-firm`. The password is the demo password.

## Workpapers

Test material for the reader of M17.2. **Not part of `data/labelled/`**, and not a measurement of the checker.

| File | What it is |
|---|---|
| `TQ01.spec.yaml` | What a person writes: the work, and the problems in it |
| `TQ01.xlsx` | That work in this firm's layout |
| `TQ01.parts.yaml` | What a correct reader finds in it: each part with its cell and value, what isn't there, what it must ask, and the findings at their cells |
| `TQ01-first-layout.xlsx`, `.parts.yaml` | The same work in the first firm's layout |

TQ01 to TQ03 are clean; TQ04 to TQ06 have known problems. TQ07 to TQ10 are variations: rows inserted, columns swapped, a part missing, and one that is truly ambiguous. They say in `correct_reader` what the right answer is.

- The texts are the same in both layouts, word for word. Dates, the sign of the difference and the legend follow the layout.
- The first layout has no place for work done, population, sample size, materiality, follow-up and the partner's review, so they are left out there.
- `today` in a finding says what today's checks make of the first-layout version: `found`, `missed`, `needs_model` or `no_rule`.
- Everything but the specs is written by `pnpm --filter @groundwork/api build:second-firm`. Run it after changing a spec.
