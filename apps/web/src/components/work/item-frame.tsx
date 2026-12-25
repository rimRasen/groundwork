/**
 * The page around one work item: the work on the left, the mentor on the right. On a phone
 * the mentor is below the work.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { JumpTo } from "@/components/jump-to";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { dayOf } from "@/dates";
import { CheckPanel } from "./check-panel";
import { DeleteDraft } from "./delete-draft";
import { MentorPanel, type Work } from "./mentor-panel";
import type { PlaceItem } from "./place-list";
import type { Check } from "./use-check";
import type { Conversations } from "./use-conversations";
import type { LookFirst } from "./use-look-first";
import { engagementsQuery, type ItemState, isLocked } from "./work-items";

type Props = {
  title: string;
  /** Names the browser tab. It must not change while someone types: that moves the focus. */
  tab: string;
  item: {
    id: string;
    type: "email" | "workpaper";
    engagement: { code: string; client: string };
    state: ItemState;
    submittedAt: string | null;
  };
  /** Beside the state, always in sight. */
  status?: ReactNode;
  /** Without it, the work can't be checked or submitted, and there is no mentor. */
  coaching?: {
    check: Check;
    conversations: Conversations;
    look: LookFirst;
    places: PlaceItem[];
    work: Work;
    /** The work was deleted, and the page is about to close. */
    onDeleted: () => void;
  };
  /** Left of the buttons. */
  actions?: ReactNode;
  /** Below what came out of the check, which on a phone would be easy to miss otherwise. */
  below?: ReactNode;
  children: ReactNode;
};

export function ItemFrame(props: Props) {
  const { title, tab, item, status, coaching, actions, below, children } = props;
  const { t } = useTranslation();
  const { data: engagements } = useQuery(engagementsQuery);
  const { code, client } = item.engagement;
  const clientName = engagements?.find((engagement) => engagement.client === client)?.clientName;
  const locked = isLocked(item.state);
  const unfolded = coaching?.conversations.unfolded;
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
            {/* On a phone the mentor is below the work, out of sight. */}
            {unfolded && (
              <JumpTo
                className="lg:hidden"
                target={() => document.querySelector(`[data-thread="${unfolded}"]`)}
              >
                {t("work.mentor.toConversation", {
                  number: coaching?.conversations.numberOf(unfolded),
                })}
              </JumpTo>
            )}
          </div>
          {locked && (
            <p className="text-sm">
              {item.state === "submitted" && item.submittedAt
                ? t("work.item.submitted", { when: dayOf(item.submittedAt) })
                : t("work.item.closed")}
            </p>
          )}
          {children}
          {coaching && (
            <CheckPanel
              kind={item.type}
              state={item.state}
              check={coaching.check}
              found={coaching.conversations.listed}
              places={coaching.places}
              actions={actions}
            />
          )}
          {below}
          {coaching?.check.isFirst && !coaching.check.isChecking && (
            <DeleteDraft
              id={item.id}
              kind={item.type}
              name={title}
              onDeleted={coaching.onDeleted}
            />
          )}
        </section>
        {coaching && <MentorPanel {...coaching} />}
      </div>
    </div>
  );
}
