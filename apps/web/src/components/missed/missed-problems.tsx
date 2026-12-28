/**
 * On the page of a piece of work: what was reported about it, by the junior or by a manager,
 * and a way to report something. The junior sees every report (D-013).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { LoadError } from "@/components/load-error";
import { playbookQuery } from "@/components/playbook/rules";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import type { Check } from "@/components/work/use-check";
import type { AnyWork } from "@/components/work/work-items";
import { listOf, utcDate } from "@/dates";
import { type Report, reportsQuery } from "./queries";
import { ReportMissed } from "./report-missed";

type Props = {
  workItemId: string;
  /** The work as it was checked. */
  work: AnyWork;
  check: Check;
  /** The text on the page is the one the check read. */
  isChecked: boolean;
};

export function MissedProblems({ workItemId, work, check, isChecked }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const { view } = check;
  const query = reportsQuery(workItemId);
  const { data: reports, error, refetch } = useQuery({ ...query, enabled: view !== undefined });
  const { news, onDone } = useNews(() =>
    queryClient.invalidateQueries({ queryKey: query.queryKey }),
  );
  if (!view) return null;
  return (
    <section
      tabIndex={-1}
      aria-labelledby={id}
      data-missed-problems
      className="grid justify-items-start gap-2 border-t pt-4 text-sm outline-none"
    >
      <h2 id={id} className="font-semibold">
        {t("missed.mine.title")}
      </h2>
      {news}
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      <p>{t("missed.mine.about")}</p>
      {view.lessHelp.length > 0 && <p>{t("missed.mine.lessHelp")}</p>}
      {view.status === "done" && isChecked ? (
        <ReportMissed
          trigger={<Button variant="outline">{t("missed.report.open")}</Button>}
          work={work}
          about={t("missed.mine.who")}
          send={({ ...report }) =>
            answer(
              api["work-items"][":id"]["missed-problems"].$post({
                param: { id: workItemId },
                json: { ...report, revision: view.revision },
              }),
            )
          }
          onDone={(message) => void onDone(message)}
        />
      ) : (
        <p className="text-muted-foreground">{t("missed.mine.notYet")}</p>
      )}
      {reports && reports.length > 0 && (
        <ul className="grid w-full gap-3">
          {reports.map((report) => (
            <OneReport key={report.id} report={report} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Leads here from another part of the page. */
export function goToMissedProblems() {
  const section = document.querySelector<HTMLElement>("[data-missed-problems]");
  section?.focus();
  section?.scrollIntoView?.({ block: "center" });
}

function OneReport({ report }: { report: Report }) {
  const { t } = useTranslation();
  const { data: playbook } = useQuery(playbookQuery);
  const { status, note, quote, span, rule } = report;
  const day = utcDate(report.reportedOn);
  const who = report.isMine
    ? t("missed.mine.byMe", { day })
    : report.reporter
      ? t("missed.mine.byManager", { name: report.reporter, day })
      : t("missed.mine.byFormer", { day });
  const title = playbook?.rules.find(({ id }) => id === rule)?.rule.title ?? rule;
  const place = quote
    ? t("missed.quote", { text: quote })
    : span && "cells" in span
      ? t("work.check.places.cells", { count: span.cells.length, cells: listOf(span.cells) })
      : undefined;
  return (
    <li className="grid gap-1 rounded-md border p-3 wrap-anywhere">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="font-medium">{who}</span>
        <Badge variant="outline">{t(`missed.mine.states.${status}`)}</Badge>
      </div>
      {place && <p>{t("missed.mine.place", { place })}</p>}
      {title && <p>{t("missed.mine.rule", { title })}</p>}
      {note ? (
        <p className="whitespace-pre-wrap">{t("missed.quote", { text: note })}</p>
      ) : (
        <p className="text-muted-foreground">{t("missed.mine.textGone")}</p>
      )}
    </li>
  );
}
