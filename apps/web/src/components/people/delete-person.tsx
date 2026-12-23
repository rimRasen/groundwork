/** Deletes a person after the admin typed their name: it can't be undone. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import type { ListedPerson } from "./people";

type Props = { person: ListedPerson; onDone: (message: string) => void };

export function DeletePerson({ person, onDone }: Props) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const { name, email } = person;

  async function send() {
    try {
      await answer(api.admin.users[":id"].$delete({ param: { id: person.id } }));
    } catch (error) {
      // Another admin was faster. The person is gone, which is what was asked for.
      if (!(error instanceof ApiError && error.code === "person_not_found")) throw error;
    }
    return t("people.delete.done", { name });
  }
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={t("people.delete.openFor", { name })}>
          {t("people.delete.open")}
        </Button>
      }
      title={t("people.delete.title", { name })}
      description={t("people.delete.about", { email })}
      submit={t("people.delete.submit")}
      destructive
      ready={typed.trim() === name}
      onOpen={() => setTyped("")}
      send={send}
      onDone={onDone}
    >
      <TextField
        label={t("people.delete.confirm", { name })}
        autoComplete="off"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
    </FormDialog>
  );
}
