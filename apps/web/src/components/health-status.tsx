/** Shows whether the API and its database are up. Pure display: the page fetches. */
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

export type HealthState = "loading" | "ok" | "degraded" | "unreachable";

type ServiceState = "checking" | "ok" | "unreachable" | "unknown";

const SERVICES: Record<HealthState, { api: ServiceState; database: ServiceState }> = {
  loading: { api: "checking", database: "checking" },
  ok: { api: "ok", database: "ok" },
  degraded: { api: "ok", database: "unreachable" },
  unreachable: { api: "unreachable", database: "unknown" },
};

const VARIANT = {
  checking: "secondary",
  ok: "default",
  unreachable: "destructive",
  unknown: "secondary",
} as const;

function StatusBadge({ state, testId }: { state: ServiceState; testId: string }) {
  const { t } = useTranslation();
  return (
    <Badge data-testid={testId} variant={VARIANT[state]}>
      {t(`health.state.${state}`)}
    </Badge>
  );
}

export function HealthStatus({ state }: { state: HealthState }) {
  const { t } = useTranslation();
  const services = SERVICES[state];
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 text-sm">
      <dt className="text-muted-foreground">{t("health.api")}</dt>
      <dd>
        <StatusBadge state={services.api} testId="api-status" />
      </dd>
      <dt className="text-muted-foreground">{t("health.database")}</dt>
      <dd>
        <StatusBadge state={services.database} testId="database-status" />
      </dd>
    </dl>
  );
}
