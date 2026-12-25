/**
 * What a manager can do with a report: share it, then make it final (M7.6), or delete a draft
 * of their own (D-030). None can be undone, so each says first what happens and who reads what.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Note } from "@/components/note";
import { Button } from "@/components/ui/button";
import { useIsPast } from "@/components/use-is-past";
import { useNews } from "@/components/use-news";
import { dateAndTime } from "@/dates";
import { errorText } from "@/error-text";
import { isOpen } from "../questions/answer";
import {
  finalFrom,
  heldUntil,
  isOutdated,
  type Report,
  readReport,
  readReportAgain,
  reportQuery,
} from "./queries";

export function NextStep({ report, me }: { report: Report; me: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isDeleted = useRef(false);
  const { news, onDone } = useNews(() => readReportAgain(queryClient, report.id));
  // The report as it was when a dialog opened. The step stays the same while it is open, also
  // when another tab was faster: then sending says so.
  const [opened, setOpened] = useState<Report>();
  const shown = opened ?? report;
  const isOver = useIsPast(finalFrom(shown));
  const holds = heldUntil(shown);
  const isHeld = !useIsPast(holds);
  const { state } = shown;
  if (state === "final" && !news) return null;
  const { name } = shown.junior;
  const step = {
    name,
    onOpen: () => setOpened(report),
    onClose: () => setOpened(undefined),
    onDone: async (message: string) => {
      await onDone(message);
      setOpened(undefined);
    },
  };
  const isShared = state === "shared" || state === "commented";
  const isDone = shown.doneAt !== null;
  const waits = isShared && !isDone && !isOver;
  const canBeFinal = isShared && !waits && !isHeld;
  const ends = finalFrom(shown);
  /** Without an answer. The 7 days can end later than the question's ten. */
  const unansweredFrom = waits && ends > holds ? ends : holds;
  const hasComment = shown.comments.length > 0;
  const isUnanswered = shown.questions.some(isOpen);
  /** The trace is on the page with all reports, and nothing is left here. */
  const leave = async () => {
    await navigate({ to: "/reports" });
    queryClient.removeQueries({ queryKey: reportQuery(shown.id).queryKey });
    await queryClient.invalidateQueries({ queryKey: ["reports"] });
  };
  return (
    <Note title={t("reports.next.title")}>
      {news}
      {state === "draft" && <p>{t("reports.next.draft", { name })}</p>}
      {isShared && isHeld && (
        <p>{t("reports.next.question", { name, moment: dateAndTime(unansweredFrom) })}</p>
      )}
      {isShared && isDone && <p>{t("reports.next.done", { name })}</p>}
      {waits && (
        <>
          <p>{t("reports.next.waiting", { name, moment: dateAndTime(ends) })}</p>
          <p>{t("reports.next.waitingWhy", { name })}</p>
        </>
      )}
      {isShared && !isDone && isOver && <p>{t("reports.next.over")}</p>}
      {canBeFinal && (
        <p>{t(hasComment ? "reports.next.commented" : "reports.next.noComment", { name })}</p>
      )}
      {canBeFinal && isUnanswered && <p>{t("reports.next.unanswered")}</p>}
      {state === "draft" && (
        <Step
          {...step}
          words="share"
          send={() => answer(api.reports[":id"].share.$post({ param: { id: shown.id } }))}
        >
          <p>{t("reports.share.then", { name })}</p>
          <p>{t("reports.share.tell", { name })}</p>
        </Step>
      )}
      {state === "draft" && shown.manager?.id === me && (
        <Step
          {...step}
          words="delete"
          send={async () => {
            await answer(api.reports[":id"].$delete({ param: { id: shown.id } }));
            isDeleted.current = true;
          }}
          onDone={(message) => (isDeleted.current ? leave() : step.onDone(message))}
        >
          <p>{t("reports.delete.trace", { name })}</p>
        </Step>
      )}
      {canBeFinal && (
        <Step
          {...step}
          words="final"
          send={async () => {
            // What becomes final is what is there now, so it must be what the manager read.
            const now = await readReport(shown.id);
            const isSame = JSON.stringify(now) === JSON.stringify(shown);
            if (!isSame && now.state !== "final") return t("reports.final.changed");
            await answer(api.reports[":id"].finalize.$post({ param: { id: shown.id } }));
          }}
        >
          <p>{t("reports.final.who", { name })}</p>
          {!hasComment && <p>{t("reports.final.noComment", { name })}</p>}
          {isUnanswered && <p>{t("reports.final.unanswered")}</p>}
        </Step>
      )}
    </Note>
  );
}

type StepProps = {
  name: string;
  words: "share" | "final" | "delete";
  onOpen: () => void;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  /** Answers with a message when it didn't do the step. */
  send: () => Promise<unknown>;
  children: ReactNode;
};

function Step({ name, words, onDone, send, children, ...dialog }: StepProps) {
  const { t } = useTranslation();
  const open = t(`reports.${words}.open`, { name });
  const isDelete = words === "delete";
  return (
    <FormDialog
      {...dialog}
      trigger={
        <Button variant={isDelete ? "outline" : "default"} className="w-fit">
          {open}
        </Button>
      }
      destructive={isDelete}
      title={t(`reports.${words}.title`, { name })}
      description={t(`reports.${words}.about`, { name })}
      submit={open}
      send={async () => {
        try {
          const instead = await send();
          return typeof instead === "string" ? instead : t(`reports.${words}.done`, { name });
        } catch (error) {
          if (isOutdated(error)) return errorText(t, error);
          throw error;
        }
      }}
      onDone={(message) => void onDone(message)}
    >
      <div className="grid gap-2 text-sm">
        <p className="font-medium">{t(`reports.${words}.forever`)}</p>
        {children}
      </div>
    </FormDialog>
  );
}
