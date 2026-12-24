/**
 * What a manager sees of a junior in one finished month (M7.3, D-013). The manager's page and
 * the junior's "What my manager sees" both draw this. It isn't told who is looking, so it
 * can't show them something different; what only one of them needs is outside of it.
 */
import { useTranslation } from "react-i18next";
import { Note } from "@/components/note";
import { Area, SkillNames } from "@/components/progress/area";
import { byArea, hasEvidence } from "@/components/progress/progress";
import { SelectField } from "@/components/select-field";
import { monthAndYear } from "@/dates";
import type { ManagerView as View } from "./queries";
import { SharedWork } from "./shared-work";

type Props = {
  view: View;
  /** Another month was chosen, and its numbers aren't here yet. */
  waitingFor?: string | undefined;
  onMonth: (month: string) => void;
};

export function ManagerView({ view, waitingFor, onMonth }: Props) {
  const { t } = useTranslation();
  const { junior, months, skills, sharedExamples } = view;
  const { name } = junior;
  const month = monthAndYear(view.month);
  const chosen = waitingFor ?? view.month;
  // The month shown may not be recorded, and still has to be in the list.
  const choices = [...new Set([...months, view.month, chosen])].sort().reverse();
  return (
    <section
      aria-label={t("managerView.name", { name, month })}
      aria-busy={waitingFor !== undefined}
      className="grid grid-cols-1 gap-6 rounded-xl border p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 aria-live="polite" className="text-xl font-semibold">
            {t("managerView.name", { name, month })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("managerView.window", { month })} {t("progress.measured")}
          </p>
        </div>
        <SelectField
          label={t("managerView.month")}
          name="month"
          value={chosen}
          onChange={(event) => onMonth(event.target.value)}
          options={choices.map((one) => ({ value: one, text: monthAndYear(one) }))}
        />
      </div>
      {skills.length === 0 ? (
        <Note title={t("managerView.notRecorded.title", { month })}>
          <p>{t("managerView.notRecorded.about", { name })}</p>
        </Note>
      ) : skills.some(hasEvidence) ? (
        byArea(skills).map(([area, ofArea]) => (
          <Area key={area} name={area} skills={ofArea} recorded={months} />
        ))
      ) : (
        <Note title={t("managerView.none.title")}>
          <p>{t("managerView.none.why", { name, month })}</p>
          <p>{t("managerView.none.meaning", { name })}</p>
          <SkillNames title={t("managerView.none.skills")} skills={skills} />
        </Note>
      )}
      <Note title={t("managerView.examples.title", { name })}>
        {sharedExamples.length === 0 ? (
          <p>{t("managerView.examples.none")}</p>
        ) : (
          <>
            <p className="text-muted-foreground">{t("managerView.examples.about")}</p>
            {sharedExamples.map((example) => (
              <SharedWork key={example.id} example={example} />
            ))}
          </>
        )}
      </Note>
      <Note title={t("managerView.how.title")}>
        <p>{t("managerView.how.firstDraft")}</p>
        <p>{t("managerView.how.scored")}</p>
        <p>{t("progress.how.range")}</p>
        <p>{t("managerView.how.trend")}</p>
      </Note>
      <Note title={t("managerView.limits.title")}>
        <p>{t("managerView.limits.why")}</p>
        <p>{t("managerView.limits.compare")}</p>
        <p>{t("managerView.limits.chance")}</p>
        <p>{t("managerView.limits.scope")}</p>
        <p>{t("managerView.limits.never")}</p>
      </Note>
    </section>
  );
}
