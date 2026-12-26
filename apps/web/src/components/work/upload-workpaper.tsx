/** Uploads a workpaper as new work, or as a new version of work that exists. */
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { CheckField } from "@/components/check-fields";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { AiAssisted } from "./ai-assisted";
import { EngagementField } from "./engagement-field";
import { atFileField, type Chosen, FileField, readChosen } from "./file-field";
import { createFollowing, followedFiles } from "./follow-file";
import { isAnswerable, SheetQuestion } from "./sheet-question";
import { type HowToRead, howToRead, useSheetQuestions } from "./use-sheet-questions";
import { engagementsQuery } from "./work-items";

const signedIn = getRouteApi("/_signed-in");
const workpaper = api["work-items"][":id"].workpaper;

/**
 * The file, and what is asked about it. While a question is open, the file as it was read is
 * sent again, not a newer save of it: the answers name cells of this one.
 */
function useUpload(withFile: (chosen: Chosen | undefined) => void = () => {}) {
  const [chosen, setChosen] = useState<Chosen>();
  const [read, setRead] = useState<Awaited<ReturnType<typeof readChosen>>>();
  const questions = useSheetQuestions();
  const choose = (next: Chosen | undefined) => {
    setChosen(next);
    setRead(undefined);
    questions.forget();
    withFile(next);
  };
  return {
    chosen,
    choose,
    questions,
    isReady: chosen !== undefined && (!questions.unclear || isAnswerable(questions.unclear)),
    async send<T>(
      form: FormData,
      upload: (file: File, how: HowToRead) => Promise<T>,
    ): Promise<{ done: T; taken: File; file: File }> {
      const { taken, file } = (questions.unclear && read) ?? (await readChosen(chosen));
      setRead({ taken, file });
      const done = await questions.send(form, (how) => atFileField(upload(file, how)));
      return { done, taken, file };
    },
  };
}

type FileOrQuestionProps = {
  upload: Pick<ReturnType<typeof useUpload>, "chosen" | "choose" | "questions">;
  error: unknown;
  children?: ReactNode;
};

/** The fields for the file, and in their place a question while one is open. They stay in the
 * form, so nothing that was chosen is lost. */
function FileOrQuestion({ upload, error, children }: FileOrQuestionProps) {
  const { chosen, choose, questions } = upload;
  const { t } = useTranslation();
  /** A new field for another file, without the name of the one before. */
  const [fields, setFields] = useState(0);
  const { unclear, number, problem, back } = questions;
  return (
    <>
      {unclear && chosen && (
        <>
          <p className="text-sm wrap-anywhere">
            {t("work.file.chosen", { name: chosen.file.name })}
          </p>
          <SheetQuestion
            key={number}
            {...{ unclear, number, problem }}
            onBack={back}
            onOtherFile={() => {
              choose(undefined);
              setFields(fields + 1);
            }}
          />
        </>
      )}
      <div className={unclear ? "hidden" : "grid gap-4"}>
        <FileField key={fields} mayFollow error={error} onChoose={choose} />
        {children}
      </div>
    </>
  );
}

/** Follows the uploaded file if the junior asked for it. If not, a file that was followed for
 * this work isn't any more: this one took its place. */
async function follow(
  key: string,
  id: string,
  {
    chosen,
    taken,
    file,
    updatedAt,
  }: { chosen: Chosen; taken: File; file: File; updatedAt?: string },
) {
  const { handle } = chosen;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const following =
    handle &&
    createFollowing({
      ...{ handle, taken, bytes, updatedAt },
      send: (file, { updatedAt, evenIfOtherReference, answers = [] }) => {
        const other = evenIfOtherReference && { evenIfOtherReference };
        const form = { file, updatedAt, ...howToRead(answers), ...other };
        return answer(workpaper.$put({ param: { id }, form }));
      },
    });
  followedFiles.set(key, following);
}

export function NewWorkpaper({ onDone }: { onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const { person } = signedIn.useRouteContext();
  const upload = useUpload();
  const { chosen, questions } = upload;

  async function send(form: FormData) {
    const engagement = String(form.get("engagement"));
    const aiAssisted = form.has("aiAssisted") ? { aiAssisted: true } : {};
    const { done, taken, file } = await upload.send(form, (file, how) =>
      answer(
        api["work-items"].workpaper.$post({ form: { engagement, file, ...how, ...aiAssisted } }),
      ),
    );
    const { id } = done;
    if (chosen) await follow(followedFiles.key(person.user.id, id), id, { chosen, taken, file });
    return id;
  }
  return (
    <FormDialog
      trigger={<Button variant="outline">{t("work.upload")}</Button>}
      title={t("work.upload")}
      description={t("work.newWorkpaper.about")}
      submit={t(questions.unclear ? "sheet.ask.next" : "work.newWorkpaper.submit")}
      wide={questions.unclear !== undefined}
      ready={engagements.length > 0 && upload.isReady}
      onOpen={() => upload.choose(undefined)}
      send={send}
      onDone={onDone}
      fields={["file", "sheet"]}
    >
      {(_, error) => (
        <FileOrQuestion upload={upload} error={error}>
          <EngagementField />
          <AiAssisted name="aiAssisted" />
        </FileOrQuestion>
      )}
    </FormDialog>
  );
}

type NewVersionProps = {
  id: string;
  /** Something about the sheet on the page was asked. */
  wasAsked: boolean;
  onDone: () => void;
};

export function NewVersion({ id, wasAsked, onDone }: NewVersionProps) {
  const { t } = useTranslation();
  const { person } = signedIn.useRouteContext();
  /** The chosen file has another reference, and the junior was told so. */
  const [isOther, setOther] = useState(false);
  const upload = useUpload(() => setOther(false));
  const { chosen, questions } = upload;
  async function send(form: FormData) {
    const more = {
      ...(isOther && { evenIfOtherReference: true }),
      ...(form.has("askAgain") && { askAgain: true }),
    };
    try {
      const { done, taken, file } = await upload.send(form, (file, how) =>
        answer(workpaper.$put({ param: { id }, form: { file, ...how, ...more } })),
      );
      const { updatedAt } = done;
      const key = followedFiles.key(person.user.id, id);
      if (chosen) await follow(key, id, { chosen, taken, file, updatedAt });
    } catch (error) {
      if (error instanceof ApiError && error.code === "other_reference") setOther(true);
      throw error;
    }
    return id;
  }
  return (
    <FormDialog
      trigger={<Button variant="outline">{t("work.newVersion.open")}</Button>}
      title={t("work.newVersion.open")}
      description={t("work.newVersion.about")}
      submit={t(
        questions.unclear
          ? "sheet.ask.next"
          : isOther
            ? "work.newVersion.anyway"
            : "work.newWorkpaper.submit",
      )}
      wide={questions.unclear !== undefined}
      ready={upload.isReady}
      onOpen={() => upload.choose(undefined)}
      send={send}
      onDone={onDone}
      fields={["file", "sheet"]}
    >
      {(_, error) => (
        <FileOrQuestion upload={upload} error={error}>
          {wasAsked && <CheckField label={t("work.newVersion.askAgain")} name="askAgain" />}
        </FileOrQuestion>
      )}
    </FormDialog>
  );
}
