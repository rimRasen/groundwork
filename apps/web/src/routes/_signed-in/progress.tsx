import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { byArea, hasEvidence, hasNumbers, progressQuery } from "@/components/progress/progress";
import { type Estimate, explainCoaching, type Progress } from "@/components/progress/sentences";
import { SkillCard } from "@/components/progress/skill-card";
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
      {some ? (
        byArea(skills).map(([area, ofArea]) => <Area key={area} name={area} skills={ofArea} />)
      ) : (
        <NoNumbers skills={skills} />
      )}
      <Note title={t("progress.how.title")}>
        <p>{t("progress.how.firstDraft")}</p>
        {some && <p>{t("progress.how.scored")}</p>}
        <p>{t("progress.how.range")}</p>
        <p>{t("progress.how.trend")}</p>
      </Note>
      <Note title={t("progress.managers.title")}>
        <p>{t("progress.managers.notThis")}</p>
        <p>{t("progress.managers.later")}</p>
        <p>{t("progress.managers.never")}</p>
      </Note>
    </>
  );
}

/** Skills with numbers first: beside their tall cards, the short ones would leave holes. */
function Area({ name, skills }: { name: string; skills: readonly Estimate[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {name}
      </h2>
      {[skills.filter(hasNumbers), skills.filter((one) => !hasNumbers(one))]
        .filter((some) => some.length > 0)
        .map((some) => (
          <div key={some[0]?.skill.id} className="grid items-start gap-4 md:grid-cols-2">
            {some.map((estimate) => (
              <SkillCard key={estimate.skill.id} estimate={estimate} />
            ))}
          </div>
        ))}
    </section>
  );
}

/** Said once, instead of an empty card for every skill. */
function NoNumbers({ skills }: { skills: readonly Estimate[] }) {
  const { t } = useTranslation();
  return (
    <Note title={t("progress.none.title")}>
      <p>{t("progress.none.why")}</p>
      <p>{t("progress.none.meanwhile")}</p>
      {skills.length > 0 && (
        <>
          <p>{t("progress.none.skills")}</p>
          <dl className="grid gap-3 sm:grid-cols-3">
            {byArea(skills).map(([area, some]) => (
              <div key={area}>
                <dt className="font-medium">{area}</dt>
                {some.map(({ skill }) => (
                  <dd key={skill.id} className="text-muted-foreground">
                    {skill.name}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </>
      )}
    </Note>
  );
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid max-w-3xl gap-2 text-sm">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
