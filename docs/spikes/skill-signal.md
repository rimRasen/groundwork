# Spike: can the skill numbers be trusted?

**Question:** do the trend and band labels in [skill-model.md](../design/skill-model.md) say true things about a junior at the amounts of evidence a month really gives?

**Answer:** the rates and likely ranges are fine. The **trend label is not**, and the **band** is weak below about 20 checks. D-018 adopted the guarded trend below. Its band rule turned out to have a flaw (table D), still to be settled before M6.2.

**Method:** exact binomial sums, no random numbers: `pnpm --filter @groundwork/api exec tsx ../../spikes/skill-signal/simulate.ts`. `n` is the number of checks of one skill in each month. It assumes checks are independent; real work is lumpier, so real results would be somewhat worse.

## A. Nothing changed, but the label says it did
Chance of showing "improving" or "slipping" when the junior's true rate is the same in both months. Decided rule (10 points or more) → guarded rule (below).

| True problem rate | n = 5 | n = 10 | n = 20 | n = 40 |
|---|---|---|---|---|
| 10% | 54% → 1% | 69% → 5% | 42% → 10% | 19% → 8% |
| 20% | 68% → 4% | 78% → 9% | 55% → 10% | 33% → 10% |
| 40% | 75% → 10% | 82% → 11% | 63% → 9% | 42% → 9% |

With 5 checks, one email moves the rate by 20 points, so a 10-point rule reacts to a single mistake. That is close to the per-incident alert the project promises never to send.

## B. A real improvement, and whether the label notices

| Real change | n = 5 | n = 10 | n = 20 | n = 40 |
|---|---|---|---|---|
| 50% to 15% | 82% → 30% | 94% → 53% | 98% → 79% | 100% → 97% |
| 40% to 20% | 64% → 14% | 78% → 25% | 81% → 41% | 87% → 64% |
| 30% to 20% | 50% → 7% | 60% → 12% | 57% → 18% | 55% → 28% |

The guard has a price: small real changes go unlabelled until there is more evidence. The decided rule's higher numbers here are not skill at noticing; it says "changed" most of the time either way.

## C. The band shown is not the true band

| True rate (band) | n = 5 | n = 10 | n = 20 | n = 40 |
|---|---|---|---|---|
| 5% (strong) | 23% | 9% | 8% | 5% |
| 20% (developing) | 59% | 50% | 29% | 12% |
| 40% (needs work) | 34% | 38% | 25% | 13% |

## D. What the band label says under D-018
Chance that a single band is shown → chance if up to two neighbouring bands could be named ("Strong or Developing").

| True rate (band) | n = 5 | n = 10 | n = 20 | n = 40 |
|---|---|---|---|---|
| 5% (strong) | 0% → 2% | 0% → 61% | 0% → 93% | 13% → 100% |
| 20% (developing) | 1% → 26% | 1% → 43% | 0% → 58% | 0% → 100% |
| 40% (needs work) | 9% → 66% | 17% → 84% | 24% → 95% | 43% → 100% |
| 60% (needs work) | 34% → 91% | 63% → 99% | 87% → 100% | 99% → 100% |

"Needs work" can appear from 5 checks, "Strong" only from 25 and "Developing" only from 44. In a normal month the only label anyone would see is the negative one. Naming up to two bands fixes that: "Strong or Developing" can appear from 7 clean checks, and "early signal" is kept for ranges that touch all three.

## Recommendation (D-018)
1. **Guarded trend:** say "improving" or "slipping" only when the rate moved at least 10 points **and** the 90% range of the change (Newcombe's method, built from the two Wilson ranges) excludes zero. Otherwise: "no clear change yet".
2. **Compare longer periods** when months are thin: the last 3 months against the 3 before.
3. **Bands only when the evidence supports one:** if the likely range covers more than one band, show the range and "early signal", not a band. Table D shows why this needs a fix.
4. The minimum of 5 stays for showing a rate with its range.

## Limits
A calculation, not data from people. It does not cover checker mistakes, which add false problems to AI-judged rules (D-019).
