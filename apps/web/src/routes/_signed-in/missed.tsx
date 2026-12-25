import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { QUEUES, type Queue } from "@/components/disputes/queries";
import { LoadError } from "@/components/load-error";
import { MissedCard } from "@/components/missed/missed-card";
import { MISSED, missedQuery } from "@/components/missed/queries";
import { PageTitle } from "@/components/page-title";
import { PLAYBOOK, playbookQuery } from "@/components/playbook/rules";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import { cn } from "@/lib/utils";
import { onlyFor } from "@/session";

type Search = { show?: Exclude<Queue, "open"> | undefined };

/** Problems the checker missed, reported by people, for an admin to decide (M8.4). */
export const Route = createFileRoute("/_signed-in/missed")({
  validateSearch: ({ show }: Record<string, unknown>): Search =>
    show === "decided" || show === "expired" ? { show } : { show: undefined },
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: MissedPage,
});

function MissedPage() {
  const { t } = useTranslation();
  const { queryClient } = Route.useRouteContext();
  const { show = "open" } = Route.useSearch();
  const query = useInfiniteQuery(missedQuery(show));
  const { data: playbook } = useQuery(playbookQuery);
  const { news, onDone } = useNews(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: MISSED }),
      queryClient.invalidateQueries({ queryKey: PLAYBOOK }),
    ]);
  });
  const items = query.data?.pages.flatMap((page) => page.items);
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid gap-1">
        <PageTitle tab={t("nav.missed")}>{t("nav.missed")}</PageTitle>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("missed.about")}</p>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("missed.who")}</p>
      </div>
      <nav aria-label={t("missed.which")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {QUEUES.map((one) => (
          <Link
            key={one}
            to="/missed"
            search={{ show: one === "open" ? undefined : one }}
            aria-current={one === show ? "page" : undefined}
            className={cn("underline-offset-4", one === show ? "font-semibold" : "underline")}
          >
            {t(`disputes.queues.${one}`)}
          </Link>
        ))}
      </nav>
      {news && <div className="rounded-md border bg-muted px-3 py-2 text-sm">{news}</div>}
      {show === "expired" && <p className="max-w-3xl text-sm">{t("missed.expiredAbout")}</p>}
      {query.error && <LoadError error={query.error} onRetry={() => void query.refetch()} />}
      {!items && !query.error && <p>{t("missed.loading")}</p>}
      {items?.length === 0 && <p>{t(`missed.none.${show}`)}</p>}
      {items?.map((missed) => (
        <MissedCard
          key={missed.id}
          missed={missed}
          rules={playbook?.rules ?? []}
          onDone={(message) => void onDone(message)}
        />
      ))}
      {query.hasNextPage && (
        <Button
          variant="outline"
          className="justify-self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t("disputes.more")}
        </Button>
      )}
    </div>
  );
}
