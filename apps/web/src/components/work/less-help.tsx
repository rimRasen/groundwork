/** Help that fades (M6.7): what the junior isn't told here, why, and the way out of it. It
 * says the same whether something is held back or not, but for the number they may know. */
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import type { Check, CheckView } from "./use-check";

export function LessHelp({ check }: { check: Check }) {
  const { t } = useTranslation();
  const { view, everything } = check;
  const { isShown } = everything;
  const skills = view?.lessHelp ?? [];
  // The button is gone once it worked: what it did gets the focus.
  const shown = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isShown) shown.current?.focus();
  }, [isShown]);

  if (skills.length === 0) {
    return isShown ? (
      <p ref={shown} tabIndex={-1} className="border-b px-4 py-3 outline-none">
        {t("work.lessHelp.shown")}
      </p>
    ) : null;
  }
  const isCounted = skills.some(({ step }) => step === 2);
  const isSilent = skills.some(({ step }) => step === 3);
  return (
    <section
      aria-label={t("work.lessHelp.title")}
      className="grid justify-items-start gap-2 border-b px-4 py-3"
    >
      <h3 className="font-medium">{t("work.lessHelp.title")}</h3>
      <p>{t("work.lessHelp.why")}</p>
      {isCounted && (
        <p aria-live="polite" className="font-medium">
          {view?.hidden == null
            ? t("work.lessHelp.counting")
            : t("work.lessHelp.count", { count: view.hidden })}
        </p>
      )}
      {isSilent && <p>{t(isCounted ? "work.lessHelp.silent" : "work.lessHelp.silentOnly")}</p>}
      <p>{t("work.lessHelp.critical")}</p>
      <details>
        <summary className="w-fit cursor-pointer underline underline-offset-4">
          {t("work.lessHelp.where")}
        </summary>
        <SkillsWithLessHelp skills={skills} />
      </details>
      <Button
        variant="outline"
        size="sm"
        className="aria-disabled:opacity-50"
        aria-disabled={everything.isPending}
        onClick={check.showEverything}
      >
        {t("work.lessHelp.show")}
      </Button>
      <p className="text-muted-foreground">{t("work.lessHelp.free")}</p>
      {everything.error && (
        <p role="alert" className="text-destructive">
          {errorText(t, everything.error)}
        </p>
      )}
    </section>
  );
}

/** Each skill with its step and the numbers it follows from. */
export function SkillsWithLessHelp({ skills }: { skills: CheckView["lessHelp"] }) {
  const { t } = useTranslation();
  return (
    <ul className="mt-2 grid gap-1">
      {skills.map(({ skill, step, opportunities, problems }) => (
        <li key={skill.id}>
          {t("work.lessHelp.skill", {
            ...{ skill: skill.name, step: t(`work.lessHelp.steps.${step}`) },
            ...{ problems, opportunities },
          })}
        </li>
      ))}
    </ul>
  );
}
