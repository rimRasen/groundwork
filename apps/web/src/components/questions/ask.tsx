/** The junior questions a number of the manager's page or of a report (M7.7). */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Note } from "@/components/note";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import { useNews } from "@/components/use-news";
import { readQuestionsAgain } from "./queries";

type Props = {
  skills: readonly { skill: { id: string; name: string } }[];
  /** The months of the numbers, in words. */
  months: string;
  about: { month: string } | { reportId: string };
  /** Nobody can ask any more: only the news of what happened is left. */
  isOver?: boolean;
  /** The junior is done with this report, so a question doesn't hold it back any more. */
  isDone?: boolean;
};

export function AskAboutNumber({ skills, months, about, isOver = false, isDone = false }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { news, onDone } = useNews(() => readQuestionsAgain(queryClient));
  const [text, setText] = useState("");
  if (skills.length === 0 || (isOver && !news)) return null;
  return (
    <Note title={t("questions.ask.title")}>
      {news}
      {!isOver && (
        <>
          <p>{t(isDone ? "questions.ask.whatDone" : "questions.ask.what")}</p>
          <FormDialog
            trigger={
              <Button variant="outline" className="w-fit">
                {t("questions.ask.open")}
              </Button>
            }
            title={t("questions.ask.dialog", { months })}
            description={t("questions.ask.who")}
            submit={t("questions.ask.submit")}
            ready={text.trim() !== ""}
            onOpen={() => setText("")}
            fields={["text"]}
            send={async (form) => {
              const json = { ...about, skill: String(form.get("skill")), text };
              try {
                await answer(api.me["number-questions"].$post({ json }));
              } catch (error) {
                // The page changes to the final report, and the text shouldn't be lost with it.
                if (error instanceof ApiError && error.code === "report_final") {
                  return t("questions.ask.tooLate", { text });
                }
                throw error;
              }
              return t("questions.ask.done");
            }}
            onDone={(message) => void onDone(message)}
          >
            {(wrong) => (
              <>
                <SelectField
                  label={t("questions.ask.skill")}
                  name="skill"
                  options={skills.map(({ skill }) => ({ value: skill.id, text: skill.name }))}
                />
                <TextAreaField
                  label={t("questions.ask.text")}
                  hint={t("questions.ask.textAbout")}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  error={wrong("text") ? t("questions.tooLong") : undefined}
                />
                <p className="text-sm">{t("questions.ask.stays")}</p>
              </>
            )}
          </FormDialog>
        </>
      )}
    </Note>
  );
}
