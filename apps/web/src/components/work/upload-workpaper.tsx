/** Uploads a workpaper as new work, or as a new version of work that exists. */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { AiAssisted } from "./ai-assisted";
import { EngagementField } from "./engagement-field";
import { atFileField, FileField, readFile } from "./file-field";
import { engagementsQuery } from "./work-items";

export function NewWorkpaper({ onDone }: { onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const [chosen, setChosen] = useState<File>();

  async function send(form: FormData) {
    const file = await readFile(chosen);
    const engagement = String(form.get("engagement"));
    const aiAssisted = form.has("aiAssisted") ? { aiAssisted: true } : {};
    const { id } = await atFileField(
      answer(api["work-items"].workpaper.$post({ form: { engagement, file, ...aiAssisted } })),
    );
    return id;
  }
  return (
    <FormDialog
      trigger={<Button variant="outline">{t("work.upload")}</Button>}
      title={t("work.upload")}
      description={t("work.newWorkpaper.about")}
      submit={t("work.newWorkpaper.submit")}
      ready={engagements.length > 0 && chosen !== undefined}
      onOpen={() => setChosen(undefined)}
      send={send}
      onDone={onDone}
      fields={["file"]}
    >
      {(_, error) => (
        <>
          <EngagementField />
          <FileField error={error} onChoose={setChosen} />
          <AiAssisted name="aiAssisted" />
        </>
      )}
    </FormDialog>
  );
}

export function NewVersion({ id, onDone }: { id: string; onDone: () => void }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<File>();
  /** The chosen file has another reference, and the junior was told so. */
  const [isOther, setOther] = useState(false);
  const choose = (file: File | undefined) => {
    setChosen(file);
    setOther(false);
  };
  async function send() {
    const file = await readFile(chosen);
    const form = { file, ...(isOther && { evenIfOtherReference: true }) };
    try {
      await atFileField(answer(api["work-items"][":id"].workpaper.$put({ param: { id }, form })));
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
      submit={t(isOther ? "work.newVersion.anyway" : "work.newWorkpaper.submit")}
      ready={chosen !== undefined}
      onOpen={() => choose(undefined)}
      send={send}
      onDone={onDone}
      fields={["file"]}
    >
      {(_, error) => <FileField error={error} onChoose={choose} />}
    </FormDialog>
  );
}
