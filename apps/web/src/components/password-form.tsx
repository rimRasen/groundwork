/** Changes one's own password: the first one that an admin set, and any later one (D-031). */
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";

type Props = {
  /** Tells a password manager whose password this is. */
  email: string;
  /** The password is still the one an admin set. */
  isFirst?: boolean;
  onDone: () => void;
};

async function send(form: FormData) {
  const text = (field: string) => String(form.get(field) ?? "");
  const [currentPassword, newPassword] = [text("current"), text("new")];
  if (newPassword !== text("repeat")) throw new ApiError("passwords_differ");
  await answer(api.me.password.$post({ json: { currentPassword, newPassword } }));
}

export function PasswordForm({ email, isFirst = false, onDone }: Props) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const change = useMutation({
    mutationFn: send,
    onSuccess: () => {
      form.current?.reset();
      onDone();
    },
  });
  const { error } = change;
  const code = error instanceof ApiError ? error.code : undefined;
  /** At the field it is about. */
  const wrong = {
    current:
      code === "wrong_password"
        ? t(isFirst ? "password.first.wrong" : "password.wrong.current")
        : undefined,
    new:
      code === "same_password"
        ? t("password.wrong.same")
        : code === "invalid_input"
          ? t("password.wrong.new")
          : undefined,
    repeat: code === "passwords_differ" ? t("password.wrong.repeat") : undefined,
  };
  const shownByField = Object.values(wrong).some(Boolean);
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [error]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!change.isPending) change.mutate(new FormData(event.currentTarget));
  };
  const chosen = { autoComplete: "new-password", required: true, minLength: 12, maxLength: 128 };
  return (
    <form ref={form} onSubmit={onSubmit} className="grid gap-4">
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <TextField
        label={t(isFirst ? "password.first.current" : "password.current")}
        name="current"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
        error={wrong.current}
      />
      <TextField
        label={t("password.new")}
        name="new"
        type="password"
        {...chosen}
        error={wrong.new}
      />
      <TextField
        label={t("password.repeat")}
        name="repeat"
        type="password"
        {...chosen}
        error={wrong.repeat}
      />
      {error && !shownByField && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(t, error)}
        </p>
      )}
      <Button type="submit" className="justify-self-start" disabled={change.isPending}>
        {t("password.submit")}
      </Button>
    </form>
  );
}
