import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { EditWords } from "@/components/sheet-words/edit-words";
import { wordsQuery } from "@/components/sheet-words/queries";
import { onlyFor } from "@/session";

/** The words that the firm uses on its workpapers (M17.6). */
export const Route = createFileRoute("/_signed-in/sheet-words")({
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: SheetWordsPage,
});

function SheetWordsPage() {
  const { t } = useTranslation();
  const query = useQuery(wordsQuery);
  return (
    <div className="grid max-w-5xl grid-cols-1 gap-4">
      <PageTitle tab={t("nav.sheetWords")}>{t("nav.sheetWords")}</PageTitle>
      {query.error && !query.data && (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {query.isPending && <p>{t("sheetWords.loading")}</p>}
      {query.data && <EditWords stored={query.data} />}
    </div>
  );
}
