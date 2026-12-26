/** What a junior reads of a rule: what it asks for and why, not how it is checked (D-036). */
import { useTranslation } from "react-i18next";
import { Fact, Facts, Source } from "./rule-facts";
import type { RuleForJuniors, Skill } from "./rules";

type Props = {
  rule: RuleForJuniors;
  skills: readonly Skill[];
  /** Only for the version in use: reasons and sections have no versions. */
  now?: { reason: string };
};

export function FactsForJuniors({ rule, skills, now }: Props) {
  const { t } = useTranslation();
  return (
    <Facts>
      <Fact name={t("playbook.fields.statement")}>{rule.statement}</Fact>
      {now && <Fact name={t("playbook.junior.reason")}>{now.reason}</Fact>}
      <Fact name={t("playbook.fields.skill")}>
        {skills.find(({ id }) => id === rule.skill)?.name ?? rule.skill}
      </Fact>
      <Fact name={t("playbook.fields.severity")}>{t(`playbook.severities.${rule.severity}`)}</Fact>
      <Fact name={t("playbook.source")}>
        {now ? <Source source={rule.source} /> : t("playbook.sourceText", rule.source)}
      </Fact>
    </Facts>
  );
}
