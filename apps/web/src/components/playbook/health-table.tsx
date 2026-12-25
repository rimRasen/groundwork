/** The counts per rule, with the switch beside them. Never a word about a person. */
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AS_CARDS } from "@/components/as-cards";
import { sayFalseAlarms } from "@/components/progress/sentences";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { monthAndYear } from "@/dates";
import { cn } from "@/lib/utils";
import { RuleSwitch } from "./rule-switch";
import type { Health } from "./rules";

export function HealthTable({ health: { month, rules } }: { health: Health }) {
  const { t } = useTranslation();
  const number = cn(AS_CARDS.cell, "text-right tabular-nums");
  const label = (
    name: "opportunities" | "findings" | "disputes" | "upheld" | "falseAlarms" | "missed",
  ) => ({
    "data-label": t(`playbook.health.${name}`),
  });
  return (
    <Table aria-label={t("playbook.health.title")} className={AS_CARDS.table}>
      <TableHeader className={AS_CARDS.header}>
        <TableRow>
          <TableHead>{t("playbook.rule")}</TableHead>
          <TableHead className="text-right">{t("playbook.health.opportunities")}</TableHead>
          <TableHead className="text-right">{t("playbook.health.findings")}</TableHead>
          <TableHead className="text-right">{t("playbook.health.disputes")}</TableHead>
          <TableHead className="text-right">{t("playbook.health.upheld")}</TableHead>
          <TableHead>{t("playbook.health.falseAlarms")}</TableHead>
          <TableHead className="text-right">{t("playbook.health.missed")}</TableHead>
          <TableHead>{t("playbook.state")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={AS_CARDS.body}>
        {rules.map((rule) => (
          <TableRow key={rule.id} className={AS_CARDS.row}>
            <TableHead
              scope="row"
              className={cn(AS_CARDS.title, "py-2 whitespace-normal lg:min-w-56")}
            >
              <Link
                to="/playbook/$id"
                params={{ id: rule.id }}
                className="underline underline-offset-4"
              >
                {rule.title}
              </Link>
              <span className="block text-xs font-normal text-muted-foreground">
                {rule.id} · {t("playbook.versions.name", { version: rule.version })}
              </span>
              {rule.hardForEveryone && (
                <Badge variant="outline" className="mt-1">
                  {t("playbook.health.hard", { month: monthAndYear(month) })}
                </Badge>
              )}
            </TableHead>
            {rule.opportunities === null ? (
              <TableCell
                colSpan={2}
                className={cn(AS_CARDS.cell, "text-right text-muted-foreground")}
                {...label("opportunities")}
              >
                {t("playbook.health.heldBack")}
              </TableCell>
            ) : (
              <>
                <TableCell className={number} {...label("opportunities")}>
                  {rule.opportunities}
                </TableCell>
                <TableCell className={number} {...label("findings")}>
                  {rule.findings}
                </TableCell>
              </>
            )}
            <TableCell className={number} {...label("disputes")}>
              <span>
                {rule.disputes}
                {rule.waiting > 0 && (
                  <Link to="/disputes" className="block text-xs underline underline-offset-4">
                    {t("playbook.health.waiting", { count: rule.waiting })}
                  </Link>
                )}
              </span>
            </TableCell>
            <TableCell className={number} {...label("upheld")}>
              {rule.upheld}
            </TableCell>
            <TableCell
              className={cn(AS_CARDS.cell, "whitespace-normal lg:min-w-44")}
              {...label("falseAlarms")}
            >
              {sayFalseAlarms(t, rule)}
            </TableCell>
            {rule.missed === null ? (
              <TableCell
                className={cn(AS_CARDS.cell, "text-right text-muted-foreground")}
                {...label("missed")}
              >
                {t("playbook.health.heldBack")}
              </TableCell>
            ) : (
              <TableCell className={number} {...label("missed")}>
                {rule.missed}
              </TableCell>
            )}
            <TableCell className={AS_CARDS.cell} data-label={t("playbook.state")}>
              <RuleSwitch rule={rule} title={rule.title} compact />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
