/** How likely a number of hits is, calculated exactly. For the tests that use chance. */

/** The chance of 0, 1, 2, ... hits when each has its own chance. */
export const distribution = (chances: readonly number[]) =>
  chances.reduce(
    (before, chance) =>
      Array.from(
        { length: before.length + 1 },
        (_, k) => (before[k] ?? 0) * (1 - chance) + (before[k - 1] ?? 0) * chance,
      ),
    [1],
  );

/** The most hits to expect, but for 1 time in 1,000. */
export function mostOf(chances: readonly number[]): number {
  let left = 1;
  return distribution(chances).findIndex((chance) => {
    left -= chance;
    return left < 0.001;
  });
}
