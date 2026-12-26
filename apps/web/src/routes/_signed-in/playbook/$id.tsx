import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { EditRule } from "@/components/playbook/edit-rule";
import { FactsForJuniors } from "@/components/playbook/facts-for-juniors";
import { RuleFacts } from "@/components/playbook/rule-facts";
import { RuleSwitch } from "@/components/playbook/rule-switch";
import { RuleVersions } from "@/components/playbook/rule-versions";
import { hasWholeRule, playbookQuery, ruleQuery } from "@/components/playbook/rules";
import { Button } from "@/components/ui/button";

/** One rule: what it says, its history, and for an admin the form to edit it. */
export const Route = createFileRoute("/_signed-in/playbook/$id")({
  component: () => {
    const { id } = Route.useParams();
    // Another rule starts afresh, without this one's form or message.
    return <RulePage key={id} id={id} />;
  },
});

function RulePage({ id }: { id: string }) {
  const { t } = useTranslation();
  const isAdmin = Route.useRouteContext().person.role === "admin";
  const one = useQuery(ruleQuery(id));
  const all = useQuery(playbookQuery);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string>();

  const back = (
    <Link to="/playbook" className="text-sm underline underline-offset-4">
      {t("playbook.back")}
    </Link>
  );
  const error = one.error ?? all.error;
  if (error instanceof ApiError && error.code === "rule_not_found") {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageTitle tab={t("playbook.notFound")}>{t("playbook.notFound")}</PageTitle>
        <p>{t("playbook.notFoundAbout")}</p>
        {back}
      </div>
    );
  }
  const { data: rule } = one;
  const { data: playbook } = all;
  if (!rule || !playbook) {
    const retry = () => void Promise.all([one.refetch(), all.refetch()]);
    return error ? <LoadError error={error} onRetry={retry} /> : <p>{t("playbook.opening")}</p>;
  }
  const whole = hasWholeRule(rule) ? rule : undefined;
  if (editing && whole) {
    return (
      <EditRule
        rule={whole}
        playbook={playbook}
        onCancel={() => setEditing(false)}
        onDone={(text) => {
          setEditing(false);
          setNotice(text);
        }}
      />
    );
  }
  const { title, applies_to: work } = rule.rule;
  const kinds = [
    rule.id,
    t("playbook.versions.name", { version: rule.version }),
    ...(whole ? [t(`playbook.checkTypes.${whole.rule.check.type}`)] : []),
    t(`playbook.workTypes.${work}`),
    ...(whole ? [t(rule.scored ? "playbook.scored" : "playbook.notScored")] : []),
    // An admin has the switch, and a junior a sentence.
    ...(whole && !isAdmin ? [t(rule.enabled ? "playbook.on" : "playbook.off")] : []),
  ];
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        {back}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle tab={title}>{title}</PageTitle>
          {isAdmin && (
            <Button
              onClick={() => {
                setNotice(undefined);
                setEditing(true);
              }}
            >
              {t("playbook.edit.open")}
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{kinds.join(" · ")}</p>
      </div>
      {/* A new title takes the focus when it arrives, so the notice then takes it back. */}
      {notice && <Notice key={title} text={notice} />}
      {error && <LoadError error={error} onRetry={() => void one.refetch()} />}
      {isAdmin && <RuleSwitch rule={rule} title={title} />}
      {hasWholeRule(rule) ? (
        <>
          {!rule.scored && <Aside>{t("playbook.notScoredAbout")}</Aside>}
          <section aria-label={t("playbook.details")}>
            <RuleFacts rule={rule.rule} skills={playbook.skills} withSection />
          </section>
        </>
      ) : (
        <>
          {!rule.enabled && <Aside>{t("playbook.junior.offAbout")}</Aside>}
          {rule.enabled && !rule.scored && <Aside>{t("playbook.junior.notScoredAbout")}</Aside>}
          <section aria-label={t("playbook.details")}>
            <FactsForJuniors rule={rule.rule} skills={playbook.skills} now={rule} />
          </section>
          {rule.enabled && <Aside>{t("playbook.junior.mentor")}</Aside>}
        </>
      )}
      <RuleVersions versions={rule.versions} skills={playbook.skills} />
    </div>
  );
}

const Aside = ({ children }: { children: string }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** What was just done. It takes the focus, because the button that was used is gone. */
function Notice({ text }: { text: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => line.current?.focus(), []);
  return (
    <p
      ref={line}
      tabIndex={-1}
      className="rounded-md border bg-muted px-3 py-2 text-sm outline-none"
    >
      {text}
    </p>
  );
}
