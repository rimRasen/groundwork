/**
 * The junior's questions and the managers' answers. Part of what both read, so it isn't told
 * who is looking: asking and answering stand outside of it (ask.tsx, answer.tsx).
 */
import { useTranslation } from "react-i18next";
import { Note } from "@/components/note";
import { useIsPast } from "@/components/use-is-past";
import { dateAndTime, utcDate } from "@/dates";
import { monthsText } from "../reports/words";
import type { Question } from "./queries";

/** A report also says when it was asked, and what that means for the report (D-030). */
type AskedQuestion = Question & { askedOn?: string; holdsUntil?: string | null };
type Props = { questions: readonly AskedQuestion[]; name: string; isFinal?: boolean };

export function Questions({ questions, name, isFinal = false }: Props) {
  const { t } = useTranslation();
  if (questions.length === 0) return null;
  return (
    <Note title={t("questions.title", { name })}>
      <ul className="grid divide-y border-y print:block">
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
              <p>
                <Waiting question={question} name={name} isFinal={isFinal} />
              </p>
            )}
          </li>
        ))}
      </ul>
    </Note>
  );
}

type WaitingProps = { question: AskedQuestion; name: string; isFinal: boolean };

function Waiting({ question: { askedOn, holdsUntil }, name, isFinal }: WaitingProps) {
  const { t } = useTranslation();
  const until = new Date(holdsUntil ?? 0);
  const isOver = useIsPast(until);
  if (askedOn === undefined) return t("questions.waiting");
  const date = utcDate(askedOn);
  if (isFinal) return t("questions.neverAnswered", { date });
  if (!holdsUntil) return t("questions.waitingAfterDone", { date, name });
  return isOver
    ? t("questions.waitingOver", { date })
    : t("questions.waitingUntil", { date, moment: dateAndTime(until) });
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
