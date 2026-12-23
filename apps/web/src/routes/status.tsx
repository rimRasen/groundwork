import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { api } from "@/api";
import { type HealthState, HealthStatus } from "@/components/health-status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/status")({ component: HealthPage });

async function fetchHealth(): Promise<HealthState> {
  try {
    const res = await api.health.$get();
    const body = await res.json();
    return body.status === "ok" ? "ok" : "degraded";
  } catch {
    return "unreachable";
  }
}

function HealthPage() {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 10_000,
  });
  return (
    <main className="px-4 py-8">
      <Card className="max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>{t("health.title")}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <HealthStatus state={data ?? "loading"} />
        </CardContent>
      </Card>
    </main>
  );
}
