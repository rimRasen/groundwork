/** "How you review AI drafts" (M15.3): beside the exercises it is about, and apart from the
 * progress page, whose numbers are about the junior's own work. For the junior only. */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { explainJudgment } from "@/components/progress/sentences";
import { judgmentQuery } from "./exercises";

export function JudgmentNote() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(judgmentQuery);
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  // Before the first finished review there is nothing to say.
  if (!data || data.drafts === 0) return null;
  return (
    <Note title={t("exercises.judgment.title")}>
      <p className="text-muted-foreground">
        {t("exercises.judgment.drafts", { count: data.drafts })}
      </p>
      {explainJudgment(t, data).map((sentence) => (
        <p key={sentence}>{sentence}</p>
      ))}
      <p className="text-muted-foreground">{t("exercises.judgment.about")}</p>
    </Note>
  );
}
