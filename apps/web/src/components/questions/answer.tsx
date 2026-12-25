/** The questions that wait for a manager, each with a way to answer it (M7.7). */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Note } from "@/components/note";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import { errorText } from "@/error-text";
import { monthsText } from "../reports/words";
import { type Question, readQuestionsAgain } from "./queries";
import { Asked } from "./questions";

export const isOpen = (question: Question) => question.answer === null;

type Props = { questions: readonly Question[]; name: string };

export function AnswerQuestions({ questions, name }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { news, onDone } = useNews(() => readQuestionsAgain(queryClient));
  const open = questions.filter(isOpen);
  if (open.length === 0 && !news) return null;
  return (
    <Note title={t("questions.reply.title", { name })}>
      {news}
      {open.length > 0 && <p>{t("questions.reply.why", { name })}</p>}
      <ul className="grid gap-4">
        {open.map((question) => (
          <li key={question.id} className="grid gap-2">
            <Asked question={question} />
            <Reply question={question} name={name} onDone={(done) => void onDone(done)} />
          </li>
        ))}
      </ul>
    </Note>
  );
}

type ReplyProps = { question: Question; name: string; onDone: (message: string) => void };

function Reply({ question, name, onDone }: ReplyProps) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const about = { skill: question.skill.name, months: monthsText(t, question) };
  return (
    <FormDialog
      trigger={
        <Button
          variant="outline"
          className="w-fit"
          aria-label={t("questions.reply.openNamed", about)}
        >
          {t("questions.reply.open")}
        </Button>
      }
      title={t("questions.reply.openNamed", about)}
      description={t("questions.reply.who", { name })}
      submit={t("questions.reply.submit")}
      ready={text.trim() !== ""}
      onOpen={() => setText("")}
      fields={["text"]}
      send={async () => {
        try {
          const param = { id: question.id };
          await answer(api["number-questions"][":id"].answer.$put({ param, json: { text } }));
        } catch (error) {
          // Another manager was faster: the page shows their answer now.
          if (error instanceof ApiError && error.code === "already_answered") {
            return errorText(t, error);
          }
          throw error;
        }
        return t("questions.reply.done", { name });
      }}
      onDone={onDone}
    >
      {(wrong) => (
        <>
          <blockquote className="border-l-4 pl-3 text-sm wrap-anywhere whitespace-pre-wrap">
            {question.text}
          </blockquote>
          <TextAreaField
            label={t("questions.reply.text")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            error={wrong("text") ? t("questions.tooLong") : undefined}
          />
          <p className="text-sm">{t("questions.reply.once", { name })}</p>
        </>
      )}
    </FormDialog>
  );
}
