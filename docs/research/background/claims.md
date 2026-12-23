# Every claim checked

Part of [background.md](../background.md).

## Every claim in PROJECT_REPORT section 2

| Claim | Verdict | Source | Replacement wording |
|---|---|---|---|
| Intro: the problem is real and studied, and hints instead of answers has evidence behind it | **Partly supported** | Topics 1 and 4 | "Short answer: probably. The risk is real and studied: open access to AI can raise results today and lower learning. Hints instead of answers can prevent that harm, but have not been shown to beat learning without AI. For professional writing, some evidence favours showing a good example." |
| Intro: what is new is applying it inside real work, not a classroom | **Partly supported.** Software coaching for a job is old: the US Air Force's Sherlock tutor trained technicians around 1990, on simulated faults. Nothing was found that coaches real work against a firm's own rules, but no full market search was done | [NASA record](https://ntrs.nasa.gov/citations/19900016252) (abstract) | "Coaching software for jobs is not new. What we have not found is coaching on a junior's real work, against the firm's own rules." |
| 2.1: AI help raises practice results and lowers learning; unrestricted access did much better in practice and worse on the exam | **Supported** (48% better, 17% worse). The published title has changed | Topic 1 | Change the citation to: "Bastani et al., 'Generative AI without guardrails can harm learning', PNAS 2025" |
| 2.1: a tutor version that gave hints instead of answers largely removed the harm | **Partly supported.** True, but it leaves out the teacher-written material and the lack of any gain | Topic 1 | "A tutor version largely removed that harm. It gave hints instead of answers, and it was supplied with teacher-written solutions, common mistakes and hints for each problem. Its students did no better on the exam than students without AI." |
| 2.1: this is the closest existing evidence for the core idea | **Partly supported.** Closest for hints; not closest for writing or for adults at work | Topic 1 | "This is the closest evidence for hints. Closer to our tasks, a study of cover letters (Lira et al., 2026, not peer reviewed) found that people learned more from seeing an AI-improved version than from practising alone. Groundwork has to show it can do better than that." |
| 2.1 heading: relying on AI reduces critical thinking at work | **Wrong as worded.** A survey cannot show cause | Topic 2 | "**People who trust AI more report thinking less critically.**" |
| 2.1: Lee et al. found more confidence in AI went with less critical thinking, and a shift to overseeing | **Supported**, as self-reports | Topic 2 | Add: "These are people's own reports at one moment, so they do not show cause." |
| 2.1 heading: entry-level roles are hit first | **Partly supported.** A US gap exists; the cause is disputed | Topic 3 | "**Entry-level hiring has weakened in AI-exposed jobs in the US.**" |
| 2.1: Stanford reported falling employment for early-career workers in the most exposed jobs | **Supported**, but out of date | Topic 3 | "Stanford's Digital Economy Lab ('Canaries in the Coal Mine?', updated August 2026) finds employment of 22 to 25-year-olds in AI-exposed jobs 19% below where it would be had it kept pace with less-exposed jobs. The authors do not claim AI is the cause, and others point to interest rates." |
| 2.1: fewer junior seats means each junior must become useful faster | **Could not verify.** It is an opinion | None found | "If firms hire fewer juniors, each one may be expected to become useful faster. This is our assumption." |
| 2.1: tutoring systems have used hint ladders and "ask, don't tell" for decades | **Partly supported.** Hints on request, yes. But their last hint often gives the answer, and the assistance dilemma is an open question, not support for asking | Topic 4 | "**The learning science is older than AI, and not settled.** Tutoring systems have used step-by-step hints for decades (Cognitive Tutors). When to help and when to hold back is still an open question, which Koedinger and Aleven call the 'assistance dilemma'." |
| 2.2: a tool that slows people down loses to one that doesn't | **Could not verify.** Related: in the Khanmigo trial, students rarely used the tutor even when it was there | Topic 1 | "A tool that slows people down may not be used" |
| 2.2: feels like surveillance; juniors hide mistakes | **Could not verify** (not researched here) | None | "Juniors may hide mistakes; managers may misuse the data" |
| 2.2: harder tasks produce more errors, answered by rates per opportunity | **Partly supported.** The risk is plain sense. The answer only corrects for quantity, not difficulty | Topic 5 | Design answer: "Error rates per opportunity, with a range. This corrects for how many checks there were, not for how hard they were; rules most juniors fail are flagged separately" |
| 2.2: juniors game the metric; the first draft cannot be changed afterwards | **Partly supported.** Gaming is well documented. The record cannot be edited, but a junior can get help from a colleague or another AI **before** the first check | Topic 4 | Design answer: "The skill signal is the first draft before any Groundwork hint. It can't be changed afterwards, but it can be improved with outside help, so it is never proof of unaided skill (D-020)" |
| 2.2: false alarms destroy trust | **Could not verify** (not researched here) | None | "False alarms can destroy trust" |
| 2.2: juniors come to depend on Groundwork | **Supported as a risk** by GPT Base. Fading as the answer has mixed evidence | Topics 1 and 4 | Design answer: "Juniors look for problems themselves first (M5.8); practice comes back later (M6.8); help fades as they improve (M6.7, to be tested)" |
| 2.2: the first draft was written by another AI | **Supported as a risk.** In an early test round of the programmer study, 35% of the people told not to use AI used it anyway | Topic 1 | No change |
| 2.2: a trend is only chance | **Supported** by the project's own calculation, which was read but not re-run | `docs/spikes/skill-signal.md` | No change |
| 2.2: if the mentor leaks the answer, it is just a slower auto-fix | **Partly supported.** Handing over answers harmed maths students, but seeing a good version helped with writing | Topic 1 | "Then the junior may copy without thinking" |

**Outside section 2, but also worth correcting**
- Section 8 says these design choices "would make a real deployment possible". That is too strong. Suggested: "The manager views and readiness reports would very probably be high-risk under the AI Act, with duties from 2 December 2027. The choices above help, but do not meet those duties by themselves."
- Section 16 says AI made juniors less skilled. Suggested: "AI can make juniors faster while quietly costing them practice."

## Not verified

- **Second check:** the abstracts of Bastani et al., Lira et al. and the 2026 chemistry tutor study were opened a second time and match the numbers above. The AI Act dates were read once, by an AI model, and not checked again.
- **Not tried:** ChatGPT study mode and Claude's learning mode. That task in M1.1 is still open.
- **Current settings of Claude's learning mode in the normal app:** no official help page was found. Only the 2025 education announcement and the Claude Code page were read.
- **Only the abstract was read:** Koedinger and Aleven 2007, Aleven et al. 2016, Roediger and Karpicke, Cepeda et al., adaptive fading, Corbett and Anderson, the Khanmigo trial, the Danish study, the Census paper, the Sherlock record.
- **Only a search result was seen:** Brown, Cai and DasGupta, and the 61% and 40% figures for retrieval practice.
- **Bastani's online appendix** was read only in the authors' earlier copy. The journal's own page refused access, so the published text was read through Europe PMC.
- **Final EU guidelines:** none found by 23 December 2026. A final version could change the answer.
- **Not checked at all:** data protection law (GDPR), works council rules in France and Germany, and any other national law. Section 8 of the report mentions these.
- **Not checked at all:** what section 12 says about Copilot, Grammarly, WalkMe, Whatfix, Docebo, Cornerstone and document checking tools, and its claim that no product combines all three parts.
- **Not researched:** whether juniors feel watched, and how false alarms affect trust.
- **Not found:** any trial of hint-style AI coaching with junior auditors or on real workpapers.
