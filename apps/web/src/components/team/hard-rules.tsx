/**
 * The rules that were hard for everyone, as a question to the standard and the training
 * (M7.2). No link to the rule: the playbook's pages are the admin's.
 */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { monthAndYear } from "@/dates";
import { hardRulesQuery } from "../manager-view/queries";

type Props = {
  month: string;
  /** The skills' names by their id. */
  names: ReadonlyMap<string, string>;
};

export function HardRules({ month, names }: Props) {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(hardRulesQuery(month));
  const about = { month: monthAndYear(month) };
  return (
    <Note title={t("team.hard.title")}>
      {error && !data && <LoadError error={error} onRetry={() => void refetch()} />}
      {!data && !error && <p>{t("team.hard.loading")}</p>}
      {data?.rules.length === 0 && <p>{t("team.hard.none", about)}</p>}
      {data && data.rules.length > 0 && (
        <>
          <ul className="grid gap-2">
            {data.rules.map(({ id, title, skill, juniors }) => (
              <li key={id} className="rounded-md border bg-card p-3">
                <p className="font-medium">{title}</p>
                <p>{t("team.hard.rule", { skill: names.get(skill) ?? skill, count: juniors })}</p>
              </li>
            ))}
          </ul>
          <p>{t("team.hard.ask")}</p>
          <p className="text-muted-foreground">{t("team.hard.scope", about)}</p>
        </>
      )}
    </Note>
  );
}
