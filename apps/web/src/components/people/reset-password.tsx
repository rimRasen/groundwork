/** Gives a person who forgot their password a new first one. They must then choose their own. */
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import type { ListedPerson } from "./people";

type Props = { person: ListedPerson; onDone: (message: string) => void };

export function ResetPassword({ person, onDone }: Props) {
  const { t } = useTranslation();
  const { id, name } = person;

  async function send(form: FormData) {
    const password = String(form.get("password"));
    await answer(api.admin.users[":id"].password.$put({ param: { id }, json: { password } }));
    return t("people.reset.done", { name });
  }
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={t("people.reset.openFor", { name })}>
          {t("people.reset.open")}
        </Button>
      }
      title={t("people.reset.title", { name })}
      description={t("people.reset.about", { name })}
      submit={t("people.reset.submit")}
      send={send}
      onDone={onDone}
      fields={["password"]}
    >
      {(wrong) => (
        <TextField
          label={t("people.reset.password")}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          error={wrong("password") ? t("people.reset.wrong") : undefined}
        />
      )}
    </FormDialog>
  );
}
