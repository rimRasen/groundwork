import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { JumpTo } from "@/components/jump-to";
import { LoadError } from "@/components/load-error";
import { OnThisPage } from "@/components/on-this-page";
import { PageTitle } from "@/components/page-title";
import { AnswerQuestions } from "@/components/questions/answer";
import { AskAboutNumber } from "@/components/questions/ask";
import { SeenBy } from "@/components/questions/seen-by";
import { MyComments } from "@/components/reports/my-comments";
import { NextStep } from "@/components/reports/next-step";
import { Paper } from "@/components/reports/paper";
import { type Report, reportQuery } from "@/components/reports/queries";
import { partId, REPORT_PARTS, ReportView } from "@/components/reports/report-view";
import { monthsText } from "@/components/reports/words";
import { onlyFor } from "@/session";

/** One report. Both read the same; what only one of them can do stands below it. */
export const Route = createFileRoute("/_signed-in/reports/$id")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior", "manager"),
  component: ReportPage,
});

function ReportPage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const { data: report, error, refetch, dataUpdatedAt } = useQuery(reportQuery(id));
  const isGone = error instanceof ApiError && error.code === "report_not_found";
  return (
    <div className="grid gap-4">
      <Link to="/reports" className="w-fit text-sm underline underline-offset-4 print:hidden">
        {t("reports.back")}
      </Link>
      {isGone && (
        <>
          <PageTitle tab={t("reports.notFound")}>{t("reports.notFound")}</PageTitle>
          <p className="max-w-3xl">{t("reports.notFoundAbout")}</p>
        </>
      )}
      {error && !isGone && !report && <LoadError error={error} onRetry={() => void refetch()} />}
      {!report && !error && <p>{t("reports.opening")}</p>}
      {report && !isGone && <Shown key={id} report={report} readAt={dataUpdatedAt} />}
    </div>
  );
}

const titleOf = (t: TFunction, part: (typeof REPORT_PARTS)[number]) => {
  if (part === "notes" || part === "how") return t(`reports.${part}.title`);
  return part === "limits" ? t("managerView.limits.title") : t(`reports.sections.${part}`);
};

function Shown({ report, readAt }: { report: Report; readAt: number }) {
  const { t } = useTranslation();
  const { person } = Route.useRouteContext();
  const isManager = person.role === "manager";
  const { junior, to: month } = report;
  const mine = useRef<HTMLDivElement>(null);
  const title = t("reports.title", { name: junior.name });
  return (
    <>
      <PageTitle tab={title}>{title}</PageTitle>
      <Paper report={report} readAt={readAt} />
      {!isManager && report.state !== "final" && (
        <p className="max-w-3xl text-sm print:hidden">
          {t("reports.yourPart.about")}{" "}
          <JumpTo target={() => mine.current}>{t("reports.yourPart.go")}</JumpTo>
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,48rem)_minmax(0,1fr)] print:block">
        <ReportView report={report} firm={person.organization.name} />
        <div className="grid gap-6 lg:sticky lg:top-4 print:hidden">
          <OnThisPage
            parts={REPORT_PARTS.map((part) => ({ id: partId(part), title: titleOf(t, part) }))}
          />
          {isManager && (
            <>
              {report.state !== "final" && (
                <AnswerQuestions questions={report.questions} name={junior.name} />
              )}
              <NextStep report={report} me={person.user.id} />
              <p className="max-w-3xl text-sm text-muted-foreground">
                {t("seenBy.tell.report", { name: junior.name })}
              </p>
            </>
          )}
        </div>
      </div>
      <div className="grid gap-6 print:hidden">
        <Link
          {...(isManager
            ? { to: "/team/$id", params: { id: junior.id } }
            : { to: "/manager-view" })}
          search={{ month }}
          className="w-fit text-sm underline underline-offset-4"
        >
          {t("reports.months")}
        </Link>
        {!isManager && (
          <>
            <div ref={mine} className="grid gap-6">
              <AskAboutNumber
                skills={report.skills}
                months={monthsText(t, report)}
                about={{ reportId: report.id }}
                isOver={report.state === "final"}
                isDone={report.doneAt !== null}
              />
              <MyComments report={report} />
            </div>
            <SeenBy report={report.id} />
          </>
        )}
      </div>
    </>
  );
}
