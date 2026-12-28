# Making Groundwork fit firms that work differently

Research from 26 December 2026. Question: firms differ in what they do, so what must a firm be able to change itself, and what must stay the same? It ends in options. **B was chosen (D-038); the plan is `docs/milestones/M17.md`.** One thing changed afterwards: instead of a stored layout per firm there will be one reader that finds the parts of any sheet by their labels.

## Answer in short

1. **Firms really do differ**, in form, in thresholds and in method. What they document is largely the same, because the auditing standards require it.
2. **Our rules are already the firm's own. The shape of the work is not.** A firm with another sheet layout can't upload a single workpaper today. That is the biggest gap, bigger than exercises.
3. **Letting customers write content is not enough.** Untrained authors make many mistakes, and an AI-judged rule can read well and still flag good work: it happened to us with WP-CONC-04. So whatever a firm writes is tried on examples before a junior meets it.
4. **What protects juniors stays fixed**: who sees what, how skills are calculated, when the mentor gives the answer.

## How firms differ

| What | Differs? | Source |
|---|---|---|
| Sampling: methods, inputs, sample sizes, errors called an anomaly | Yes, even among the six largest firms. Typical samples: 1 to 200 items, mostly 10 to 100 | [1], read |
| Working rules for the same standards ("audit style") | Yes, among the Big 4 in the US, 1987 to 2011. Only weak evidence for smaller firms. Measured from the clients' earnings, not from workpapers | [2], read in part |
| Tick marks | Yes: a common set inside a firm, no standard for all | [3], read |
| Layout of workpapers | A firm's choice; firms are advised to standardize it inside the firm | [4], read |
| What must be documented (nature, timing, extent, results, judgments) | Mostly the same: US standard AU-C 230 requires it | [4], read |
| Quality management | Must be tailored: under ISQM 1 no provider can supply "a ready-to-use set of objectives, risks and responses" | [5], read |

[5] is the strongest argument for the idea: a firm that takes over somebody else's method unchanged does it wrong.

**Not found:** a study that compares the workpaper layouts of several firms. That layouts differ is what practitioners say, not a measurement.

## What other products do

- **Grammarly** [6, read]: rule sets for everyone or for a group, import from a file, on and off. Its help page mentions no way to try a rule first; it counts accepted and dismissed suggestions afterwards.
- **Contract review with a firm's own playbook** (Juro [7], Ironclad [8]; search excerpts only). The closest relative of our playbook. Both advise trying each rule before it goes live. Juro: on documents known to break it, and on correct ones, to find false alarms.
- **Tutoring systems that teachers build** (CTAT [9]; excerpt only): people who can't program can build them, and its authors report 4 to 8 times lower cost.

## What goes wrong when customers write content

