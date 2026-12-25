/** "What you've made stick" (M6.8): for the junior only, like the page it is on (D-013). */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { lastingQuery } from "./progress";
import { explainLasting } from "./sentences";

export function LastingRules() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(lastingQuery);
  if (!data && !error) return null;
  return (
    <Note title={t("progress.lasting.title")}>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {data && data.lasting.length > 0 && (
        <ul className="grid gap-3">
          {data.lasting.map((one) => (
            <li key={one.rule.id}>
              <p className="font-medium">{one.rule.title}</p>
              {explainLasting(t, one).map((sentence) => (
                <p key={sentence}>{sentence}</p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {data && (
        <p className="text-muted-foreground">
          {t(data.lasting.length > 0 ? "progress.lasting.about" : "progress.lasting.none")}
        </p>
      )}
    </Note>
  );
}
