/** The counts per rule, with the switch beside them. Never a word about a person. */
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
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
import { RuleSwitch } from "./rule-switch";
import type { Health } from "./rules";

export function HealthTable({ health: { month, rules } }: { health: Health }) {
  const { t } = useTranslation();
  const number = "text-right tabular-nums";
  return (
    <Table aria-label={t("playbook.health.title")}>
      <TableHeader>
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
      <TableBody>
        {rules.map((rule) => (
          <TableRow key={rule.id}>
            <TableHead
              scope="row"
              className="min-w-56 py-2 whitespace-normal max-sm:sticky max-sm:left-0 max-sm:min-w-40 max-sm:bg-background"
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
              <TableCell colSpan={2} className="text-right text-muted-foreground">
                {t("playbook.health.heldBack")}
              </TableCell>
            ) : (
              <>
                <TableCell className={number}>{rule.opportunities}</TableCell>
                <TableCell className={number}>{rule.findings}</TableCell>
              </>
            )}
            <TableCell className={number}>
              {rule.disputes}
              {rule.waiting > 0 && (
                <Link to="/disputes" className="block text-xs underline underline-offset-4">
                  {t("playbook.health.waiting", { count: rule.waiting })}
                </Link>
              )}
            </TableCell>
            <TableCell className={number}>{rule.upheld}</TableCell>
            <TableCell className="min-w-44 whitespace-normal">{sayFalseAlarms(t, rule)}</TableCell>
            {rule.missed === null ? (
              <TableCell className="text-right text-muted-foreground">
                {t("playbook.health.heldBack")}
              </TableCell>
            ) : (
              <TableCell className={number}>{rule.missed}</TableCell>
            )}
            <TableCell>
              <RuleSwitch rule={rule} title={rule.title} compact />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
