# Success, risks, MVP and beyond

Part of [PROJECT_REPORT.md](../PROJECT_REPORT.md).

## 11. How We'll Know It Works

### Checker
- False-alarm rate and recall per rule on held-out labelled items (targets and reasons: `docs/eval/targets.md`). Deterministic rules should be near perfect; targets for AI-judged rules are set in M1.4.
- False-positive rate from disputes during use.

### Mentor
- **Leak rate:** share of level 0–2 messages that give away the fix. Target: under 5%.
- **Relevance:** share of messages judged on-topic and useful.
- **Resolution:** share of findings fixed before level 3 (on the simulated and real tries).

### Learning (optional, M9.4)
If a few friends are willing: one group works through a sequence of tasks with the mentor, another with an assistant that fixes and explains, then both do a final task with no help. Measure first-draft errors per opportunity on that task. With a handful of people it shows a direction at most, which is fine for a personal project.

## 12. What Already Exists

Groundwork sits between categories; none combines coaching inside real work, a firm's own rules and manager progression data:

- **AI writing assistants and copilots** (Microsoft Copilot, Grammarly): fix or write the work.
- **AI tutoring modes** (ChatGPT study mode, Claude's learning mode, Khanmigo): ask instead of tell, but for studying, not a firm's work, and with no manager view.
- **Digital adoption platforms** (WalkMe, Whatfix): guidance on using software, not on the quality of work.
- **Learning platforms** (Docebo, Cornerstone): courses and completion tracking, away from the work.
- **Document QA tools:** find errors for reviewers; they don't coach the person who made them.

## 13. Risks and Limitations

- **AI accuracy.** False findings destroy trust. Deterministic checks wherever possible, confidence on AI findings, disputes, per-rule accuracy tracking, a switch to turn off any rule.
- **Answer leakage.** Leak guard on every message; leak rate as the mentor's release metric.
- **Realistic data.** No access to real firms' work. A carefully written fictional firm and work items based on public examples; if someone with audit experience is available, ask them to sanity-check the playbook.
- **Monthly trends need months of data.** Simulated juniors (M6.6) generate a realistic history so the dashboard and reports can be built and seen.
- **Integration effort.** Living inside Outlook or Excel is a large surface; the MVP uses its own workspace and integrations come later.
- **Scope creep.** It's a personal project with no deadline; the MVP below is the line to reach before anything else in M11–M16.

## 14. MVP

1. A fictional firm with a playbook of ≥20 rules across ≥6 skills, juniors, a manager and an admin.
2. A client email composer and workpaper upload, both checked against the playbook.
3. The mentor with the four-level hint ladder, leak guard, revision loop, "short on time" and "I think this is wrong".
4. Per-skill estimates with confidence, and a junior progress page.
5. A monthly manager dashboard and readiness reports, both visible to the junior.
6. Measured checker accuracy and mentor leak rate.
7. Reviewing AI-written drafts with planted problems: what did the junior catch, miss or wrongly mark?
8. Runs locally with one command, with demo data.

Not in the MVP: email and spreadsheet integrations, single sign-on, real data, verticals other than audit and accounting.

## 15. Beyond the MVP

- **M15 · Judging the AI's work (second half):** reviewing AI drafts is in the MVP; this turns it into a skill estimate. It measures what they catch, what they wrongly flag, and whether they know when they're unsure. As AI writes more first drafts, this becomes the core skill, and no writing assistant trains it.
- **M16 · The firm learns too:** senior review notes flow back to the junior and become proposed rules.
- **M11 · Inside web email:** a browser extension that coaches in Gmail or Outlook on the web.
- **M12 · Inside spreadsheets:** an add-in for workpapers in Excel or Google Sheets.
- **M13 · More work types and settings:** summaries, data matching, a second field (consulting or legal).
- **M14 · Enterprise features:** single sign-on, several organizations, retention controls, a self-hosted model option.

## 16. Conclusion

AI can make juniors faster while quietly costing them practice. Groundwork keeps the speed where it matters and puts the learning back: it notices the mistake, asks the question a good senior would ask, and turns the answer into evidence the junior and the firm can both trust.
