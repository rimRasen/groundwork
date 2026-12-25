/**
 * What a manager can do with a report: share it, then make it final (M7.6). Neither can be
 * undone, so each says first what happens and who reads what.
 */
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Note } from "@/components/note";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import { dateAndTime } from "@/dates";
import { errorText } from "@/error-text";
import { isOpen } from "../questions/answer";
import { finalFrom, isOutdated, type Report, readReport, readReportAgain } from "./queries";

/** Whether this moment is over. The page changes by itself when it comes. */
export function useIsPast(moment: Date) {
  const at = moment.getTime();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!(at > now)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [at, now]);
  return at <= now;
}

export function NextStep({ report }: { report: Report }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { news, onDone } = useNews(() => readReportAgain(queryClient, report.id));
  // The report as it was when a dialog opened. The step stays the same while it is open, also
  // when another tab was faster: then sending says so.
  const [opened, setOpened] = useState<Report>();
  const shown = opened ?? report;
  const isOver = useIsPast(finalFrom(shown));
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
  const waits = state === "shared" && !isOver;
  const isAsked = state !== "draft" && shown.questions.some(isOpen);
  const canBeFinal = !isAsked && (state === "commented" || (state === "shared" && isOver));
  return (
    <Note title={t("reports.next.title")}>
      {news}
      {state === "draft" && <p>{t("reports.next.draft", { name })}</p>}
      {isAsked && <p>{t("reports.next.question", { name })}</p>}
      {state === "commented" && !isAsked && <p>{t("reports.next.commented", { name })}</p>}
      {waits && (
        <>
          <p>{t("reports.next.waiting", { name, moment: dateAndTime(finalFrom(shown)) })}</p>
          <p>{t("reports.next.waitingWhy", { name })}</p>
        </>
      )}
      {state === "shared" && isOver && !isAsked && <p>{t("reports.next.noComment", { name })}</p>}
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
          {state === "shared" && <p>{t("reports.final.noComment", { name })}</p>}
        </Step>
      )}
    </Note>
  );
}

type StepProps = {
  name: string;
  words: "share" | "final";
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
  return (
    <FormDialog
      {...dialog}
      trigger={<Button className="w-fit">{open}</Button>}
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