- **Exam questions by teaching staff:** 37% of 1,925 questions had more than one known flaw [10]; almost half in another study [11]. Training helped in a third. (Excerpts only. Questions aren't our exercises, but the task is similar.)
- **AI-judged criteria:** people can't write down all criteria before they see results; they change them while grading [12, excerpt]. A form to type a rule into is therefore too little. The author has to see what the rule flags.
- **Our own experience:** WP-CONC-04 was carefully written, reworded once, and still flagged most conclusions on the practice sheets, good ones included (`docs/design/playbook.md`).

## Where Groundwork stands

| Part | Today | For another firm |
|---|---|---|
| Rules, severity, skills, standards | The firm's data | Works. Admins edit and switch rules in the app; adding one works only through the API |
| Tick marks | Read from the sheet's own legend | Works |
| What the mentor says about a rule | Fixed sentences by rule id | A new rule gets only general ones |
| Exercises | Files for our invented firm | Offered to every firm that has the same rule ids, with our clients and layout |
| **Sheet layout** | One: exact labels, columns A to F | **Any other sheet is refused** |
| Kinds of work | Email and workpaper, in code | A memo or a tax form isn't possible |
| Checks by code | 18 functions with settings | New ones need a developer; an AI-judged rule needs none |
| A new firm | Created by a script | No page (M14.1) |

## Options

**A. Content only.** Firms add rules and exercises in the app. Small, but still only firms with our sheet can use workpapers.

**B. Content and shape (recommended).** A, plus the firm's own sheet layout: an admin uploads the firm's empty template and says which cell is the objective, the amounts, the conclusion. The app keeps working with the same named parts, so checks, marks and mentor stay as they are. A rule about a part that the firm's sheet doesn't have doesn't apply.

**C. Everything.** Firms define kinds of work, checks and what the mentor does. It fits everybody in theory. Every firm would then have a product of its own that nobody has tested, and the promises to juniors would be a setting.

B is recommended because it removes the one thing that shuts other firms out, and keeps one tested core.

## Proposed slices, in this order

1. **A second invented firm** that works differently: other layout, tick marks, tone and thresholds. It shows what breaks before we build, and replaces guessing. (M13.3, brought forward, but in audit.)
2. **The firm's own sheet layout.** *Done when* the same work in both layouts gives the same findings.
3. **Add a rule and try it.** Good and bad examples are required, also two correct pieces of work of the firm. The author sees what the rule flags before it can be switched on. New rules stay unscored until they are measured, as today. (Extends M8.2; M8.1 proposes rules from the firm's documents.)
4. **The firm's own exercises.** A correct draft plus planted changes. Published only if the checker finds exactly those, nothing is copied from a junior's work, and an admin approves.
5. **Later, if the second firm shows the need:** different rules per team, and a general kind of work, "a document", with AI-judged rules only.

The measurement of the checker (M9.1) comes before 3 and 4: "the checker agrees" is worth only as much as the checker.

## What stays fixed

- Juniors see everything managers see, and managers never see a single mistake.
- How skills are calculated, and that unmeasured rules don't count.
- The mentor never edits the work, and gives the example last unless asked.
- Every finding names its rule and its place.

## What this research can't show

No real firm was asked. The need for each slice is inferred from publications and from our code. The second invented firm is made up too: it can show that the app bends, not that it bends the way real firms need.

## Sources

"Read" means the text itself; "excerpt" means only what a search showed of it.

1. Christensen, Elder, Glover (2015), *Insights into Large Audit Firm Sampling Policies*, [doi 10.2308/ciia-51223](https://doi.org/10.2308/ciia-51223)
2. Francis, Pinnuck, Watanabe (2014), *Auditor Style and Financial Statement Comparability*, [doi 10.2308/accr-50642](https://doi.org/10.2308/accr-50642)
3. AccountingTools, [Audit tick marks definition](https://www.accountingtools.com/articles/what-are-audit-tick-marks.html)
4. Journal of Accountancy (2017), [Effective audit documentation](https://www.journalofaccountancy.com/issues/2017/nov/effective-audit-documentation.html)
5. ICAEW (2022), [ISQM 1: scalability for less complex firms](https://www.icaew.com/technical/audit-and-assurance/audit/quality-management-in-audit-firms/scalability-for-less-complex-firms)
6. Grammarly, [Style rules](https://support.grammarly.com/hc/en-us/articles/360043832652)
7. Juro, [Building an AI contract review playbook](https://intercom.help/juro/en/articles/11648886-building-an-ai-contract-review-playbook)
8. Ironclad, [Create and test a Jurist playbook](https://support.ironcladapp.com/hc/en-us/articles/40747269549719-Recipe-Create-and-Test-a-Jurist-Playbook)
9. Aleven et al. (2016), [CTAT, example-tracing tutors](https://aceh.pact.cs.cmu.edu/Aleven_etal_2016_CTAT_IJAIED.pdf)
10. Rush et al. (2016), [Item-writing flaws, veterinary education](https://bmcmededuc.biomedcentral.com/counter/pdf/10.1186/s12909-016-0773-3.pdf)
11. Tarrant et al. (2006), [Item-writing flaws, nursing](https://repository.hku.hk/bitstream/10722/54324/1/134913.pdf)
12. Shankar et al. (2024), [Who Validates the Validators?](https://arxiv.org/abs/2404.12272)
