import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { PageTitle } from "@/components/page-title";
import { Area, SkillNames } from "@/components/progress/area";
import { HowMuchHelp } from "@/components/progress/how-much-help";
import { LastingRules } from "@/components/progress/lasting-rules";
import { byArea, hasEvidence, progressQuery } from "@/components/progress/progress";
import { explainCoaching, type Progress } from "@/components/progress/sentences";
import { utcDay } from "@/dates";
import { onlyFor } from "@/session";

/** A junior's own skills, live. Nobody else can open this, their manager included (D-013). */
export const Route = createFileRoute("/_signed-in/progress")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: ProgressPage,
});

function ProgressPage() {
  const { t } = useTranslation();
  const { data: progress, error, refetch } = useQuery(progressQuery);
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <PageTitle tab={t("nav.progress")}>{t("nav.progress")}</PageTitle>
        {progress && (
          <p className="text-sm text-muted-foreground">
            {t("progress.window", {
              from: utcDay(progress.window.from),
              to: utcDay(progress.window.to),
            })}{" "}
            {t("progress.measured")}
          </p>
        )}
      </div>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!progress && !error && <p>{t("progress.loading")}</p>}
      {progress && <Numbers progress={progress} />}
    </div>
  );
}

function Numbers({ progress: { skills, coaching } }: { progress: Progress }) {
  const { t } = useTranslation();
  const fixed = explainCoaching(t, coaching);
  const some = skills.some(hasEvidence);
  return (
    <>
      {fixed && (
        <Note title={t("progress.yourself.title")}>
          <p>{fixed}</p>
          <p className="text-muted-foreground">{t("progress.yourself.about")}</p>
        </Note>
      )}
      {some && <LastingRules />}
      {some ? (
        byArea(skills).map(([area, ofArea]) => <Area key={area} name={area} skills={ofArea} />)
      ) : (
        <Note title={t("progress.none.title")}>
          <p>{t("progress.none.why")}</p>
          <p>{t("progress.none.meanwhile")}</p>
          <SkillNames title={t("progress.none.skills")} skills={skills} />
        </Note>
      )}
      <div className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
        {some && <HowMuchHelp />}
        <Note title={t("progress.how.title")}>
          <p>{t("progress.how.firstDraft")}</p>
          {some && <p>{t("progress.how.scored")}</p>}
          <p>{t("progress.how.trend")}</p>
        </Note>
        <Note title={t("progress.managers.title")}>
          <p>{t("progress.managers.later")}</p>
          <p>{t("progress.managers.never")}</p>
          <Link to="/manager-view" className="w-fit underline underline-offset-4">
            {t("progress.managers.link")}
          </Link>
        </Note>
      </div>
    </>
  );
}
