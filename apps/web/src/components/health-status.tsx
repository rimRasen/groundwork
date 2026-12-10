/** Shows whether the API and its database are up. Pure display: the page fetches. */
import { Badge } from "@/components/ui/badge";

export type HealthState = "loading" | "ok" | "degraded" | "unreachable";

type Service = { label: string; good: boolean | null };

const SERVICES: Record<HealthState, { api: Service; database: Service }> = {
  loading: {
    api: { label: "Checking…", good: null },
    database: { label: "Checking…", good: null },
  },
  ok: { api: { label: "OK", good: true }, database: { label: "OK", good: true } },
  degraded: { api: { label: "OK", good: true }, database: { label: "Unreachable", good: false } },
  unreachable: {
    api: { label: "Unreachable", good: false },
    database: { label: "Unknown", good: null },
  },
};

function StatusBadge({ service, testId }: { service: Service; testId: string }) {
  const variant = service.good === null ? "secondary" : service.good ? "default" : "destructive";
  return (
    <Badge data-testid={testId} variant={variant}>
      {service.label}
    </Badge>
  );
}

export function HealthStatus({ state }: { state: HealthState }) {
  const services = SERVICES[state];
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 text-sm">
      <dt className="text-muted-foreground">API</dt>
      <dd>
        <StatusBadge service={services.api} testId="api-status" />
      </dd>
      <dt className="text-muted-foreground">Database</dt>
      <dd>
        <StatusBadge service={services.database} testId="database-status" />
      </dd>
    </dl>
  );
}
