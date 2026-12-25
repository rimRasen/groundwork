import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { PageTitle } from "@/components/page-title";
import { HealthTable } from "@/components/playbook/health-table";
import { healthQuery } from "@/components/playbook/rules";
import { onlyFor } from "@/session";

/** How each rule does: a rule with many upheld disputes is wrong, not the juniors (M8.3). */
export const Route = createFileRoute("/_signed-in/playbook/health")({
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: HealthPage,
});

function HealthPage() {
  const { t } = useTranslation();
  const { data: health, error, refetch } = useQuery(healthQuery);
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid gap-2">
        <Link to="/playbook" className="w-fit text-sm underline underline-offset-4">
          {t("playbook.back")}
        </Link>
        <PageTitle tab={t("playbook.health.title")}>{t("playbook.health.title")}</PageTitle>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("playbook.health.about")}</p>
      </div>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!health && !error && <p>{t("playbook.health.loading")}</p>}
      {health && <HealthTable health={health} />}
      <Note title={t("playbook.health.how.title")}>
        <p>{t("playbook.health.how.counts")}</p>
        <p>{t("playbook.health.how.falseAlarms")}</p>
        <p>{t("playbook.health.how.missed")}</p>
        <p>{t("playbook.health.how.heldBack")}</p>
        <p>{t("playbook.health.how.off")}</p>
      </Note>
    </div>
  );
}
