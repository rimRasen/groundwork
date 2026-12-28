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

type Rule = Health["rules"][number];

/** A count that is held back (null) is no reason: being here would tell that there is one. */
const needsALook = ({ disputes, missed, hardForEveryone }: Rule) =>
  disputes > 0 || (missed ?? 0) > 0 || hardForEveryone;

/** The rules that give a reason to look at them stand first; the others can be opened. */
export function HealthTable({ health: { month, rules } }: { health: Health }) {
  const { t } = useTranslation();
  const first = rules.filter(needsALook);
  const others = rules.filter((rule) => !needsALook(rule));
  return (
    <>
      <section aria-labelledby="health-first" className="grid grid-cols-1 gap-2">
        <h2 id="health-first" className="text-lg font-semibold">
          {t("playbook.health.first.title")}
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {t(first.length > 0 ? "playbook.health.first.about" : "playbook.health.first.none")}
        </p>
        {first.length > 0 && (
          <Rules name={t("playbook.health.first.title")} month={month} rules={first} />
        )}
      </section>
      {others.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer underline underline-offset-4">
            {t("playbook.health.others", { count: others.length })}
          </summary>
          <div className="mt-3">
            <Rules
              name={t("playbook.health.others", { count: others.length })}
              month={month}
              rules={others}
            />
          </div>
        </details>
      )}
    </>
  );
}

function Rules({ name, month, rules }: { name: string; month: string; rules: Rule[] }) {
  const { t } = useTranslation();
  const number = cn(AS_CARDS.cell, "text-right tabular-nums");
  const label = (
    name: "opportunities" | "findings" | "disputes" | "upheld" | "falseAlarms" | "missed",
  ) => ({
    "data-label": t(`playbook.health.${name}`),
  });
  return (
    <Table aria-label={name} className={AS_CARDS.table}>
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
          <TableRow key={rule.id} className={cn(AS_CARDS.row, "max-lg:grid-cols-2 max-lg:gap-x-6")}>
            <TableHead
              scope="row"
              className={cn(AS_CARDS.title, "max-lg:col-span-2 py-2 whitespace-normal lg:min-w-56")}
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
                className={cn(AS_CARDS.cell, "max-lg:col-span-2 text-right text-muted-foreground")}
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
              className={cn(AS_CARDS.cell, "max-lg:col-span-2 whitespace-normal lg:min-w-44")}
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
