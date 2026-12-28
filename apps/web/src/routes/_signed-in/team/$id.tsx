import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { ManagerView } from "@/components/manager-view/manager-view";
import { MonthOf } from "@/components/manager-view/month-of";
import {
  juniorQuery,
  juniorsQuery,
  monthSearch,
  sharedIn,
} from "@/components/manager-view/queries";
import { ReportShared } from "@/components/missed/report-shared";
import { PageTitle } from "@/components/page-title";
import { AnswerQuestions } from "@/components/questions/answer";
import { onlyFor } from "@/session";

/** One junior, for their manager. The junior reads the same under `/manager-view`. */
export const Route = createFileRoute("/_signed-in/team/$id")({
  validateSearch: monthSearch,
  beforeLoad: ({ context }) => onlyFor(context.person, "manager"),
  component: JuniorPage,
});

function JuniorPage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const { month } = Route.useSearch();
  const query = juniorQuery(id, month);
  const { data: view, error } = useQuery(query);
  const { data: juniors } = useQuery(juniorsQuery);
  const isGone = error instanceof ApiError && error.code === "junior_not_found";
  // From the list, so the heading stays while another month is read.
  const name = juniors?.find((junior) => junior.id === id)?.name;
  const title = isGone ? t("managerView.notFound") : name;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        {title && <PageTitle tab={title}>{title}</PageTitle>}
        <Link to="/team" search={{ month }} className="text-sm underline underline-offset-4">
          {t("managerView.back")}
        </Link>
      </div>
      {name && !isGone && (
        <Link
          to="/reports"
          search={{ junior: id }}
          className="w-fit text-sm underline underline-offset-4"
        >
          {t("reports.from", { name })}
        </Link>
      )}
      {isGone ? (
        <p>{t("managerView.notFoundAbout")}</p>
      ) : (
        <MonthOf key={id} query={query} month={month} loading={t("managerView.loading")}>
          {(shown) => (
            <>
              <p className="max-w-3xl text-sm text-muted-foreground">
                {t("seenBy.tell.page", { name: shown.view.junior.name })}
              </p>
              <AnswerQuestions questions={shown.view.questions} name={shown.view.junior.name} />
              <ManagerView {...shown} />
            </>
          )}
        </MonthOf>
      )}
      {view && !isGone && <ReportShared name={view.junior.name} examples={sharedIn(view)} />}
    </div>
  );
}
