# Quillmont & Ashe LLP (fictional)

**Everything in this folder is invented.** Quillmont & Ashe, its people and its clients are fictional, made for Groundwork's demo, tests and evaluation. Any resemblance to a real firm, person or company is accidental. The standards are written from general, public principles of audit documentation (for example the principles behind ISA 230, *Audit Documentation*: the work should show what was done, by whom and when, who reviewed it, and what was concluded) and common professional email practice. No text is copied from a real firm's manual.

## The firm

A mid-size audit and accounting firm with one office and about 60 staff. Each year it takes on 8–10 interns for a six-month programme; strong interns are offered a graduate position at the end.

| Person | Role | Initials |
|---|---|---|
| Daniel Ashe | Audit partner | DA |
| Maya Okafor | Audit manager (manages the interns) | MO |
| Tomás Reyes | Senior auditor (reviews workpapers) | TR |
| Priya Nair | Quality and learning lead (owns the standards; Groundwork admin) | PN |
| Lena Fischer | Audit intern | LF |
| Omar Haddad | Audit intern | OH |
| Chloe Martin | Audit intern | CM |
| Sam Whitfield | Audit intern | SW |
| Aiko Tanaka | Audit intern | AT |

## Client register

Engagement codes go in email subjects (CCS 2.1) and workpaper headers (WPS 2.1). The confidentiality rule (CCS 4.2) uses this list: no email to one client may name another.

| Code | Client | Year end | Engagement code |
|---|---|---|---|
| TWB | Tidewater Bakeries Ltd | 31 December 2026 | TWB-FY26 |
| NGL | Northgate Logistics SA | 31 December 2026 | NGL-FY26 |
| LPG | Lumen Pharmacy Group | 31 March 2027 | LPG-FY27 |
| HRC | Harrow Ceramics Ltd | 30 June 2026 | HRC-FY26 (completed) |

Client contacts:
- TWB: Rachel Moore, Finance Director; Ben Clarke, Financial Controller
- NGL: Sofia Lindqvist, Chief Financial Officer; Marc Dubois, Accounting Manager
- LPG: Hannah Price, Head of Finance
- HRC: Joel Turner, Finance Manager

## Engagement index: TWB-FY26

The workpapers in the TWB-FY26 file. Cross-references (WPS 3.3) must point to one of these.

| Ref | Title |
|---|---|
| A-1 | Planning memorandum |
| A-2 | Materiality |
| B-1 | Trial balance |
| C-1 | Cash and cash equivalents: lead schedule |
| C-2 | Bank reconciliations |
| C-3 | Petty cash |
| D-1 | Trade receivables: lead schedule |
| D-2 | Receivables ageing |
| D-3 | Receivables confirmations |
| E-1 | Inventory: lead schedule |
| E-2 | Inventory count attendance |
| F-1 | Trade payables: lead schedule |
| F-2 | Search for unrecorded liabilities |

## Documents

- [`client-communication-standard.md`](client-communication-standard.md): the Client Communication Standard (CCS)
- [`workpaper-standard.md`](workpaper-standard.md): the Workpaper Standard (WPS), with the template layout and the preparer's checklist
- [`register.yaml`](register.yaml): the clients, engagements, index and staff above, in a form the app loads (`pnpm seed register`)
- [`playbook.yaml`](playbook.yaml): both standards as checkable rules. Draft format; M2.2 fixes the final format.
