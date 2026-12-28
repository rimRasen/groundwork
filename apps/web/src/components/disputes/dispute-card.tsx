/**
 * One dispute: what the rule asks, what the junior says, and the work with every place that
 * was found. The marks are those the junior saw. Nothing here says who it is.
 */
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { RuleFacts } from "@/components/playbook/rule-facts";
import type { Skill } from "@/components/playbook/rules";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmailText } from "@/components/work/email-text";
import { markedCells } from "@/components/work/marked-cells";
import { marksOf, startTraces } from "@/components/work/marks";
import { Sheet } from "@/components/work/sheet";
import { type AnyWork, workOf } from "@/components/work/work-items";
import { utcDate } from "@/dates";
import type { Dispute } from "./queries";

type Props = {
  dispute: Dispute;
  skills: readonly Skill[];
  /** Gets a message that says what was done. */
  onDone: (message: string) => void;
};

export function DisputeCard({ dispute, skills, onDone }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { status, reason, rule, disputedOn, places } = dispute;
  const { title, statement } = rule.rule;
  const work = workOf(dispute);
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
            {[
              rule.id,
              t("playbook.versions.name", { version: rule.version }),
              t("disputes.on", { day: utcDate(disputedOn) }),
            ].join(" · ")}
          </p>
        </div>
        {status !== "open" && <Badge variant="outline">{t(`disputes.states.${status}`)}</Badge>}
      </div>
      <p>{statement}</p>
      {rule.newestVersion > rule.version && (
        <p>
          {t("disputes.changed")}{" "}
          <Link
            to="/playbook/$id"
            params={{ id: rule.id }}
            className="underline underline-offset-4"
          >
            {t("disputes.now")}
          </Link>
        </p>
      )}
      <details>
        <summary className="w-fit cursor-pointer underline underline-offset-4">
          {t("disputes.wholeRule")}
        </summary>
        <div className="mt-3">
          <RuleFacts rule={rule.rule} skills={skills} />
        </div>
      </details>
      {work ? (
        <>
          <p className="wrap-anywhere whitespace-pre-wrap">
            <span className="font-medium">{t("disputes.reason")}</span>{" "}
            {reason ? t("disputes.quote", { reason }) : t("disputes.noReason")}
          </p>
          <div className="grid min-w-0 gap-2">
            <p className="text-muted-foreground">
              {t("disputes.places", { count: places.length })}
              {places.every(({ kind }) => kind === "question") && ` ${t("disputes.unsure")}`}
            </p>
            <div className="min-w-0 rounded-md border bg-background p-4 pl-6">
              <Work work={work} places={places} />
            </div>
          </div>
        </>
      ) : (
        <p>{t("disputes.textGone")}</p>
      )}
      {status === "open" && (
        <div className="flex flex-wrap gap-2">
          <Decide dispute={dispute} decision="upheld" onDone={onDone} />
          <Decide dispute={dispute} decision="rejected" onDone={onDone} />
        </div>
      )}
    </article>
  );
}

function Work({ work, places }: { work: AnyWork; places: Dispute["places"] }) {
  const { t } = useTranslation();
  const found = places.map((place) => ({ ...place, threadId: null }));
  if (work.type === "email") {
    return <EmailText content={work.content} marks={marksOf(found, startTraces(work.content))} />;
  }
  const marks = markedCells(found, work.content);
  return (
    <div className="grid min-w-0 gap-2">
      {marks.every(({ cells }) => cells.length === 0) && <p>{t("disputes.notThere")}</p>}
      <Sheet content={work.content} marks={marks} />
    </div>
  );
}

type DecideProps = Pick<Props, "dispute" | "onDone"> & { decision: "upheld" | "rejected" };

/** Asks once more, because a decision can't be taken back. */
function Decide({ dispute, decision, onDone }: DecideProps) {
  const { t } = useTranslation();
  const { id, rule } = dispute;
  const about = { title: rule.rule.title };
  return (
    <FormDialog
      trigger={
        <Button variant="outline" aria-label={t(`disputes.${decision}.openFor`, about)}>
          {t(`disputes.${decision}.open`)}
        </Button>
      }
      title={t(`disputes.${decision}.title`)}
      description={t(`disputes.${decision}.about`)}
      submit={t(`disputes.${decision}.submit`)}
      send={async () => {
        try {
          const json = { decision };
          await answer(api.admin.disputes[":id"].$put({ param: { id }, json }));
          return t(`disputes.${decision}.done`, about);
        } catch (error) {
          // It leaves the list now, and an error would go with it.
          const isOver =
            error instanceof ApiError &&
            (error.code === "already_decided" || error.code === "dispute_expired");
          if (!isOver) throw error;
          return t(`errors.${error.code as "already_decided" | "dispute_expired"}`);
        }
      }}
      onDone={onDone}
    >
      {null}
    </FormDialog>
  );
}
