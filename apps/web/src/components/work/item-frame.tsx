/**
 * The page around one work item: the work on the left, the mentor on the right. On a phone
 * the mentor is below the work.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayOf } from "@/dates";
import { engagementsQuery, type ItemState, isLocked } from "./work-items";

type Props = {
  title: string;
  /** Names the browser tab. It must not change while someone types: that moves the focus. */
  tab: string;
  item: {
    engagement: { code: string; client: string };
    state: ItemState;
    submittedAt: string | null;
  };
  /** Beside the state, always in sight. */
  status?: ReactNode;
  /** Left of the buttons. */
  actions?: ReactNode;
  children: ReactNode;
};

export function ItemFrame({ title, tab, item, status, actions, children }: Props) {
  const { t } = useTranslation();
  const { data: engagements } = useQuery(engagementsQuery);
  const { code, client } = item.engagement;
  const clientName = engagements?.find((engagement) => engagement.client === client)?.clientName;
  const locked = isLocked(item.state);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="min-w-0 wrap-anywhere">
          <PageTitle tab={tab}>{title}</PageTitle>
        </div>
        <Link to="/work" className="text-sm underline underline-offset-4">
          {t("work.item.back")}
        </Link>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label={t("nav.work")} className="grid min-w-0 gap-4 rounded-lg border p-4">
          <div className="sticky top-0 z-10 -mx-4 -mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t-lg border-b bg-background px-4 py-3 text-sm">
            <Badge variant="outline">{t(`work.states.${item.state}`)}</Badge>
            <span className="text-muted-foreground">
              {t("work.about", { code, client: clientName ?? client })}
            </span>
            {status && <span className="ml-auto">{status}</span>}
          </div>
          {locked && (
            <p className="text-sm">
              {item.state === "submitted" && item.submittedAt
                ? t("work.item.submitted", { when: dayOf(item.submittedAt) })
                : t("work.item.closed")}
            </p>
          )}
          {children}
          {!locked && (
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              {actions}
              {/* M4.6 connects these two. */}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                <span className="text-sm text-muted-foreground">{t("work.check.notYet")}</span>
                <Button disabled>{t("work.check.check")}</Button>
                <Button disabled variant="outline">
                  {t("work.check.submit")}
                </Button>
              </div>
            </div>
          )}
        </section>
        {/* M5.6 puts the conversations here. */}
        <aside aria-label={t("work.mentor.title")} className="rounded-lg border">
          <h2 className="border-b px-4 py-3 font-semibold">{t("work.mentor.title")}</h2>
          <p className="px-4 py-3 text-sm text-muted-foreground">{t("work.mentor.notYet")}</p>
        </aside>
      </div>
    </div>
  );
}
