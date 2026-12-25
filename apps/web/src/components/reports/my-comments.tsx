/**
 * The junior's comments on a report, a box for each part (M7.6), and "I'm done" (D-030). The
 * API replaces all comments at once, so before saving this looks whether another tab changed
 * them in the meantime. Nothing here says that somebody waits for the junior.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { Note } from "@/components/note";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import { useIsPast } from "@/components/use-is-past";
import { useNews } from "@/components/use-news";
import { useUnsavedChanges } from "@/components/use-unsaved-changes";
import { dateAndTime, fullDate } from "@/dates";
import { errorText } from "@/error-text";
import {
  finalFrom,
  isOutdated,
  type Report,
  readReport,
  readReportAgain,
  SECTIONS,
  type Section,
} from "./queries";

/** The API's limit (`ReportComments`). */
const LONGEST = 2_000;

type Texts = Record<Section, string>;
const textsOf = ({ comments }: Pick<Report, "comments">): Texts => {
  const text = (section: Section) => comments.find((one) => one.section === section)?.text ?? "";
  return {
    ...{ skills: text("skills"), strengths: text("strengths") },
    needs_support: text("needs_support"),
  };
};
const areSame = (a: Texts, b: Texts) => SECTIONS.every((one) => a[one].trim() === b[one].trim());

export function MyComments({ report }: { report: Report }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { news, onDone } = useNews(() => readReportAgain(queryClient, report.id));
  const unsaved = useUnsavedChanges();
  /** What was typed, and the saved comments it started from. */
  const [typed, setTyped] = useState<{ from: Texts; texts: Texts }>();
  const saved = textsOf(report);
  const texts = typed?.texts ?? saved;
  const isChanged = typed !== undefined && !areSame(texts, saved);
  const { mark } = unsaved;
  useEffect(() => mark(isChanged), [mark, isChanged]);
  const freeFrom = finalFrom(report);
  const isOver = useIsPast(freeFrom);

  const save = useMutation({
    mutationFn: async (): Promise<{ message: string; isSaved?: true }> => {
      try {
        const now = await readReport(report.id);
        if (now.state !== "final" && typed && !areSame(textsOf(now), typed.from)) {
          setTyped({ from: textsOf(now), texts });
          return { message: t("reports.comments.changed") };
        }
        const comments = SECTIONS.map((section) => ({ section, text: texts[section].trim() }));
        const json = { comments: comments.filter(({ text }) => text !== "") };
        await answer(api.reports[":id"].comments.$put({ param: { id: report.id }, json }));
        const done = json.comments.length > 0 ? "saved" : "removed";
        return { message: t(`reports.comments.${done}`), isSaved: true };
      } catch (error) {
        if (isOutdated(error)) return { message: errorText(t, error) };
        throw error;
      }
    },
    onSuccess: async ({ message, isSaved }) => {
      await onDone(message);
      // From here on the boxes follow the report again.
      if (isSaved) setTyped(undefined);
    },
  });

  const { doneAt } = report;
  const isDone = doneAt !== null;
  const sayDone = useMutation({
    mutationFn: async (done: boolean) => {
      try {
        await answer(api.reports[":id"].done.$put({ param: { id: report.id }, json: { done } }));
        return t(done ? "reports.done.said" : "reports.done.takenBack");
      } catch (error) {
        if (isOutdated(error)) return errorText(t, error);
        throw error;
      }
    },
    onSuccess: onDone,
  });
  const moment = dateAndTime(freeFrom);
  const openUntil = () => {
    if (doneAt) {
      const said = t("reports.done.since", { date: fullDate(doneAt) });
      return isOver ? `${said} ${t("reports.done.over")}` : said;
    }
    if (isOver) return t("reports.comments.untilNow");
    const isSaved = report.comments.length > 0 && !isChanged;
    return t(isSaved ? "reports.comments.savedUntil" : "reports.comments.until", { moment });
  };

  const isFinal = report.state === "final";
  if (isFinal && !news && !isChanged) return null;
  const excess = (section: Section) => texts[section].trim().length - LONGEST;
  const isTooLong = SECTIONS.some((section) => excess(section) > 0);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isChanged && !isTooLong && !save.isPending) save.mutate();
  };
  return (
    <Note title={t("reports.comments.title")}>
      {!isFinal && (
        <>
          <p>{t("reports.comments.what")}</p>
          <p>{t("reports.comments.who")}</p>
          <p>{openUntil()}</p>
          <p>{t("reports.comments.final")}</p>
          <form onSubmit={onSubmit} className="mt-2 grid gap-4">
            {SECTIONS.map((section) => (
              <TextAreaField
                key={section}
                label={t("reports.comments.on", { section: t(`reports.sections.${section}`) })}
                value={texts[section]}
                // What is typed while it saves would not be saved.
                readOnly={save.isPending}
                onChange={(event) => {
                  const next = { ...texts, [section]: event.target.value };
                  const from = typed?.from ?? saved;
                  const isBack = SECTIONS.every((one) => next[one] === from[one]);
                  setTyped(isBack ? undefined : { from, texts: next });
                }}
                error={
                  excess(section) > 0
                    ? t("reports.comments.tooLong", { count: excess(section) })
                    : undefined
                }
              />
            ))}
            {save.error && (
              <p role="alert" className="text-destructive">
                {errorText(t, save.error)}
              </p>
            )}
            <Button
              type="submit"
              className="w-fit"
              disabled={!isChanged || isTooLong || save.isPending}
            >
              {t("reports.comments.save")}
            </Button>
          </form>
          {(isDone || !isOver) && (
            <div className="mt-2 grid gap-2">
              {!isDone && <p>{t("reports.done.what")}</p>}
              {!isDone && isChanged && <p>{t("reports.done.saveFirst")}</p>}
              {sayDone.error && (
                <p role="alert" className="text-destructive">
                  {errorText(t, sayDone.error)}
                </p>
              )}
              <Button
                variant="outline"
                className="w-fit"
                // What isn't saved wouldn't be in the report.
                disabled={sayDone.isPending || save.isPending || (!isDone && isChanged)}
                onClick={() => sayDone.mutate(!isDone)}
              >
                {t(isDone ? "reports.done.takeBack" : "reports.done.say")}
              </Button>
            </div>
          )}
        </>
      )}
      {news}
      {isFinal && isChanged && (
        // Too late: the text isn't in the report, but it isn't lost either.
        <>
          <p>{t("reports.comments.lost")}</p>
          {SECTIONS.filter((section) => texts[section].trim() !== saved[section]).map((section) => (
            <blockquote key={section} className="border-l-4 pl-3 wrap-anywhere whitespace-pre-wrap">
              {texts[section]}
            </blockquote>
          ))}
        </>
      )}
      {unsaved.dialog}
    </Note>
  );
}
