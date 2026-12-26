/** Everything one version of a rule says, for managers and admins to read. */
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { LoadError } from "@/components/load-error";
import { nameOfPlace, settingsOf } from "./labels";
import { type Rule, type RuleText, type Skill, sectionQuery } from "./rules";

type Props = {
  rule: Rule;
  skills: readonly Skill[];
  /** Shows the section's text too. Only for the version in use: sections have no versions. */
  withSection?: boolean;
};

export function RuleFacts({ rule, skills, withSection = false }: Props) {
  const { t } = useTranslation();
  const { check, applies_when: applies, questions = [] } = rule;
  const settings = settingsOf(t, rule);
  return (
    <Facts>
      <Fact name={t("playbook.fields.statement")}>{rule.statement}</Fact>
      <Fact name={t("playbook.fields.skill")}>
        {skills.find(({ id }) => id === rule.skill)?.name ?? rule.skill}
      </Fact>
      <Fact name={t("playbook.fields.severity")}>{t(`playbook.severities.${rule.severity}`)}</Fact>
      <Fact name={t("playbook.fields.examples-good")}>{rule.examples.good.trimEnd()}</Fact>
      <Fact name={t("playbook.fields.examples-bad")}>{rule.examples.bad.trimEnd()}</Fact>
      <Fact name={t("playbook.edit.questions")}>
        {questions.length === 0 ? (
          t("playbook.noQuestions")
        ) : (
          <ul className="grid gap-1">
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        )}
      </Fact>
      <Fact name={t("playbook.source")}>
        {withSection ? <Source source={rule.source} /> : t("playbook.sourceText", rule.source)}
      </Fact>
      <Fact name={t("playbook.appliesWhen")}>
        <ul className="grid gap-1">
          {applies.when.length === 0 && <li>{t(`playbook.always.${rule.applies_to}`)}</li>}
          {applies.when.map((condition) => (
            <li key={condition}>{t(`playbook.conditions.${condition}`)}</li>
          ))}
          {applies.judged && <li>{t("playbook.judged", { sentence: applies.judged })}</li>}
          {applies.scope === "each_line" && <li>{t("playbook.eachLine")}</li>}
        </ul>
      </Fact>
      <Fact name={t("playbook.howChecked")}>
        {check.type === "deterministic"
          ? t(`playbook.functions.${check.function}`)
          : t("playbook.aiJudged")}
      </Fact>
      {check.type === "ai_judged" && (
        <Fact name={t("playbook.fields.check-criterion")}>{check.criterion}</Fact>
      )}
      {settings.map(({ path, name, text }) => (
        <Fact key={path} name={name}>
          {text}
        </Fact>
      ))}
      <Fact name={t("playbook.place")}>{nameOfPlace(t, rule)}</Fact>
    </Facts>
  );
}

export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-[11rem_1fr]">{children}</dl>
);

export function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:col-span-2 sm:grid-cols-subgrid">
      <dt className="font-medium">{name}</dt>
      <dd className="min-w-0 whitespace-pre-line wrap-anywhere">{children}</dd>
    </div>
  );
}

export function Source({ source }: Pick<RuleText, "source">) {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(sectionQuery(source));
  const missing = error instanceof ApiError && error.code === "section_not_found";
  return (
    <div className="grid gap-2">
      <span>
        {t("playbook.sourceText", {
          document: data?.document.name ?? source.document,
          section: source.section,
        })}
      </span>
      {missing && <span className="text-muted-foreground">{t("playbook.noSection")}</span>}
      {error && !missing && <LoadError error={error} onRetry={() => void refetch()} />}
      {data && (
        <details>
          <summary className="cursor-pointer underline underline-offset-4">
            {t("playbook.readSection")}
          </summary>
          <div className="mt-2 rounded-md border bg-muted px-3 py-2">
            <p className="font-medium">
              {data.section} {data.title}
            </p>
            <p>{data.text}</p>
          </div>
        </details>
      )}
    </div>
  );
}
