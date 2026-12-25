import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WaitingForYou } from "@/components/waiting";
import { NewEmail } from "@/components/work/new-email";
import { NewWorkpaper } from "@/components/work/upload-workpaper";
import { workItemsQuery } from "@/components/work/work-items";
import { whenChanged } from "@/dates";
import { onlyFor } from "@/session";

/** The junior's home: everything they are working on. */
export const Route = createFileRoute("/_signed-in/work/")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: WorkPage,
});

/** On a phone the table scrolls sideways; the title stays, to show whose row it is. */
const TITLE_COLUMN =
  "whitespace-normal wrap-anywhere max-sm:sticky max-sm:left-0 max-sm:min-w-36 max-sm:bg-background";

function WorkPage() {
  const { t } = useTranslation();
  const navigate = Route.useNavigate();
  const { data: items, error, refetch } = useQuery(workItemsQuery);
  const open = (id: string) => void navigate({ to: "/work/$id", params: { id } });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle tab={t("nav.work")}>{t("nav.work")}</PageTitle>
        <div className="flex flex-wrap gap-3">
          <NewEmail onDone={open} />
          <NewWorkpaper onDone={open} />
        </div>
      </div>
      <WaitingForYou />
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!items && !error && <p>{t("work.loading")}</p>}
      {items?.length === 0 && <p>{t("work.empty")}</p>}
      {items && items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className={TITLE_COLUMN}>{t("work.title")}</TableHead>
              <TableHead>{t("work.kind")}</TableHead>
              <TableHead>{t("work.engagement")}</TableHead>
              <TableHead>{t("work.state")}</TableHead>
              <TableHead>{t("work.changed")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableHead scope="row" className={TITLE_COLUMN}>
                  <Link
                    to="/work/$id"
                    params={{ id: item.id }}
                    className="underline underline-offset-4"
                  >
                    {/* Only cleared work has no title at all. */}
                    {item.title ||
                      t(`work.untitled.${item.title === null ? "cleared" : item.type}`)}
                  </Link>
                </TableHead>
                <TableCell>{t(`work.kinds.${item.type}`)}</TableCell>
                <TableCell>{item.engagement}</TableCell>
                <TableCell>
                  <Badge variant="outline">{t(`work.states.${item.state}`)}</Badge>
                </TableCell>
                <TableCell>{whenChanged(t, item.updatedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-sm text-muted-foreground">{t("work.privacy")}</p>
    </div>
  );
}
