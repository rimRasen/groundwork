/** Adds a person with a first password. */
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import type { Role } from "@/session";

const ROLES = ["junior", "manager", "admin"] as const satisfies readonly Role[];

export function AddPerson({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();

  async function send(form: FormData) {
    const text = (field: string) => String(form.get(field) ?? "");
    const role = ROLES.find((r) => r === form.get("role")) ?? "junior";
    const name = text("name").trim();
    try {
      await answer(
        api.admin.users.$post({
          json: { name, email: text("email"), password: text("password"), role },
        }),
      );
    } catch (error) {
      // About one field, like invalid input, so that field shows it.
      if (error instanceof ApiError && error.code === "email_taken") {
        throw new ApiError(error.code, ["email"]);
      }
      throw error;
    }
    return t("people.add.done", { name });
  }
  return (
    <FormDialog
      trigger={<Button>{t("people.add.open")}</Button>}
      title={t("people.add.title")}
      description={t("people.add.about")}
      submit={t("people.add.submit")}
      send={send}
      onDone={onDone}
      fields={["name", "email", "password"]}
    >
      {(wrong, error) => (
        <>
          <TextField
            label={t("people.add.name")}
            name="name"
            autoComplete="off"
            required
            maxLength={120}
            error={wrong("name") ? t("people.add.wrong.name") : undefined}
          />
          <TextField
            label={t("people.add.email")}
            name="email"
            type="email"
            autoComplete="off"
            required
            error={
              !wrong("email")
                ? undefined
                : error instanceof ApiError && error.code === "email_taken"
                  ? errorText(t, error)
                  : t("people.add.wrong.email")
            }
          />
          <SelectField
            label={t("people.add.role")}
            name="role"
            options={ROLES.map((role) => ({ value: role, text: t(`roles.${role}`) }))}
          />
          <TextField
            label={t("people.add.password")}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            error={wrong("password") ? t("people.add.wrong.password") : undefined}
          />
        </>
      )}
    </FormDialog>
  );
}
