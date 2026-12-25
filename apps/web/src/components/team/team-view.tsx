/**
 * A manager's team in one finished month (M7.2). What it shows about a junior comes from the
 * same frozen numbers as the junior's own page, and is never more than that page has (D-013).
 * The month in words (`summary`) comes with M7.5; until then there is nothing in its place.
 */
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { HowToRead } from "@/components/folded";
import { Note } from "@/components/note";
import { monthAndYear } from "@/dates";
import { MonthField, type Shown } from "../manager-view/month-of";
import type { TeamOverview } from "../manager-view/queries";
import { SkillNames } from "../progress/area";
import { hasEvidence } from "../progress/progress";
import { HardRules } from "./hard-rules";
import { SkillGrid, skillsOf } from "./skill-grid";

type Props = Shown<TeamOverview> & {
  /** The month in the address, for the links. */
  chosen: string | undefined;
};

export function TeamView({ chosen, ...shown }: Props) {
  const { t } = useTranslation();
  const { view, waitingFor } = shown;
  const { juniors } = view;
  if (juniors.length === 0) return <p>{t("team.none")}</p>;
  const month = monthAndYear(view.month);
  const skills = skillsOf(juniors);
  const hasNumbers = juniors.some((junior) => junior.skills.some(hasEvidence));
  return (
    <section
      aria-label={t("team.name", { month })}
      aria-busy={waitingFor !== undefined}
      className="grid grid-cols-1 gap-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid max-w-3xl gap-1">
          <h2 aria-live="polite" className="text-xl font-semibold">
            {t("team.name", { month })}
          </h2>
          <p className="text-sm text-muted-foreground">{t("progress.measured")}</p>
        </div>
        <MonthField {...shown} />
      </div>
      {skills.length === 0 && (
        <Note title={t("team.notRecorded.title", { month })}>
          <p>{t("team.notRecorded.about")}</p>
        </Note>
      )}
      {skills.length > 0 && !hasNumbers && (
        <Note title={t("team.noNumbers.title")}>
          <p>{t("team.noNumbers.why", { month })}</p>
          <p>{t("team.noNumbers.meaning")}</p>
          <SkillNames title={t("managerView.none.skills")} skills={skills} />
        </Note>
      )}
      {hasNumbers && (
        <HowToRead>
          <p>{t("team.about", { month })}</p>
          <p>{t("team.grid.names")}</p>
          <p>
            {t("team.grid.chart")} {t("team.grid.open")}
          </p>
          <p>{t("managerView.how.trend")}</p>
          <p>{t("managerView.how.firstDraft")}</p>
          <p>{t("managerView.how.scored")}</p>
          <p>{t("progress.how.range")}</p>
          <p>{t("team.notRecorded.meaning")}</p>
          <p>{t("team.hard.ask")}</p>
          <p>{t("team.hard.scope", { month })}</p>
        </HowToRead>
      )}
      {!hasNumbers && (
        <Note title={t("team.juniors")}>
          <ul className="grid gap-1">
            {juniors.map(({ id, name }) => (
              <li key={id}>
                <Link
                  to="/team/$id"
                  params={{ id }}
                  search={{ month: chosen }}
                  className="inline-block py-1 underline underline-offset-4"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </Note>
      )}
      <HardRules
        month={view.month}
        isExplained={!hasNumbers}
        names={new Map(skills.map(({ skill }) => [skill.id, skill.name]))}
      />
      {hasNumbers && (
        <>
          <div className="grid grid-cols-1 gap-2">
            <h2 className="text-lg font-semibold">{t("team.grid.title", { month })}</h2>
            <SkillGrid team={view} chosen={chosen} />
          </div>
          <Note title={t("managerView.limits.title")}>
            <p>{t("managerView.limits.why")}</p>
            <p>{t("managerView.limits.chance")}</p>
            <p>{t("managerView.limits.scope")}</p>
            <p>{t("managerView.limits.never")}</p>
          </Note>
        </>
      )}
    </section>
  );
}
