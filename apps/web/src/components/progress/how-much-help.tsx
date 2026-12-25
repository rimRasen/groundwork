/** How much help new work gives (M6.7): for the junior only, like the page it is on (D-013). */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { SkillsWithLessHelp } from "@/components/work/less-help";
import { lessHelpQuery } from "./progress";

export function HowMuchHelp() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(lessHelpQuery);
  if (!data && !error) return null;
  const isLess = data !== undefined && data.skills.length > 0;
  return (
    <Note title={t("progress.lessHelp.title")}>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {data && <p>{t(isLess ? "progress.lessHelp.some" : "progress.lessHelp.full")}</p>}
      {isLess && (
        <>
          <SkillsWithLessHelp skills={data.skills} />
          <p className="text-muted-foreground">{t("progress.lessHelp.back")}</p>
        </>
      )}
    </Note>
  );
}
