# Measuring skill

Part of [background.md](../background.md).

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
