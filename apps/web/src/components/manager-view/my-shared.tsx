/** What the junior shares, with a way to stop. Beside the manager's page, not a part of it. */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { mySharedQuery } from "./queries";
import { StopSharing } from "./stop-sharing";
import { useSharedNews } from "./use-shared-news";

export function MyShared() {
  const { t } = useTranslation();
  const { data: examples, error, refetch } = useQuery(mySharedQuery);
  const { news, onDone } = useSharedNews();
  return (
    <Note title={t("managerView.sharing.title")}>
      {news}
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {examples && <p>{t(`managerView.sharing.${examples.length === 0 ? "none" : "about"}`)}</p>}
      {examples && examples.length > 0 && (
        <ul className="grid gap-2">
          {examples.map(({ id, workItemId, type, title, reports }) => {
            const name = title || t(`work.untitled.${type}`);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <Link
                  to="/work/$id"
                  params={{ id: workItemId }}
                  className="min-w-0 underline underline-offset-4 wrap-anywhere"
                >
                  {name}
                </Link>
                {reports > 0 && <span>{t("managerView.sharing.reports", { count: reports })}</span>}
                <StopSharing id={id} title={name} named onDone={(done) => void onDone(done)} />
              </li>
            );
          })}
        </ul>
      )}
    </Note>
  );
}
