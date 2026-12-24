export type Range = { low: number; high: number };

/** For a 90% range. */
const Z = 1.645;

/** The 90% Wilson score interval, as in docs/design/skill-model.md. `total` is above 0. */
export function wilson(count: number, total: number): Range {
  const rate = count / total;
  const scale = 1 + Z ** 2 / total;
  const centre = (rate + Z ** 2 / (2 * total)) / scale;
  const half = (Z * Math.sqrt((rate * (1 - rate)) / total + Z ** 2 / (4 * total ** 2))) / scale;
  // With none the lower end is exactly 0, and with all the upper end is exactly 1.
  return {
    low: count === 0 ? 0 : centre - half,
    high: count === total ? 1 : centre + half,
  };
}
