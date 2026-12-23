# AI, learning and critical thinking

Part of [background.md](../background.md).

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
