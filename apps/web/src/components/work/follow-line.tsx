/** Says which file is followed, when a version of it came last, and what is wrong now. */
import type { TFunction } from "i18next";
import { type Ref, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { whenChanged } from "@/dates";
import { errorText } from "@/error-text";
import { issueText } from "./file-field";
import type { Following, Trouble } from "./follow-file";
import { isAnswerable, SheetQuestion } from "./sheet-question";
import { useSheetQuestions } from "./use-sheet-questions";

type Props = { following: Following; ref: Ref<HTMLDivElement> };

export function FollowLine({ following, ref }: Props) {
  const { t } = useTranslation();
  const { name, takenAt, trouble, ended } = useSyncExternalStore(
    following.subscribe,
    following.read,
  );
  /** While the dialog is open, what the line says can change, and the dialog has to stay. */
  const [isAnswering, setAnswering] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => line.current as HTMLDivElement);
  const when = whenChanged(t, takenAt);
  const isAsking = trouble?.kind === "marks" || trouble?.kind === "other";
  return (
    <div
      ref={line}
      tabIndex={-1}
      data-follow
      className="grid gap-2 rounded-md border px-3 py-2 text-sm outline-none wrap-anywhere"
    >
      {/* One box for all of it, so that screen readers read out what changes. */}
      <div role="status" className="grid gap-1">
        {ended ? (
          <p>{t(`work.follow.ended.${ended}`, { name })}</p>
        ) : (
          <p>{t("work.follow.on", { name, when })}</p>
        )}
        {trouble && <p className="font-medium">{troubleText(t, trouble, when)}</p>}
      </div>
      {!ended && (
        <div className="flex flex-wrap items-center gap-2">
          {isAsking && (
            <Button size="sm" variant="outline" onClick={() => void following.takeAnyway()}>
              {t(trouble.kind === "marks" ? "work.follow.take" : "work.newVersion.anyway")}
            </Button>
          )}
          {(isAnswering || trouble?.kind === "asks") && (
            <AnswerQuestions
              following={following}
              onOpen={() => setAnswering(true)}
              onClose={() => {
                setAnswering(false);
                line.current?.focus();
              }}
            />
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={(event) => {
              // The button goes away.
              event.currentTarget.closest<HTMLElement>("[data-follow]")?.focus();
              following.end("stopped");
            }}
          >
            {t("work.follow.stop")}
          </Button>
        </div>
      )}
    </div>
  );
}

type AnswerProps = { following: Following; onOpen: () => void; onClose: () => void };

/** The questions about the last save. It is sent as it was read, so nobody chooses it again. */
function AnswerQuestions({ following, onOpen, onClose }: AnswerProps) {
  const { t } = useTranslation();
  const questions = useSheetQuestions();
  const { unclear, number, problem, back } = questions;
  /** From what the last save made Groundwork ask. */
  const start = () => {
    const { trouble } = following.read();
    if (trouble?.kind !== "asks" || !trouble.error.unclear) return;
    questions.start({ unclear: trouble.error.unclear, answers: trouble.answers });
  };
  async function send(form: FormData) {
    try {
      await questions.send(form, (_, answers) => following.answer(answers));
    } catch (error) {
      const { trouble } = following.read();
      // The file was saved again in the meantime, and the answers were about the save before.
      if (trouble?.kind === "asks" && trouble.answers.length === 0) start();
      throw error;
    }
    return "";
  }
  return (
    <FormDialog
      trigger={<Button size="sm">{t("work.follow.answer")}</Button>}
      title={t("work.follow.answerTitle")}
      description={t("work.follow.answerAbout")}
      submit={t("sheet.ask.next")}
      wide
      ready={unclear !== undefined && isAnswerable(unclear)}
      onOpen={() => {
        start();
        onOpen();
      }}
      onClose={onClose}
      send={send}
      onDone={onClose}
      fields={["sheet"]}
    >
      {unclear && (
        <SheetQuestion
          key={number}
          {...{ unclear, number, problem }}
          onBack={back}
          onOtherFile={undefined}
        />
      )}
    </FormDialog>
  );
}

function troubleText(t: TFunction, trouble: Trouble, when: string): string {
  if (trouble.kind === "other") {
    return t("work.follow.trouble.other", { ...trouble.error.references });
  }
  if (trouble.kind !== "refused") return t(`work.follow.trouble.${trouble.kind}`, { when });
  const { error } = trouble;
  if (error.code === "unreachable") return t("work.follow.trouble.unreachable", { when });
  // One line has room for one place. The next one shows after the next save.
  const [issue] = error.issues;
  const reason = issue ? issueText(t, issue) : (reasonOf(t, error.code) ?? errorText(t, error));
  return t("work.follow.trouble.refused", { reason, when });
}

/** Elsewhere these say to choose the file again, which nobody has to do here. */
function reasonOf(t: TFunction, code: string): string | undefined {
  if (code === "file_too_large" || code === "not_an_xlsx_file") {
    return t(`work.follow.reasons.${code}`);
  }
  return undefined;
}
