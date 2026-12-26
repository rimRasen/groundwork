# Glossary

Words this project uses with a specific meaning.

**Junior.** An intern, apprentice or first-year employee whose work Groundwork checks and coaches. The main user.

**Manager.** A senior or manager responsible for juniors. Sees progression and readiness reports, never individual mistakes.

**Admin.** The person at a firm (often L&D or quality) who maintains the playbook, invites people and sets policies.

**Organization.** One firm. All data belongs to exactly one organization.

**Playbook.** A firm's standards as a set of rules: templates, checklists, style guides and compliance requirements.

**Rule.** One checkable requirement from the playbook, for example "client emails containing draft figures carry the draft disclaimer". Linked to one skill. Has a version.

**Skill.** A capability a rule trains, for example "client communication: disclaimers" or "workpaper referencing". Skills are grouped into areas.

**Work item.** One piece of junior work: a client email or a workpaper.

**Check.** Running the checker on a work item, when the junior clicks "Check my work" or submits.

**Deterministic check.** A rule checked by code with an exact answer (is the sign-off filled in? do the totals add up?).

**AI-judged check.** A rule checked by an LLM because it needs judgment (is the tone right for a client?). Always comes with an evidence span and a confidence.

**Finding.** One problem the checker found: rule, location in the work item, evidence span, confidence.

**Opportunity.** One time a rule applied to a work item, whether the junior got it right or not. Error rates are findings divided by opportunities.

**First draft.** The work item as it was at its first check, before any coaching. The main signal of skill, but not proof of unaided work (D-020).

**Hint ladder.** The four levels of mentor help: 0 flag, 1 guiding question, 2 pointer to the playbook, 3 worked example.

**First encounter.** The first conversation a junior has with the mentor about a rule, in any of their work. Only then they can start with the example (D-030).

**Example first, question first.** The two ways to start a first encounter: the worked example at once, or the guiding question. The junior chooses, and no manager or admin sees which.

**Leak.** A mentor message below level 3 that gives away the fix. The leak guard checks every message for this.

**Thread.** The conversation between the mentor and the junior about one rule in one work item, covering every place where it was broken.

**Outcome.** How a finding ended: fixed after a given hint level, revealed, short on time, overridden or disputed.

**Short on time.** The button that skips to the fix. Always available; never reported to managers as an event.

**Dispute.** The junior saying a finding is wrong. Reviewed by an admin; an upheld dispute turns the result into "correct" and counts against the rule.

**Evidence event.** One record linking a junior, a skill and a result (opportunity met, finding, outcome). The skill model is built from these.

**Skill estimate.** Per junior per skill: a rate, how much evidence it rests on, a likely range and a trend.

**Snapshot.** A skill estimate frozen at the end of a month, so trends can be shown. Only an upheld dispute changes it.

**Readiness report.** A report on a junior's skills for a hiring or end-of-internship decision. Evidence only, no score or recommendation; the junior can comment. It can become final once the junior says "I'm done", or 7 days after it was shared.

**Learning trial.** An optional small study comparing ways of coaching (question first, example first, auto-fix) on an unaided final task (M9.4).

**Labelled set.** Work items with known, agreed problems, used to measure the checker (M1.3).

**Record/replay.** Saving LLM responses so tests and evaluations can run again without calling the model.

## Added with spec v0.4
- **Likely range:** the values the true rate could reasonably have, given how little or much evidence there is.
- **Held-out part:** labelled examples never used while tuning, so the final score is honest.
- **Fading:** giving less help as someone gets better.
- **Planted problem:** a known mistake put into an exercise, so a miss can be measured.
- **False alarm:** something marked as a problem that is fine.
- **Scored / not scored:** whether a result counts in a rate. Results from checks that aren't reliable enough are coached but not scored.
