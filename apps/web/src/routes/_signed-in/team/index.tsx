import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { juniorsQuery } from "@/components/manager-view/queries";
import { PageTitle } from "@/components/page-title";
import { onlyFor } from "@/session";

/** The way to each junior's page. M7.2 builds the month at a glance here. */
export const Route = createFileRoute("/_signed-in/team/")({
  beforeLoad: ({ context }) => onlyFor(context.person, "manager"),
  component: TeamPage,
});

function TeamPage() {
  const { t } = useTranslation();
  const { data: juniors, error, refetch } = useQuery(juniorsQuery);
  return (
    <div className="grid gap-4">
      <PageTitle tab={t("nav.team")}>{t("nav.team")}</PageTitle>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!juniors && !error && <p>{t("team.loading")}</p>}
      {juniors?.length === 0 && <p>{t("team.none")}</p>}
      {juniors && juniors.length > 0 && (
        <>
          <p className="text-muted-foreground">{t("team.later")}</p>
          <ul className="grid gap-1">
            {juniors.map(({ id, name }) => (
              <li key={id}>
                <Link
                  to="/team/$id"
                  params={{ id }}
                  className="inline-block py-1 underline underline-offset-4"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
