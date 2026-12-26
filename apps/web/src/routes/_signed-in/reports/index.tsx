import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { juniorsQuery } from "@/components/manager-view/queries";
import { Note } from "@/components/note";
import { PageTitle } from "@/components/page-title";
import { NewReport } from "@/components/reports/new-report";
import { reportsQuery } from "@/components/reports/queries";
import { DeletedDrafts, ReportList } from "@/components/reports/report-list";
import { onlyFor } from "@/session";

type Search = { junior?: string | undefined };

/** The reports a person can read; a manager can make one here. */
export const Route = createFileRoute("/_signed-in/reports/")({
  validateSearch: ({ junior }: Record<string, unknown>): Search =>
    typeof junior === "string" ? { junior } : {},
  beforeLoad: ({ context }) => onlyFor(context.person, "junior", "manager"),
  component: ReportsPage,
});

function ReportsPage() {
  const { t } = useTranslation();
  const { person } = Route.useRouteContext();
  const isManager = person.role === "manager";
  const { junior } = Route.useSearch();
  const { data, error, refetch } = useQuery(reportsQuery(isManager ? junior : undefined));
  const reports = data?.reports;
  const { data: juniors } = useQuery({ ...juniorsQuery, enabled: isManager });
  const name = juniors?.find(({ id }) => id === junior)?.name;
  return (
    <div className="grid gap-6">
      <div className="grid max-w-3xl gap-2 text-sm">
        <PageTitle tab={t("nav.reports")}>{t("nav.reports")}</PageTitle>
        <p>{t(isManager ? "reports.about.manager" : "reports.about.junior")}</p>
        {!isManager && <p>{t("reports.about.sharing")}</p>}
        {juniors?.length === 0 && <p>{t("team.none")}</p>}
      </div>
      {juniors && <NewReport juniors={juniors} junior={junior} />}
      <Note title={name ? t("reports.listAbout", { name }) : t("reports.list")}>
        {error && !reports && <LoadError error={error} onRetry={() => void refetch()} />}
        {!reports && !error && <p>{t("reports.loading")}</p>}
        {reports?.length === 0 && (
          <p>{t(isManager ? "reports.none.manager" : "reports.none.junior")}</p>
        )}
        {reports && reports.length > 0 && <ReportList reports={reports} />}
        {isManager && junior && (
          <Link to="/reports" className="w-fit underline underline-offset-4">
            {t("reports.all")}
          </Link>
        )}
      </Note>
      {data && <DeletedDrafts drafts={data.deletedDrafts} />}
    </div>
  );
}
