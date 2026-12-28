import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { EmailPage } from "@/components/work/email-page";
import { ItemFrame } from "@/components/work/item-frame";
import { workItemQuery, workOf } from "@/components/work/work-items";
import { WorkpaperPage } from "@/components/work/workpaper-page";
import { onlyFor } from "@/session";

/** One email or workpaper. */
export const Route = createFileRoute("/_signed-in/work/$id")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: ItemPage,
});

function ItemPage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const { person } = Route.useRouteContext();
  const { data: item, error, refetch } = useQuery(workItemQuery(id));
  if (error instanceof ApiError && error.code === "work_item_not_found") {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageTitle tab={t("work.item.notFound")}>{t("work.item.notFound")}</PageTitle>
        <p>{t("work.item.notFoundAbout")}</p>
        <Link to="/work" className="underline underline-offset-4">
          {t("work.item.back")}
        </Link>
      </div>
    );
  }
  if (!item) {
    if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
    return <p>{t("work.item.loading")}</p>;
  }
  const work = workOf(item);
  if (!work) {
    const title = t("work.untitled.cleared");
    return (
      <ItemFrame title={title} tab={title} item={item}>
        <p>{t("work.item.cleared")}</p>
      </ItemFrame>
    );
  }
  if (item.type === "email" && work.type === "email") {
    return <EmailPage key={id} item={item} content={work.content} personId={person.user.id} />;
  }
  if (item.type !== "workpaper" || work.type !== "workpaper") return null;
  return <WorkpaperPage key={id} item={item} content={work.content} personId={person.user.id} />;
}
