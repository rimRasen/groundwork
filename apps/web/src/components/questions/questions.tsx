/**
 * The junior's questions and the managers' answers. Part of what both read, so it isn't told
 * who is looking: asking and answering stand outside of it (ask.tsx, answer.tsx).
 */
import { useTranslation } from "react-i18next";
import { Note } from "@/components/note";
import { monthsText } from "../reports/words";
import type { Question } from "./queries";

export function Questions({ questions, name }: { questions: readonly Question[]; name: string }) {
  const { t } = useTranslation();
  if (questions.length === 0) return null;
  return (
    <Note title={t("questions.title", { name })}>
      <ul className="grid divide-y border-y">
        {questions.map((question) => (
          <li key={question.id} className="grid gap-3 py-3 break-inside-avoid">
            <Asked question={question} />
            {question.answer ? (
              <figure className="grid gap-1 border-l-4 pl-3">
                <figcaption className="font-medium">
                  {question.answer.by
                    ? t("questions.answerBy", { name: question.answer.by.name })
                    : t("questions.answerByNobody")}
                </figcaption>
                <blockquote className="wrap-anywhere whitespace-pre-wrap">
                  {question.answer.text}
                </blockquote>
              </figure>
            ) : (
              <p>{t("questions.waiting")}</p>
            )}
          </li>
        ))}
      </ul>
    </Note>
  );
}

/** What it is about, and the junior's words. */
export function Asked({ question }: { question: Question }) {
  const { t } = useTranslation();
  return (
    <figure className="grid gap-1 border-l-4 border-foreground pl-3">
      <figcaption className="font-medium">
        {t("questions.about", { skill: question.skill.name, months: monthsText(t, question) })}
      </figcaption>
      <blockquote className="wrap-anywhere whitespace-pre-wrap">{question.text}</blockquote>
    </figure>
  );
}
