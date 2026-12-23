# Background: what the research says, and what it means for Groundwork

Slice M1.1. Sources opened on 2026-12-23. Each source says how much of it was read: **full text** (the paper was opened and the relevant sections read), **abstract** (only the official summary), or **search result** (only a snippet).

## The short version

1. The closest study supports "do not hand over the answer", but only as **protection**. The hint-giving tutor avoided the harm. It did not make students better than students with no AI.
2. That tutor worked with **teacher-written solutions, common mistakes and hints** for every problem. It was not just a prompt saying "give hints".
3. For professional writing, the best evidence found **cuts against the idea**. People who saw a good AI rewrite learned more than people who practised alone. This has not been peer reviewed.
4. No study was found that tests hint-style AI coaching on real work, with a firm's own rules. Groundwork's central claim is still a bet.
5. In the EU, the coaching part alone would probably not be high-risk. The manager dashboard and the readiness report very probably are.

## 1. Does AI help harm learning? (Bastani et al.)

**What was done.** A field experiment (a test in a real setting, with groups chosen by chance) in one high school in Turkey, autumn 2023. Nearly 1,000 students in about 50 classes, grades 9 to 11, four 90-minute maths sessions. Whole classes were assigned to one of three groups: no AI, a ChatGPT-like chat ("GPT Base"), or a guarded version ("GPT Tutor"). Students practised with help, then sat an exam without any help straight afterwards.

**Results.** Scores run from 0 to 1.

| | Practice, with help | Exam, without help |
|---|---|---|
| No AI (average score) | 0.28 | 0.32 |
| GPT Base, compared with no AI | +0.137 (48% better) | minus 0.054 (**17% worse**) |
| GPT Tutor, compared with no AI | +0.361 (127% better) | minus 0.004 (no detectable difference) |

- The tutor result does not prove there was zero harm. From the published error margin, the true effect could be anywhere from about 9% worse to 7% better (my calculation).
- Students misjudged their own learning. The GPT Base group did not notice they had done worse. The GPT Tutor group thought they had done better, and had not.
- GPT Base gave a correct answer only 51% of the time. The authors still think copying was the main cause of the harm, not wrong answers.

**What the tutor version did differently.** Several things at once, so nobody knows which one mattered:
- Its instructions said to give as little help as possible at first, then more, and never the full solution.
- It asked students to show their work before it helped. It pointed out mistakes and explained why they were wrong.
- It told students whether their answer was right.
- For each problem, its instructions held **one or more correct solutions, a list of common mistakes, and the hint to give for each mistake**. Two maths teachers were paid to write these. The authors call this labour-intensive.
- It showed a welcome message with three suggested questions.

**Strength: good, but narrow.** Large, randomised, registered in advance, peer reviewed. But it is one school, one subject, teenagers, an older model, and a test on the same day. The authors say writing is different because it lacks clear right answers. A correction was published in August 2025. It only fixes an author's affiliation.

**Newer trials point the same way: coaching AI helps a little or not at all.**
- Khanmigo set to coach, two years, 18 US middle schools: a gain of about 0.06 to 0.08 standard deviations per school year (a standard deviation measures how spread out scores are, so this is small). That is similar to the same practice site without AI. Students rarely used the tutor after making a mistake.
- A guarded tutor with more than 6,000 US students: about three points higher on one practised question a week later, and only borderline significant.

**Adults learning at work.** In a trial with 52 programmers learning a new code library, the AI group scored about 15 percentage points lower on a quiz straight afterwards. People who asked the AI to explain things did better than people who handed the work over, but those subgroups were tiny. The authors carried out this work with Anthropic, which sells AI tools.

**The evidence against us.** Lira et al. tested cover letters, which are close to client emails. There were three experiments with about 2,000 to 3,000 adults each. All tests were done without AI.
- People who practised with a tool that rewrote their text did better than people who practised alone (effect about 0.38, small to medium). The gap was the same one day later.
- They also beat people who got feedback from professional editors (effect 0.20).
- People who only **looked at** an AI-improved letter learned as much as those who used the tool.
- Limits: not peer reviewed, one session, a one-day delay, one type of text, and quality mostly scored by an AI model.

**What it means for Groundwork**
- Say "protects learning", not "improves learning".
- Hints need prepared material: for each rule, the correct answer, the usual mistakes and a hint for each.
- Showing a good example is a way of teaching, not a failure. Level 3 matters as much as level 1.
- Juniors will not notice whether they are learning. Never use "I found this helpful" as proof.

