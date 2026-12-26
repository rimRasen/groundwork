/** A rule's history, newest first. Versions are never changed, so each can still be read. */
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { dayOf } from "@/dates";
import { FactsForJuniors } from "./facts-for-juniors";
import { namesOfParts } from "./labels";
import { RuleFacts } from "./rule-facts";
import { changedParts } from "./rule-form";
import { isWhole, type RuleText, type RuleWithVersions, type Skill } from "./rules";

type Version = Omit<RuleWithVersions["versions"][number], "rule"> & { rule: RuleText };
type Props = { versions: readonly Version[]; skills: readonly Skill[] };

export function RuleVersions({ versions, skills }: Props) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {t("playbook.versions.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("playbook.versions.about")}</p>
      <ol className="grid divide-y rounded-md border text-sm">
        {versions.map(({ version, scored, createdAt, rule }, i) => {
          const before = versions[i + 1];
          const parts = before ? changedParts(before.rule, rule) : [];
          return (
            <li key={version} className="grid gap-2 px-3 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{t("playbook.versions.name", { version })}</span>
                <time dateTime={createdAt}>{dayOf(createdAt)}</time>
                {isWhole(rule) && (
                  <span className="text-muted-foreground">
                    {t(scored ? "playbook.scored" : "playbook.notScored")}
                  </span>
                )}
                {i === 0 && <Badge variant="outline">{t("playbook.versions.now")}</Badge>}
              </div>
              {parts.length > 0 && (
                <p>{t("playbook.versions.changed", { parts: namesOfParts(t, parts) })}</p>
              )}
              {/* A junior isn't told of a change in what the page doesn't have. */}
              {before && parts.length === 0 && (
                <p>{t("playbook.versions.same", { version: before.version })}</p>
              )}
              {i > 0 && (
                <details>
                  <summary className="cursor-pointer underline underline-offset-4">
                    {t("playbook.versions.read", { version })}
                  </summary>
                  <div className="grid gap-4 pt-3">
                    <p className="font-medium">{rule.title}</p>
                    {isWhole(rule) ? (
                      <RuleFacts rule={rule} skills={skills} />
                    ) : (
                      <FactsForJuniors rule={rule} skills={skills} />
                    )}
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
