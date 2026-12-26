/** The reports a person can read, newest first. */
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Note } from "@/components/note";
import { Badge } from "@/components/ui/badge";
import { fullDate } from "@/dates";
import type { DeletedDraft, Listed } from "./queries";
import { monthsText } from "./words";

export function ReportList({ reports }: { reports: readonly Listed[] }) {
  return (
    <ul className="grid divide-y border-y">
      {reports.map((report) => (
        <Item key={report.id} report={report} />
      ))}
    </ul>
  );
}

function Item({ report }: { report: Listed }) {
  const { t } = useTranslation();
  const id = useId();
  const { junior, state, createdAt } = report;
  return (
    <li aria-labelledby={id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
      <Link
        id={id}
        to="/reports/$id"
        params={{ id: report.id }}
        className="font-medium underline underline-offset-4"
      >
        {t("reports.of", { name: junior.name, period: monthsText(t, report) })}
      </Link>
      <Badge variant="outline">{t(`reports.state.${state}`)}</Badge>
      <span className="text-muted-foreground">
        {t("reports.made", { date: fullDate(createdAt) })}
      </span>
    </li>
  );
}

/** Drafts that were never shared (D-030). The junior and their managers read the same line. */
export function DeletedDrafts({ drafts }: { drafts: readonly DeletedDraft[] }) {
  const { t } = useTranslation();
  if (drafts.length === 0) return null;
  return (
    <Note title={t("reports.deleted.title")}>
      <p>{t("reports.deleted.about")}</p>
      <ul className="grid divide-y border-y">
        {drafts.map((draft) => (
          <li key={draft.id} className="py-3">
            {t("reports.deleted.one", {
              ...{ name: draft.junior.name, period: monthsText(t, draft) },
              date: fullDate(draft.deletedAt),
            })}
          </li>
        ))}
      </ul>
    </Note>
  );
}
