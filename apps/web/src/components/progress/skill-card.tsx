/** One skill: its label, numbers, trend and months, and what they mean. */
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { monthName } from "@/dates";
import { MonthChart } from "./month-chart";
import { hasMonths, hasNumbers } from "./progress";
import {
  type Estimate,
  explainEstimate,
  explainFinishedMonth,
  isWithoutPeriods,
  type Month,
  sayMonth,
  sayNumbers,
  trendSentence,
} from "./sentences";

type Props = {
  estimate: Estimate;
  /** For numbers of a finished month: the months that were recorded. Without it they are live. */
  recorded?: readonly string[] | undefined;
};

export function SkillCard({ estimate, recorded }: Props) {
  const { t } = useTranslation();
  const { skill, range, trend, months } = estimate;
  const { label, sentences } = (recorded ? explainFinishedMonth : explainEstimate)(t, estimate);
  const id = `skill-${skill.id}`;
  const doubt = isWithoutPeriods(trend) ? trendSentence(t, trend) : null;
  const drawn = hasMonths(estimate);
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 content-start gap-3 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="font-semibold">
          {skill.name}
        </h3>
        <Badge variant="outline">{label}</Badge>
      </div>
      {range ? (
        <>
          <p className="text-sm">{sayNumbers(t, estimate)}</p>
          <dl className="flex flex-wrap gap-x-2 text-sm">
            <dt className="text-muted-foreground">{t("progress.trendHeading")}</dt>
            <dd className="font-medium">{t(`progress.trendLabel.${trend.label}`)}</dd>
          </dl>
          {/* The chart can seem to say something else, so this doesn't wait to be unfolded. */}
          {doubt && <p className="text-sm">{doubt}</p>}
        </>
      ) : (
        // Without a rate the whole explanation is one sentence, so nothing needs unfolding.
        sentences.map((sentence) => (
          <p key={sentence} className="text-sm text-muted-foreground">
            {sentence}
          </p>
        ))
      )}
      {drawn && (
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{t("progress.chart.caption")}</p>
          <MonthChart months={months} recorded={recorded} />
        </div>
      )}
      {hasNumbers(estimate) && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer underline underline-offset-4">
            {t(range ? "progress.explain" : "progress.byMonth")}
          </summary>
          <div className="mt-2 grid gap-2">
            {range &&
              sentences
                .filter((sentence) => sentence !== doubt)
                .map((sentence) => <p key={sentence}>{sentence}</p>)}
            <Months months={months} recorded={recorded} />
          </div>
        </details>
      )}
    </section>
  );
}

/** The chart's numbers as a table. */
function Months({ months, recorded }: { months: readonly Month[] } & Pick<Props, "recorded">) {
  const { t } = useTranslation();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("progress.chart.heading")}</TableHead>
          <TableHead>{t("progress.chart.numbers")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {months.map((month) => (
          <TableRow key={month.month}>
            <TableHead scope="row">{monthName(month.month)}</TableHead>
            <TableCell className="whitespace-normal">{sayMonth(t, month, recorded)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