**Sources:** [Bastani et al., PNAS 2025](https://doi.org/10.1073/pnas.2422633122) (full text through [Europe PMC](https://europepmc.org/articles/PMC12232635); tutor instructions from the [authors' copy](https://hamsabastani.github.io/education_llm.pdf)) · [correction](https://europepmc.org/articles/PMC12403119) (full text) · [Khanmigo trial](https://edworkingpapers.com/sites/default/files/ai26-1551.pdf) (abstract) · [mastery practice trial](https://edworkingpapers.com/sites/default/files/ai26-1552.pdf) (abstract and introduction) · [Shen and Tamkin 2026](https://arxiv.org/abs/2601.20245) (main results) · [Lira et al. 2026](https://arxiv.org/abs/2502.02880) (full text)

## 2. Generative AI and critical thinking at work (Lee et al.)

**What was done.** An online survey of 319 people who use AI at work at least once a week. They described 936 real examples and rated their own thinking effort.

**What was found**
- They reported some critical thinking in about 60% of the examples (555 of 936).
- More confidence in the AI went with less critical thinking. More confidence in their own skill went with more.
- People described a shift from finding information to checking it, from solving problems to fitting AI output into their work, and from doing tasks to overseeing them.
- Lack of time was one of the reasons given for not thinking critically.

**Strength: moderate for describing what people say, weak for cause.** It is self-reported at one moment. It cannot show that AI caused anything. The authors note that people sometimes confused "less effort" with "less critical thinking", and that the sample was younger and more technical than usual. The survey was in English only.

**What it means for Groundwork.** It supports asking juniors to look for problems before the check (M5.8), and training them to review AI work (M15). It does not show that AI makes people think worse.

**Source:** [Lee et al., CHI 2025](https://doi.org/10.1145/3706598.3713778) (full text from an [author's site](https://advait.org/files/lee_2025_ai_critical_thinking_survey.pdf))

## 3. Are entry-level jobs disappearing? ("Canaries in the Coal Mine")

**What was found.** US payroll records covering 3.5 to 5 million workers a month. The paper has been updated, and the headline number has changed:

| Version | Main number for ages 22 to 25 in the most AI-exposed jobs |
|---|---|
| August 2025 | 13% relative decline |
| November 2025 | 16% relative decline |
| August 2026 (data to June 2026) | 19% below where they would be if they had kept pace with less-exposed jobs |

The last number uses a simpler method, so the three are not directly comparable. Measured that newer way, the gap was 15% in July 2025. In plain headcount, the more exposed group fell about 11% while the less exposed group grew about 10%. The cause is mostly less hiring, not more layoffs. Older workers show no such gap. Accountants are among the occupations the paper lists as highly exposed.

**What the authors warn about.** They say this is a description, not proof that AI is the cause. The gap shrinks when education is taken into account. Some of it began before ChatGPT. It is larger in their data than in national surveys.

**Who disagrees**
- Two Google economists blame rising interest rates. Job adverts for exposed work peaked in spring 2022, months before ChatGPT. (Google sells AI, so it has an interest here.)
- A Danish study found no effect on pay or hours, and rules out effects above 2% two years after ChatGPT. It covers workers in general.
- The Yale Budget Lab found no visible disruption across the whole job market after 33 months.

**Who partly agrees**
- A US Census Bureau working paper found a 12% fall in young workers' employment in the most exposed industries, starting right after ChatGPT. It also saw earlier shifts around the pandemic, and says up to a quarter of the fall may come from interest rates.
- The Dallas Fed saw a smaller decline in survey data, driven by fewer young people entering these jobs.

**Strength: good that a gap exists in the US, weak that AI caused it.** Nothing found here covers audit firms or Europe's entry-level market specifically.

**What it means for Groundwork.** This is background, not a reason the product works. Nothing here shows that juniors "must become useful faster".

**Sources:** [August 2026 version](https://digitaleconomy.stanford.edu/app/uploads/2026/08/Canaries_August2026.pdf) (main sections) · [Iscenko and Curto Millet](https://eig.org/wp-content/uploads/2026/01/TAWP-Iscenko-Millet.pdf) (first sections) · [Danish study](https://www.nber.org/papers/w33777) (abstract) · [Yale Budget Lab](https://budgetlab.yale.edu/research/evaluating-impact-ai-labor-market-current-state-affairs) (key passages) · [Census working paper](https://www2.census.gov/ces/wp/2026/CES-WP-26-27.pdf) (abstract) · [Dallas Fed](https://www.dallasfed.org/research/economics/2026/0106) (key passages)

## 4. Hints, help abuse, fading and spacing

### The assistance dilemma
Koedinger and Aleven reviewed experiments with Cognitive Tutors, which are software tutors that follow each step of a student's work. Their question: when should a system give help, and when should it hold back? They say this is still unsolved. They do **not** conclude that asking beats telling. In a 2016 look back, the same group says hints on request matter less than they once believed, though they still recommend offering them. Training students to ask for help better changed their behaviour but not their learning.

A 2026 study of a chemistry AI tutor (1,260 sessions, not a controlled test) is directly useful. A guiding question worked best the **first** time a student was stuck. If it failed and the tutor asked another prepared question, 28% recovered on the next turn. If the tutor addressed the mistake instead, 40% did. Students stuck in loops of questions tended to leave early.

### Gaming the system
"Gaming" means clicking through hints or guessing to get the answer without thinking. In a 2004 study of 70 students, it was the only off-task behaviour linked to learning less. The students who did it often scored 44% on the final test. Students who never did it, and started equally low, scored 68%. That last comparison rests on only 8 students and was borderline. It was the weakest starters who gamed. The study shows a link, not a cause.

Going straight to the last hint is not always abuse. Another study found that some students use it as a worked example (a solved problem to learn from) and stop to think about it. Time spent reading helped tell the two apart.

### Fading (giving less help as people improve)
The evidence is mixed. One review of 144 experiments found that computer-based support helps (effect 0.46, medium). But support that faded did **no better** than support that did not. Few of those studies used fading, so this is not proof that it is useless. In contrast, two small experiments with a Cognitive Tutor found that fading worked examples helped when it **adapted to each student**, compared with a fixed schedule.

### Spacing and retrieval practice
"Spacing" means coming back later instead of repeating at once. "Retrieval practice" means recalling something instead of rereading it. This is the strongest evidence in this document.
- After one week, students who tested themselves remembered 61% of a text. Those who reread it remembered 40%. After five minutes, rereading looked better.
- With more than 1,350 people learning facts, the best gap depended on how long they needed to remember. It was about 20 to 40% of a one-week delay, and 5 to 10% of a one-year delay.
- In 10,514 employees doing workplace training, longer gaps also suited longer retention.
- Most of this concerns facts. A review of 63 studies found the benefit depends on the type of task, and that weaker studies showed bigger effects.

**Are 2 and 6 weeks right?** They are reasonable, not proven. By the figures above, a 2 to 6 week gap suits remembering something for several months to a year. No study was found that tests exactly these gaps on judgement tasks like reviewing a workpaper.

**What it means for Groundwork**
- Ask **one** guiding question. If it fails, move on and address the mistake. Never ask a second similar question.
- "Short on time" is fine. Skipping every hint, quickly and repeatedly, is worth showing to the junior only.
- Fading (M6.7) should adapt to evidence, as planned, but it is a guess to be tested, not a known win.
- Spaced practice (M6.5, M6.8) deserves **more** weight than fading.

**Sources:** [Koedinger and Aleven 2007](https://doi.org/10.1007/s10648-007-9049-0) (abstract) · [Aleven et al. 2016](https://doi.org/10.1007/s40593-015-0089-1) (abstract) · [stuck students and AI tutors, 2026](https://arxiv.org/abs/2609.38346) (abstract and key results) · [Baker et al. 2004](https://learninganalytics.upenn.edu/ryanbaker/p383-baker-rev.pdf) (full text) · [last hints as worked examples](https://www.cmu.edu/dietrich/philosophy/docs/scheines/Shih_Koedinger_Scheines_2008_EDM.pdf) (abstract and introduction) · [review of 144 experiments](https://pmc.ncbi.nlm.nih.gov/articles/PMC5347356/) (fading sections) · [adaptive fading](https://doi.org/10.1007/s11251-009-9107-8) (abstract) · [Roediger and Karpicke 2006](https://pubmed.ncbi.nlm.nih.gov/16507066/) (abstract; the percentages come from the [university's summary](https://source.washu.edu/2006/03/repeated-testtaking-better-for-retention-than-repeated-studying/), seen as a search result) · [Cepeda et al. 2008](https://pubmed.ncbi.nlm.nih.gov/19076480/) (abstract) · [workplace spacing data](https://www.yorku.ca/ncepeda/publications/KWWR2019.pdf) (abstract and parts) · [review of 63 studies](https://www.gwern.net/docs/spaced-repetition/1999-donovan.pdf) (abstract)

## 5. Bayesian Knowledge Tracing, or a simple error rate?

**In plain words.** Bayesian Knowledge Tracing (BKT) keeps a running guess of whether a person has learned a skill, and updates it after each answer. It uses four numbers per skill: the chance they knew it at the start, the chance they learn it at each try, the chance of a lucky guess, and the chance of a slip (getting it wrong although they know it). It was built in the 1990s to decide which exercise a student should get next.

**Known problem.** Quite different sets of those four numbers can fit the same data equally well, so their meaning can be shaky. On the other side, one comparison found that simple, explainable models like an extended BKT predict about as well as deep neural networks.

**Is a simple error rate with a range defensible? Yes, for this use.**
- BKT needs plenty of answers per skill to set its numbers. Groundwork will have a few checks a month.
- Its output ("73% likely to have learned it") is hard for a junior to check or dispute.
- A well-known statistics paper recommends the Wilson range, which Groundwork uses, for small samples.

**What a simple rate cannot do**
- It treats old and new checks in the period alike, so it lags behind someone learning fast.
- It ignores difficulty. "Per opportunity" corrects for how **many** checks there were, not how **hard** they were.
- It assumes checks are independent. Four checks in one email are not. If checks in the same email are even mildly alike, 20 checks can carry the information of about 12 or 13. The range for 3 problems in 20 would then be roughly 5 to 38%, not 6 to 32%. (My illustration, assuming 4 checks per email and a correlation of 0.2.)
- Checker mistakes shift the rate. The range does not include them.

**What it means for Groundwork.** Keep the simple rate. Say that the range is the **least** uncertainty, not all of it. Consider also requiring a minimum number of different work items, not only 5 checks.

**Sources:** [Corbett and Anderson](https://link.springer.com/article/10.1007/BF01099821) (abstract) · [problems with fitting BKT](https://learninganalytics.upenn.edu/ryanbaker/paper_143.pdf) (abstract and introduction) · [How deep is knowledge tracing?](https://arxiv.org/abs/1604.02416) (abstract) · [Brown, Cai and DasGupta 2001](https://doi.org/10.1214/ss/1009213286) (search result)

## 6. ChatGPT study mode and Claude's learning mode

**These were not tried.** They need an account. This is only what the companies' own pages say, so nothing here says how well they work.

| | ChatGPT study mode | Claude's learning mode |
|---|---|---|
| What it does | Guiding questions, hints, layered explanations, quizzes with feedback | Asks how you would approach the problem, asks for your evidence, points to the main principle, offers templates |
| Does it hold back answers? | Usually, but it can give a direct answer | It says it guides instead of answering at once |
| How it works | At launch: instructions written with teachers, not a specially trained model. OpenAI warned of uneven behaviour | Not explained on the page read |
| Can you turn it off? | Yes, unless a school requires it | Not stated on the page read |
| Reports to a manager or teacher? | None described | None described |

Claude Code, a programming tool, also has a "Learning" style. It explains its choices and leaves small pieces of code for the person to write.

**What it means for Groundwork.** Asking instead of telling is now a free, standard feature. It is not what makes Groundwork different. The difference is checking real work against the firm's own rules, prepared hints, and an honest record over time. Both companies also show that instructions alone behave unevenly, which supports the leak guard.

**Sources:** [OpenAI help page](https://help.openai.com/en/articles/11780217-chatgpt-study-mode-faq) · [OpenAI launch post](https://openai.com/index/chatgpt-study-mode/) · [Claude for Education](https://www.anthropic.com/news/introducing-claude-for-education) · [Claude Code output styles](https://code.claude.com/docs/en/output-styles) (all read through a tool that summarises pages, except the last)

## 7. EU AI Act

**This is not legal advice.** It is a reading of the law by a non-lawyer.

**Is it high-risk?** Annex III, point 4 lists AI used to recruit or select people, to make decisions on promotion or ending contracts, or to monitor and evaluate how people perform at work. Three parts of Groundwork need separate answers:

| Part | Likely answer | Why |
|---|---|---|
| Coaching that only the junior sees | Probably **not** high-risk | The Commission's draft guidelines exclude tools that support workers and flag issues only to them, not to the employer |
| Monthly skill rates for managers | **Very probably high-risk** | It evaluates the quality of a person's work and shows it to the employer. The draft says this counts even if pay or contract terms are not affected |
| Readiness report for hiring or keeping an intern | **Very probably high-risk** | It feeds a decision about someone's job. The draft also says training results that feed appraisals or promotion are covered |

- **Leaving out a hiring recommendation does not avoid this.** Evaluating performance is enough by itself.
- There are exceptions for minor or preparatory tasks. They never apply when the system does "profiling", meaning automated evaluation of a person, including their performance at work. A skill rate per junior looks like exactly that.
- Software that only follows rules written by people may fall outside the definition of AI. Groundwork mixes such rules with AI-judged ones, so do not rely on this.
- The guidelines are a **draft** from May 2026 and are not binding. No final version was found.

**What would follow**
- **For whoever supplies the system:** risk management, data quality, technical documentation, logging, clear instructions, human oversight, tested accuracy, a quality system, a self-run conformity check (no outside body needed for point 4), CE marking, registration in an EU database, and monitoring after launch.
- **For the firm using it:** follow the instructions, assign trained people to oversee it, watch how it works, keep logs for at least six months, and **tell workers and their representatives before using it**.
- **For the junior:** a right to an explanation when a decision based on the system seriously affects them.
- **Whatever the risk level:** people must be told they are dealing with an AI unless it is obvious. Reading emotions at work is banned, with narrow exceptions, so never infer mood or stress from a junior's writing.

**When it applies.** The dates were postponed. Regulation (EU) 2026/1744 was signed on 8 July 2026 and has been in force since 27 July 2026.

| Rule | Date |
|---|---|
| Banned practices | since 2 February 2025 |
| General start date, including telling people they are using an AI | since 2 August 2026 |
| **High-risk rules for Annex III, including employment** | **2 December 2027** (was 2 August 2026) |
| High-risk rules for AI built into regulated products | 2 August 2028 |

**What it means for Groundwork.** A fictional firm with no real staff is a demo, so this is a design check, not a duty. Keep the coaching part usable **without** the manager part. That is the cleanest legal line, and it fits the promise to juniors.

**Sources:** [AI Act, Regulation (EU) 2024/1689](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng) and the [2026 amendment](https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng) (relevant articles read in the official text from the EU Publications Office) · [draft guidelines on high-risk systems](https://digital-strategy.ec.europa.eu/en/library/draft-commission-guidelines-classification-high-risk-ai-systems) (employment section, points 238 to 278, read in part)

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

## What should change in the design or plan

1. **Test against "show a good example", not only against "no help".** The best writing evidence says examples teach well with less effort. In M9.4, make the comparison group see a corrected version of their own work with a short reason. If coaching does not win, say so. *(Lira et al.; moderate evidence, not peer reviewed)*
2. **Make level 3 a proper worked example.** Show the corrected version, say why, then have the junior apply it to the next case alone. Do not treat reaching level 3 as failure in the wording juniors see. *(Lira et al.; last-hint study)*
3. **Write the hints before relying on the model.** For each rule, add the usual mistakes and a hint for each. Today a rule has one good and one bad example, and its optional `hints` field is there to help the checker, not the mentor. This is the largest known difference between the tutor that was safe and the one that did harm. It changes the playbook contract, so it needs a decision. *(Bastani et al.; good evidence, though the parts were not tested separately)*
4. **One question, then move on.** If the guiding question fails, go to the pointer and name the mistake. Never ask a second similar question. *(2026 chemistry tutor; not a controlled test)*
5. **Judge success by later work without help.** "Fixed after a hint" is a practice result, and practice results misled everyone in Bastani's study. Lead with M6.8: is the same rule followed next time, and after weeks? *(Bastani et al.; retrieval research; strong)*
6. **Put spaced practice ahead of fading.** Spacing has strong evidence. Fading has mixed evidence. Keep 2 and 6 weeks as starting values, not as facts. *(Topic 4)*
7. **Keep the coach separable from the manager side.** Make it possible to run Groundwork with nothing shown to managers. If the manager side is on, plan for telling workers first, a named person who oversees it, logs, and explanations. *(AI Act; draft guidelines)*
8. **Be more careful with the range.** State that checks from the same email are related and that checker mistakes are not included. Consider a minimum number of different work items. *(Topic 5)*
9. **Watch for clicking through, and tell only the junior.** Rapid jumps to the answer are a warning sign. Slow reading of the answer is not. Weaker juniors are the most likely to do it, so the message should be supportive. *(Baker et al.; a link, small numbers)*
10. **Expect little use unless it fits the work.** Access was not enough in the Khanmigo trial. Measure how often juniors open a finding and act on it. *(Khanmigo trial; good evidence, children)*

**Being blunt.** Most of this evidence is about school maths. The evidence closest to emails favours showing over asking. No study found here tests workpapers. If M9.4 is skipped, Groundwork can be shown to be accurate and careful, but not to teach.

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
