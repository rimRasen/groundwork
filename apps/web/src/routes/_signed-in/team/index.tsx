import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { MonthOf } from "@/components/manager-view/month-of";
import { monthSearch, teamQuery } from "@/components/manager-view/queries";
import { PageTitle } from "@/components/page-title";
import { TeamView } from "@/components/team/team-view";
import { WaitingForYou } from "@/components/waiting";
import { onlyFor } from "@/session";

/** The manager's month at a glance, and the way to each junior's page. */
export const Route = createFileRoute("/_signed-in/team/")({
  validateSearch: monthSearch,
  beforeLoad: ({ context }) => onlyFor(context.person, "manager"),
  component: TeamPage,
});

function TeamPage() {
  const { t } = useTranslation();
  const { month } = Route.useSearch();
  return (
    <div className="grid gap-4">
      <PageTitle tab={t("nav.team")}>{t("nav.team")}</PageTitle>
      <WaitingForYou />
      <MonthOf query={teamQuery(month)} month={month} loading={t("team.loading")}>
        {(shown) => <TeamView {...shown} chosen={month} />}
      </MonthOf>
    </div>
  );
}
