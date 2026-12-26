import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { isWhole, playbookQuery, type RuleNow, type Skill } from "@/components/playbook/rules";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** The rules, grouped by skill. Everyone reads them, admins also change them. */
export const Route = createFileRoute("/_signed-in/playbook/")({
  component: PlaybookPage,
});

function PlaybookPage() {
  const { t } = useTranslation();
  const { person } = Route.useRouteContext();
  const isJunior = person.role === "junior";
  const { data: playbook, error, refetch } = useQuery(playbookQuery);
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <PageTitle tab={t("nav.playbook")}>{t("nav.playbook")}</PageTitle>
        <p className="text-sm text-muted-foreground">
          {t(isJunior ? "playbook.junior.about" : "playbook.about")}
        </p>
        {person.role === "admin" && (
          <Link to="/playbook/health" className="w-fit text-sm underline underline-offset-4">
            {t("playbook.health.open")}
          </Link>
        )}
      </div>
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!playbook && !error && <p>{t("playbook.loading")}</p>}
      {playbook?.skills.map((skill) => (
        <SkillRules
          key={skill.id}
          skill={skill}
          rules={playbook.rules.filter(({ rule }) => rule.skill === skill.id)}
        />
      ))}
    </div>
  );
}

function SkillRules({ skill, rules }: { skill: Skill; rules: readonly RuleNow[] }) {
  const { t } = useTranslation();
  const id = `skill-${skill.id}`;
  // A junior isn't told how a rule is checked.
  const withCheck = rules.every(({ rule }) => isWhole(rule));
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {skill.name}
        </h2>
        <p className="text-sm text-muted-foreground">
          {skill.area} · {skill.description}
        </p>
      </div>
      {rules.length === 0 ? (
        <p className="text-sm">{t("playbook.noRules")}</p>
      ) : (
        <Table aria-labelledby={id} className="sm:table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="sm:w-1/2">{t("playbook.rule")}</TableHead>
              <TableHead>{t("playbook.severity")}</TableHead>
              {withCheck && <TableHead>{t("playbook.checkedBy")}</TableHead>}
              <TableHead>{t("playbook.state")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map(({ id: key, enabled, rule }) => (
              <TableRow key={key}>
                <TableHead scope="row" className="py-2 whitespace-normal">
                  <Link
                    to="/playbook/$id"
                    params={{ id: key }}
                    className="underline underline-offset-4"
                  >
                    {rule.title}
                  </Link>
                  <span className="block text-xs font-normal text-muted-foreground">{key}</span>
                </TableHead>
                <TableCell>{t(`playbook.severities.${rule.severity}`)}</TableCell>
                {isWhole(rule) ? (
                  <>
                    <TableCell>{t(`playbook.checkTypes.${rule.check.type}`)}</TableCell>
                    <TableCell>{t(enabled ? "playbook.on" : "playbook.off")}</TableCell>
                  </>
                ) : (
                  <TableCell>{t(enabled ? "playbook.junior.on" : "playbook.junior.off")}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
