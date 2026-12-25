/**
 * A skill's problem rate over the finished months: a dot, its likely range as a bar, and a
 * line between neighbouring months. A month without a rate stays empty, and no line crosses
 * it. One neutral colour, because no rate is "good" or "bad" by colour. The same numbers are
 * in the chart's name for screen readers, in a tooltip, and in the table under it.
 */
import { useTranslation } from "react-i18next";
import { monthName } from "@/dates";
import { type Month, sayMonth } from "./sentences";

const WIDTH = 340;
const HEIGHT = 116;
const LEFT = 38;
const TOP = 10;
const BOTTOM = 90;
const y = (rate: number) => BOTTOM - rate * (BOTTOM - TOP);

type Point = { month: string; x: number; rate: number; low: number; high: number };

/** Neighbouring months that all have a rate. */
export function runsOf(months: readonly Month[], x: (index: number) => number): Point[][] {
  const runs: Point[][] = [[]];
  months.forEach(({ month, rate, range }, index) => {
    if (rate === null || !range) runs.push([]);
    else runs.at(-1)?.push({ month, x: x(index), rate, ...range });
  });
  return runs.filter((run) => run.length > 0);
}

type Props = { months: readonly Month[]; recorded?: readonly string[] | undefined };

export function MonthChart({ months, recorded }: Props) {
  const { t } = useTranslation();
  const slot = (WIDTH - LEFT) / months.length;
  const x = (index: number) => LEFT + slot * (index + 0.5);
  const say = (month: Month) =>
    t("progress.chart.month", {
      month: monthName(month.month),
      numbers: sayMonth(t, month, recorded),
    });
  const runs = runsOf(months, x);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={t("progress.chart.name", { months: months.map(say).join("; ") })}
      className="w-full max-w-md fill-muted-foreground text-[11px]"
    >
      {[0, 0.5, 1].map((rate) => (
        <g key={rate}>
          <line x1={LEFT} x2={WIDTH} y1={y(rate)} y2={y(rate)} className="stroke-border" />
          <text x={LEFT - 6} y={y(rate) + 4} textAnchor="end">
            {t("progress.chart.percent", { value: rate * 100 })}
          </text>
        </g>
      ))}
      {runs.flat().map(({ month, x, low, high }) => (
        <line
          key={month}
          x1={x}
          x2={x}
          y1={y(low)}
          y2={y(high)}
          strokeWidth={8}
          className="stroke-muted-foreground/35"
        />
      ))}
      {runs
        .filter((run) => run.length > 1)
        .map((run) => (
          <polyline
            key={run[0]?.month}
            points={run.map(({ x, rate }) => `${x},${y(rate)}`).join(" ")}
            strokeWidth={2}
            strokeLinejoin="round"
            className="fill-none stroke-foreground"
          />
        ))}
      {runs.flat().map(({ month, x, rate }) => (
        <circle
          key={month}
          cx={x}
          cy={y(rate)}
          r={4.5}
          strokeWidth={2}
          className="fill-foreground stroke-card"
        />
      ))}
      {months.map((month, index) => (
        <g key={month.month}>
          <text x={x(index)} y={HEIGHT - 8} textAnchor="middle">
            {monthName(month.month, "short")}
          </text>
          <rect
            x={x(index) - slot / 2}
            width={slot}
            height={HEIGHT}
            className="fill-transparent hover:fill-foreground/5"
          >
            <title>{say(month)}</title>
          </rect>
        </g>
      ))}
    </svg>
  );
}
