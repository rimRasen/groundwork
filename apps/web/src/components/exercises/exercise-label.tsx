/** On every page with an AI draft: that it is an exercise, who wrote it and who sees it. */
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

export function ExerciseLabel() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <Badge>{t("exercises.label")}</Badge>
      <p className="text-muted-foreground">{t("exercises.private")}</p>
    </div>
  );
}
