/** Who opened the junior's page, or one report about them, and on which days (M7.7). */
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Folded } from "@/components/folded";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { Button } from "@/components/ui/button";
import { utcDate } from "@/dates";
import { viewsQuery } from "./queries";

/** Without a report it is about the page "What my manager sees". */
export function SeenBy({ report }: { report?: string }) {
  const { t } = useTranslation();
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery(
    viewsQuery(report),
  );
  const views = data?.pages.flatMap((page) => page.views);
  const what = report === undefined ? "page" : "report";
  const about = (
    <>
      <p className="text-muted-foreground">{t("seenBy.how")}</p>
      <p className="text-muted-foreground">{t(`seenBy.${what}.not`)}</p>
    </>
  );
  return (
    <Note title={t(`seenBy.${what}.title`)}>
      {views?.length === 0 && <p>{t(`seenBy.${what}.nobody`)}</p>}
      {views && views.length > 0 && (
        <ul className="grid list-disc gap-1 pl-5">
          {views.map(({ viewer, day }) => (
            <li key={`${day} ${viewer?.id}`}>
              {viewer
                ? t("seenBy.line", { name: viewer.name, day: utcDate(day) })
                : t("seenBy.lineNobody", { day: utcDate(day) })}
            </li>
          ))}
        </ul>
      )}
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {t("seenBy.more")}
        </Button>
      )}
      {report === undefined ? <Folded title={t("seenBy.about")}>{about}</Folded> : about}
    </Note>
  );
}
