/** One report of a missed problem for an admin: the note, the work with the place, and the
 * four ways to decide. Nothing here says whose work it is or who reported it. */
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import type { RuleNow } from "@/components/playbook/rules";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmailText } from "@/components/work/email-text";
import { markedCells } from "@/components/work/marked-cells";
import { marksOf, startTraces } from "@/components/work/marks";
import { Sheet } from "@/components/work/sheet";
import { type AnyWork, workOf } from "@/components/work/work-items";
import { utcDate } from "@/dates";
import { AddExample } from "./add-example";
import type { Missed } from "./queries";
import { Repeated } from "./repeated";

type Props = {
  missed: Missed;
  rules: readonly RuleNow[];
  /** Gets a message that says what was done. */
  onDone: (message: string) => void;
};

export function MissedCard({ missed, rules, onDone }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { status, note, rule, decidedRule, neededRule, reportedOn } = missed;
  const titleOf = (key: string) => rules.find((one) => one.id === key)?.rule.title ?? key;
  const work = workOf(missed);
  const title = rule ? titleOf(rule) : t("missed.card.noRule");
  return (
    <article
      aria-labelledby={id}
      className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4 text-sm text-card-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1">
          <h2 id={id} className="text-base font-semibold wrap-anywhere">
            {title}
          </h2>
          <p className="text-muted-foreground">
            {[rule, t("missed.card.on", { day: utcDate(reportedOn) })].filter(Boolean).join(" · ")}
          </p>
        </div>
        {status !== "open" && <Badge variant="outline">{t(`missed.states.${status}`)}</Badge>}
      </div>
      {rule && (
        <Link
          to="/playbook/$id"
          params={{ id: rule }}
          className="w-fit underline underline-offset-4"
        >
          {t("missed.card.readRule")}
        </Link>
      )}
      {decidedRule && decidedRule !== rule && (
        <p>{t("missed.card.decidedRule", { title: titleOf(decidedRule) })}</p>
      )}
      {neededRule && (
        <p className="wrap-anywhere whitespace-pre-wrap">
          {t("missed.card.neededRule", { text: neededRule })}
        </p>
      )}
      {work ? (
        <>
          <p className="wrap-anywhere whitespace-pre-wrap">
            <span className="font-medium">{t("missed.card.note")}</span>{" "}
            {t("missed.quote", { text: note ?? "" })}
          </p>
          <div className="grid min-w-0 gap-2">
            <p className="text-muted-foreground">
              {t(missed.location ? "missed.card.place" : "missed.card.missing")}
            </p>
            <div className="min-w-0 rounded-md border bg-background p-4 pl-6">
              <Work missed={missed} work={work} />
            </div>
          </div>
        </>
      ) : (
        <p>{t("disputes.textGone")}</p>
      )}
      {status === "open" && (
        <div className="flex flex-wrap gap-2">
          <AddExample missed={missed} title={title} rules={rules} onDone={onDone} />
          <FoundNow missed={missed} title={title} rules={rules} onDone={onDone} />
          <RuleNeeded missed={missed} title={title} rules={rules} onDone={onDone} />
          <Reject missed={missed} title={title} rules={rules} onDone={onDone} />
        </div>
      )}
    </article>
  );
}

function Work({ missed, work }: { missed: Missed; work: AnyWork }) {
  const { id, location, span } = missed;
  const place = { id, kind: "problem" as const, span, quote: null, threadId: null };
  const places = location ? [{ ...place, location }] : [];
  return work.type === "email" ? (
    <EmailText content={work.content} marks={marksOf(places, startTraces(work.content))} />
  ) : (
    <Sheet content={work.content} marks={markedCells(places, work.content)} />
  );
}

export type DecideProps = Props & { title: string };

/** The rules this work can break. The reported one is chosen already. */
export function RuleField({ missed, rules }: Pick<Props, "missed" | "rules">) {
  const { t } = useTranslation();
  return (
    <SelectField
      label={t("missed.rule")}
      name="rule"
      required
      defaultValue={missed.rule ?? ""}
      options={[
        { value: "", text: t("missed.chooseRule") },
        ...rules
          .filter(({ rule }) => rule.applies_to === missed.type)
          .map(({ id, rule }) => ({ value: id, text: `${rule.title} (${id})` })),
      ]}
    />
  );
}

/** Too late: the report leaves the list now, and an error in the dialog would go with it. */
export async function unlessOver(t: TFunction, done: Promise<string>) {
  return done.catch((error: unknown) => {
    const code = error instanceof ApiError ? error.code : "";
    if (code !== "already_decided" && code !== "missed_problem_expired") throw error;
    return t(`errors.${code}`);
  });
}

type Json = Parameters<(typeof api.admin)["missed-problems"][":id"]["$put"]>[0]["json"];
const decide = (id: string, json: Json) =>
  answer(api.admin["missed-problems"][":id"].$put({ param: { id }, json }));

function FoundNow({ missed, title, rules, onDone }: DecideProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      trigger={
        <Button variant="outline" aria-label={t("missed.foundNow.openFor", { title })}>
          {t("missed.foundNow.open")}
        </Button>
      }
      title={t("missed.foundNow.title")}
      description={t("missed.foundNow.about")}
      submit={t("missed.foundNow.submit")}
      send={(form) =>
        unlessOver(
          t,
          decide(missed.id, { decision: "found_now", rule: String(form.get("rule")) }).then(() =>
            t("missed.foundNow.done"),
          ),
        )
      }
      onDone={onDone}
    >
      <RuleField missed={missed} rules={rules} />
    </FormDialog>
  );
}

function RuleNeeded({ missed, title, onDone }: DecideProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      trigger={
        <Button variant="outline" aria-label={t("missed.ruleNeeded.openFor", { title })}>
          {t("missed.ruleNeeded.open")}
        </Button>
      }
      title={t("missed.ruleNeeded.title")}
      description={t("missed.ruleNeeded.about")}
      submit={t("missed.ruleNeeded.submit")}
      fields={["neededRule"]}
      send={(form) => {
        const neededRule = String(form.get("neededRule"));
        return unlessOver(
          t,
          decide(missed.id, { decision: "rule_needed", neededRule }).then(() =>
            t("missed.ruleNeeded.done"),
          ),
        );
      }}
      onDone={onDone}
    >
      {(wrong, error) => (
        <>
          <TextAreaField
            label={t("missed.ruleNeeded.text")}
            hint={t("missed.ruleNeeded.hint")}
            name="neededRule"
            required
            error={wrong("neededRule") ? t("missed.ruleNeeded.wrong") : undefined}
          />
          <Repeated error={error} />
        </>
      )}
    </FormDialog>
  );
}

function Reject({ missed, title, onDone }: DecideProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      trigger={
        <Button variant="outline" aria-label={t("missed.rejected.openFor", { title })}>
          {t("missed.rejected.open")}
        </Button>
      }
      title={t("missed.rejected.title")}
      description={t("missed.rejected.about")}
      submit={t("missed.rejected.submit")}
      send={() =>
        unlessOver(
          t,
          decide(missed.id, { decision: "rejected" }).then(() => t("missed.rejected.done")),
        )
      }
      onDone={onDone}
    >
      {null}
    </FormDialog>
  );
}
