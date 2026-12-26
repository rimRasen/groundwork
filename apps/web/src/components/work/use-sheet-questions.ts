/**
 * Sends a file that can have any layout, and keeps what Groundwork asks about it until every
 * question is answered (M17.6). Nothing is stored before, so each time the file goes again with
 * all answers. Going back forgets the last ones.
 */
import type { SheetChoice } from "@groundwork/core";
import { useState } from "react";
import { ApiError } from "@/api";
import { answersIn, type Problem, type Unclear } from "./sheet-answers";

/** The fields that every upload of a file sends along. */
export type HowToRead = { anyLayout: true; answers?: SheetChoice[] };
export const howToRead = (answers: SheetChoice[]): HowToRead => ({
  anyLayout: true,
  // A form only has text. The type is what the API makes of it.
  ...(answers.length > 0 && { answers: JSON.stringify(answers) as never }),
});

export type Step = {
  unclear: Unclear;
  /** Given before this question. */
  answers: SheetChoice[];
};

export type SheetQuestions = ReturnType<typeof useSheetQuestions>;

export function useSheetQuestions() {
  const [steps, setSteps] = useState<Step[]>([]);
  /** All answers so far, also once the next refusal isn't a question any more. */
  const [answers, setAnswers] = useState<SheetChoice[]>([]);
  const [problem, setProblem] = useState<Problem | "refused">();
  const step = steps.at(-1);

  const forget = () => {
    setSteps([]);
    setAnswers([]);
    setProblem(undefined);
  };
  return {
    unclear: step?.unclear,
    number: steps.length,
    problem,
    /** For another file. */
    forget,
    /** Goes on from questions that were asked elsewhere. */
    start(first: Step) {
      forget();
      setSteps([first]);
    },
    back:
      steps.length > 1
        ? () => {
            setSteps(steps.slice(0, -1));
            setProblem(undefined);
          }
        : undefined,
    /** Throws an error of the field "sheet" while something is open. */
    async send<T>(
      form: FormData,
      upload: (how: HowToRead, answers: SheetChoice[]) => Promise<T>,
    ): Promise<T> {
      setProblem(undefined);
      const [question] = step?.unclear.questions ?? [];
      const now = question ? answersIn(question, form) : [];
      if ("why" in now) {
        setProblem(now);
        throw new ApiError("sheet_unclear", ["sheet"]);
      }
      const all = [...(step?.answers ?? answers), ...now];
      try {
        return await upload(howToRead(all), all);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === "sheet_unclear" && error.unclear) {
          setSteps([...steps, { unclear: error.unclear, answers: all }]);
          throw error.at("sheet");
        }
        if (error.code === "invalid_input" && error.fields.includes("answers")) {
          setProblem("refused");
          throw error.at("sheet");
        }
        // About the file as a whole, so it is said where the file is chosen.
        if (error.fields.includes("file")) {
          setSteps([]);
          // These stay, because the same file can still be sent.
          setAnswers(error.code === "other_reference" ? all : []);
        }
        throw error;
      }
    },
  };
}
