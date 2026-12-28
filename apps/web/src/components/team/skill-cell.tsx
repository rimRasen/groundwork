/**
 * One junior's month in one skill, for the team's table (M7.2). Everything in it is also on
 * the junior's own page. The four kinds of cell differ in words and in shape, not by colour.
 */
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { monthName } from "@/dates";
import { cn } from "@/lib/utils";
import { MonthLine } from "../progress/month-line";
import { hasMonths, hasNumbers } from "../progress/progress";
import {
  type Estimate,
  explainFinishedMonth,
  sayNumbers,
  trendSentence,
} from "../progress/sentences";

/** Without an estimate, the skill wasn't recorded for this junior in this month. */
const kindOf = (estimate: Estimate | undefined) => {
  if (!estimate) return "not-recorded";
  if (estimate.range) return "numbers";
  return estimate.opportunities > 0 ? "too-few" : "no-checks";
};
const SHAPES = {
  "not-recorded":
    "bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_7px)] p-2",
  "no-checks": "p-2",
  "too-few": "rounded-md border border-dashed border-muted-foreground p-2",
  numbers: "rounded-md border bg-card p-2",
};

type Props = {
  estimate: Estimate | undefined;
  /** For people who reach a label without the table around it. */
  skill: string;
  name: string;
};

export function SkillCell({ estimate, skill, name }: Props) {
  const { t } = useTranslation();
  const kind = kindOf(estimate);
  return (
    <div data-cell={kind} className={cn("grid content-start gap-1.5", SHAPES[kind])}>
      {estimate ? (
        <Numbers estimate={estimate} of={t("team.grid.of", { skill, name })} />
      ) : (
        <p className="w-fit bg-background px-1 text-muted-foreground">
          {t("progress.short.notRecorded")}
        </p>
      )}
    </div>
  );
}

function Numbers({ estimate, of }: { estimate: Estimate; of: string }) {
  const { t } = useTranslation();
  const { range, problems, opportunities, months, trend } = estimate;
  const { label, sentences } = explainFinishedMonth(t, estimate);
  const heading = range ? label : sayNumbers(t, estimate);
  const isNamed = trend.label === "improving" || trend.label === "slipping";
  return (
    <>
      {hasNumbers(estimate) ? (
        <details className="group">
          <summary className="cursor-pointer font-medium underline-offset-4 hover:underline">
            <span data-label>{heading}</span>
            <span className="sr-only">{of}</span>
          </summary>
          <div className="mt-2 grid gap-2 border-b pb-2 text-xs">
            {sentences
              .filter((sentence) => sentence !== heading)
              .map((sentence) => (
                <p key={sentence}>{sentence}</p>
              ))}
            <ul className="grid gap-1">
              {months
                .filter(({ rate }) => rate !== null)
                .map((month) => (
                  <li key={month.month}>
                    {t("progress.chart.month", {
                      month: monthName(month.month),
                      numbers: sayNumbers(t, month),
                    })}
                  </li>
                ))}
            </ul>
          </div>
        </details>
      ) : (
        <p className="text-muted-foreground">{heading}</p>
      )}
      {range && <p className="text-xs">{t("team.grid.counts", { problems, opportunities })}</p>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {hasMonths(estimate) && <MonthLine months={months} />}
        {isNamed ? (
          <Badge variant="outline" className="border-foreground">
            {t(`progress.trendLabel.${trend.label}`)}
          </Badge>
        ) : (
          // Without a rate this month, a trend that can't be known goes without saying.
          (range || trend.label === "no_clear_change") && (
            <p className="min-w-16 flex-1 text-xs text-muted-foreground">
              {trendSentence(t, trend)}
            </p>
          )
        )}
      </div>
    </>
  );
}
