/**
 * The months of `MonthChart`, small enough for a table's cell and without words: a dot per
 * month, its likely range as a bar, on a scale from 0% to 100%. One neutral colour. Hidden
 * from screen readers, so the numbers have to stand beside it as text.
 */
import { runsOf } from "./month-chart";
import type { Month } from "./sentences";

const SLOT = 15;
const TOP = 4;
const BOTTOM = 40;
const y = (rate: number) => BOTTOM - rate * (BOTTOM - TOP);

export function MonthLine({ months }: { months: readonly Month[] }) {
  const width = months.length * SLOT;
  const runs = runsOf(months, (index) => (index + 0.5) * SLOT);
  return (
    <svg
      viewBox={`0 0 ${width} ${BOTTOM + TOP}`}
      width={width}
      height={BOTTOM + TOP}
      aria-hidden="true"
    >
      {[0, 1].map((rate) => (
        <line key={rate} x2={width} y1={y(rate)} y2={y(rate)} className="stroke-border" />
      ))}
      {runs.flat().map(({ month, x, low, high }) => (
        <line
          key={month}
          x1={x}
          x2={x}
          y1={y(low)}
          y2={y(high)}
          strokeWidth={5}
          className="stroke-muted-foreground/35"
        />
      ))}
      {runs.map((run) => (
        <polyline
          key={run[0]?.month}
          points={run.map(({ x, rate }) => `${x},${y(rate)}`).join(" ")}
          strokeWidth={1.5}
          className="fill-none stroke-foreground"
        />
      ))}
      {runs.flat().map(({ month, x, rate }) => (
        <circle key={month} cx={x} cy={y(rate)} r={2.5} className="fill-foreground" />
      ))}
    </svg>
  );
}
