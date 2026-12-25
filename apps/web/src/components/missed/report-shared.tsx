/** For a manager: reports a problem in work that a junior shares. Beside the junior's page and
 * not a part of it, because only the manager needs it. */
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import type { SharedExample } from "@/components/manager-view/queries";
import { Note } from "@/components/note";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import { ReportMissed } from "./report-missed";

type Props = { name: string; examples: readonly SharedExample[] };

export function ReportShared({ name, examples }: Props) {
  const { t } = useTranslation();
  // Nothing on this page changes: the report belongs to the admins and the junior.
  const { news, onDone } = useNews(async () => {});
  if (examples.length === 0) return null;
  return (
    <Note title={t("missed.shared.title")}>
      <p>{t("missed.shared.about", { name })}</p>
      {news}
      <ul className="grid justify-items-start gap-2">
        {examples.map((example) => {
          const title = example.title || t(`work.untitled.${example.type}`);
          return (
            <li key={example.id} className="max-w-full">
              <ReportMissed
                trigger={
                  <Button variant="outline" className="h-auto max-w-full whitespace-normal">
                    {t("missed.shared.open", { title })}
                  </Button>
                }
                work={example}
                about={t("missed.shared.who", { name })}
                send={(json) =>
                  answer(
                    api.team["shared-examples"][":id"]["missed-problems"].$post({
                      param: { id: example.id },
                      json,
                    }),
                  )
                }
                onDone={(message) => void onDone(message)}
              />
            </li>
          );
        })}
      </ul>
    </Note>
  );
}
