/** Uploads a workpaper as new work, or as a new version of work that exists. */
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { AiAssisted } from "./ai-assisted";
import { EngagementField } from "./engagement-field";
import { atFileField, type Chosen, FileField, readChosen } from "./file-field";
import { createFollowing, followedFiles } from "./follow-file";
import { engagementsQuery } from "./work-items";

const signedIn = getRouteApi("/_signed-in");
const workpaper = api["work-items"][":id"].workpaper;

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
      send: (file, { updatedAt, evenIfOtherReference }) => {
        const form = { file, updatedAt, ...(evenIfOtherReference && { evenIfOtherReference }) };
        return answer(workpaper.$put({ param: { id }, form }));
      },
    });
  followedFiles.set(key, following);
}

export function NewWorkpaper({ onDone }: { onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const { person } = signedIn.useRouteContext();
  const [chosen, setChosen] = useState<Chosen>();

  async function send(form: FormData) {
    const { taken, file } = await readChosen(chosen);
    const engagement = String(form.get("engagement"));
    const aiAssisted = form.has("aiAssisted") ? { aiAssisted: true } : {};
    const { id } = await atFileField(
      answer(api["work-items"].workpaper.$post({ form: { engagement, file, ...aiAssisted } })),
    );
    if (chosen) await follow(followedFiles.key(person.user.id, id), id, { chosen, taken, file });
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
          <FileField mayFollow error={error} onChoose={setChosen} />
          <AiAssisted name="aiAssisted" />
        </>
      )}
    </FormDialog>
  );
}

export function NewVersion({ id, onDone }: { id: string; onDone: () => void }) {
  const { t } = useTranslation();
  const { person } = signedIn.useRouteContext();
  const [chosen, setChosen] = useState<Chosen>();
  /** The chosen file has another reference, and the junior was told so. */
  const [isOther, setOther] = useState(false);
  const choose = (next: Chosen | undefined) => {
    setChosen(next);
    setOther(false);
  };
  async function send() {
    const { taken, file } = await readChosen(chosen);
    const form = { file, ...(isOther && { evenIfOtherReference: true }) };
    try {
      const { updatedAt } = await atFileField(answer(workpaper.$put({ param: { id }, form })));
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
      submit={t(isOther ? "work.newVersion.anyway" : "work.newWorkpaper.submit")}
      ready={chosen !== undefined}
      onOpen={() => choose(undefined)}
      send={send}
      onDone={onDone}
      fields={["file"]}
    >
      {(_, error) => <FileField mayFollow error={error} onChoose={choose} />}
    </FormDialog>
  );
}
