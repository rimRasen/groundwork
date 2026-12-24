import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DisputeCard } from "@/components/disputes/dispute-card";
import { DISPUTES, disputesQuery, QUEUES, type Queue } from "@/components/disputes/queries";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { PLAYBOOK, playbookQuery } from "@/components/playbook/rules";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { onlyFor } from "@/session";

type Search = { show?: Exclude<Queue, "open"> | undefined };

/** Problems that juniors think aren't any, for an admin to decide (M8.3). */
export const Route = createFileRoute("/_signed-in/disputes")({
  validateSearch: ({ show }: Record<string, unknown>): Search =>
    show === "decided" || show === "expired" ? { show } : { show: undefined },
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: DisputesPage,
});

function DisputesPage() {
  const { t } = useTranslation();
  const { queryClient } = Route.useRouteContext();
  const { show = "open" } = Route.useSearch();
  const query = useInfiniteQuery(disputesQuery(show));
  const { data: playbook } = useQuery(playbookQuery);
  // An object, so that the same message twice is still news.
  const [notice, setNotice] = useState<{ text: string }>();
  const line = useRef<HTMLParagraphElement>(null);
  // The button that was used goes with its dispute.
  useEffect(() => {
    if (notice) line.current?.focus();
  }, [notice]);
  const onDone = (text: string) => {
    setNotice({ text });
    void queryClient.invalidateQueries({ queryKey: DISPUTES });
    void queryClient.invalidateQueries({ queryKey: PLAYBOOK });
  };
  const disputes = query.data?.pages.flatMap(({ items }) => items);
  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <PageTitle tab={t("nav.disputes")}>{t("nav.disputes")}</PageTitle>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("disputes.about")}</p>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("disputes.who")}</p>
      </div>
      <nav aria-label={t("disputes.which")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {QUEUES.map((one) => (
          <Link
            key={one}
            to="/disputes"
            search={{ show: one === "open" ? undefined : one }}
            aria-current={one === show ? "page" : undefined}
            className={cn("underline-offset-4", one === show ? "font-semibold" : "underline")}
            onClick={() => setNotice(undefined)}
          >
            {t(`disputes.queues.${one}`)}
          </Link>
        ))}
      </nav>
      {notice && (
        <p
          ref={line}
          tabIndex={-1}
          className="rounded-md border bg-muted px-3 py-2 text-sm outline-none"
        >
          {notice.text}
        </p>
      )}
      {show === "expired" && <p className="max-w-3xl text-sm">{t("disputes.expiredAbout")}</p>}
      {query.error && <LoadError error={query.error} onRetry={() => void query.refetch()} />}
      {!disputes && !query.error && <p>{t("disputes.loading")}</p>}
      {disputes?.length === 0 && <p>{t(`disputes.none.${show}`)}</p>}
      {disputes?.map((dispute) => (
        <DisputeCard
          key={dispute.id}
          dispute={dispute}
          skills={playbook?.skills ?? []}
          onDone={onDone}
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
