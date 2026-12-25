import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Folded } from "@/components/folded";
import { JumpTo } from "@/components/jump-to";
import { ManagerView } from "@/components/manager-view/manager-view";
import { MonthOf } from "@/components/manager-view/month-of";
import { MyShared } from "@/components/manager-view/my-shared";
import { monthSearch, myManagerViewQuery } from "@/components/manager-view/queries";
import { PageTitle } from "@/components/page-title";
import { AskAboutNumber } from "@/components/questions/ask";
import { SeenBy } from "@/components/questions/seen-by";
import { monthAndYear } from "@/dates";
import { onlyFor } from "@/session";

/** The junior sees their manager's page about them (D-013). */
export const Route = createFileRoute("/_signed-in/manager-view")({
  validateSearch: monthSearch,
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: ManagerViewPage,
});

function ManagerViewPage() {
  const { t } = useTranslation();
  const { month } = Route.useSearch();
  const asking = useRef<HTMLDivElement>(null);
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <PageTitle tab={t("nav.managerView")}>{t("nav.managerView")}</PageTitle>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("managerView.same")}</p>
        <Folded title={t("managerView.teamTitle")}>
          <p>{t("managerView.team")}</p>
        </Folded>
      </div>
      <SeenBy />
      <MyShared />
      <MonthOf query={myManagerViewQuery(month)} month={month} loading={t("managerView.loading")}>
        {(shown) => (
          <>
            {shown.view.skills.length > 0 && (
              <JumpTo target={() => asking.current}>{t("questions.ask.jump")}</JumpTo>
            )}
            <ManagerView {...shown} />
            <div ref={asking}>
              <AskAboutNumber
                skills={shown.view.skills}
                months={monthAndYear(shown.view.month)}
                about={{ month: shown.view.month }}
              />
            </div>
          </>
        )}
      </MonthOf>
    </div>
  );
}
