/**
 * How often do the skill model's trend and band labels (docs/design/skill-model.md) say
 * something that isn't true? Exact binomial sums, no random numbers, so every run prints
 * the same tables. Throwaway spike: nothing imports this.
 * Run: `pnpm --filter @groundwork/api exec tsx ../../spikes/skill-signal/simulate.ts`
 */
const Z = 1.645; // 90% interval, as in the skill model

function binomial(n: number, p: number): number[] {
  const out: number[] = [];
  let coefficient = 1;
  for (let k = 0; k <= n; k++) {
    out.push(coefficient * p ** k * (1 - p) ** (n - k));
    coefficient = (coefficient * (n - k)) / (k + 1);
  }
  return out;
}

function wilson(k: number, n: number): [number, number] {
  const rate = k / n;
  const denominator = 1 + Z ** 2 / n;
  const centre = (rate + Z ** 2 / (2 * n)) / denominator;
  const half = (Z * Math.sqrt((rate * (1 - rate)) / n + Z ** 2 / (4 * n ** 2))) / denominator;
  return [centre - half, centre + half];
}

type Trend = "improving" | "slipping" | "steady";

/** The decided rule: 10 points or more, whatever the evidence. */
function currentTrend(before: number, after: number, n: number): Trend {
  const points = Math.round(((after - before) / n) * 1000) / 10;
  return points <= -10 ? "improving" : points >= 10 ? "slipping" : "steady";
}

/** Proposed: the same 10 points, and the 90% range of the change (Newcombe) excludes zero. */
function guardedTrend(before: number, after: number, n: number): Trend {
  const trend = currentTrend(before, after, n);
  if (trend === "steady") return trend;
  const [b, a] = [before / n, after / n];
  const [bLow, bHigh] = wilson(before, n);
  const [aLow, aHigh] = wilson(after, n);
  const low = a - b - Math.hypot(a - aLow, bHigh - b);
  const high = a - b + Math.hypot(aHigh - a, b - bLow);
  return low > 0 || high < 0 ? trend : "steady";
}

function chance(
  n: number,
  pBefore: number,
  pAfter: number,
  rule: typeof currentTrend,
  wanted: Trend[],
): number {
  const before = binomial(n, pBefore);
  const after = binomial(n, pAfter);
  let total = 0;
  for (const [i, x] of before.entries())
    for (const [j, y] of after.entries()) if (wanted.includes(rule(i, j, n))) total += x * y;
  return total;
}

const pct = (value: number) => `${Math.round(value * 100)}%`;
const sizes = [5, 10, 20, 40];
const row = (cells: string[]) => console.log(`| ${cells.join(" | ")} |`);

console.log(
  "\nA. No real change: chance of an 'improving' or 'slipping' label (decided rule → guarded)",
);
row(["true rate", ...sizes.map((n) => `n = ${n}`)]);
for (const p of [0.1, 0.2, 0.4])
  row([
    pct(p),
    ...sizes.map((n) =>
      [currentTrend, guardedTrend]
        .map((rule) => pct(chance(n, p, p, rule, ["improving", "slipping"])))
        .join(" → "),
    ),
  ]);

console.log("\nB. Real improvement: chance it is labelled 'improving' (decided rule → guarded)");
row(["real change", ...sizes.map((n) => `n = ${n}`)]);
for (const [from, to] of [
  [0.5, 0.15],
  [0.4, 0.2],
  [0.3, 0.2],
] as const)
  row([
    `${pct(from)} to ${pct(to)}`,
    ...sizes.map((n) =>
      [currentTrend, guardedTrend]
        .map((rule) => pct(chance(n, from, to, rule, ["improving"])))
        .join(" → "),
    ),
  ]);

console.log("\nC. Chance the band shown is not the true band");
const band = (rate: number) => (rate <= 0.1 ? "strong" : rate <= 0.3 ? "developing" : "needs work");
row(["true rate (band)", ...sizes.map((n) => `n = ${n}`)]);
for (const p of [0.05, 0.2, 0.4])
  row([
    `${pct(p)} (${band(p)})`,
    ...sizes.map((n) =>
      pct(binomial(n, p).reduce((sum, x, k) => (band(k / n) === band(p) ? sum : sum + x), 0)),
    ),
  ]);

console.log("\nD. What the band label says: one band only / one or two bands");
const bandsCovered = (k: number, n: number) => {
  const names = ["strong", "developing", "needs work"];
  const [low, high] = wilson(k, n);
  return names.slice(names.indexOf(band(low)), names.indexOf(band(high)) + 1);
};
row(["true rate (band)", ...sizes.map((n) => `n = ${n}`)]);
for (const p of [0.05, 0.2, 0.4, 0.6])
  row([
    `${pct(p)} (${band(p)})`,
    ...sizes.map((n) =>
      [1, 2]
        .map((most) =>
          pct(
            binomial(n, p).reduce(
              (sum, x, k) => (bandsCovered(k, n).length <= most ? sum + x : sum),
              0,
            ),
          ),
        )
        .join(" / "),
    ),
  ]);

console.log("\nFewest checks at which each label can appear");
const fewest = new Map<string, string>();
for (let n = 5; n <= 100; n++)
  for (let k = 0; k <= n; k++) {
    const label = bandsCovered(k, n).join(" or ");
    if (!fewest.has(label)) fewest.set(label, `${k} of ${n}`);
  }
for (const [label, evidence] of fewest) row([label, evidence]);
