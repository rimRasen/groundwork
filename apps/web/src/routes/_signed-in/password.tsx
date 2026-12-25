/** Changing one's own password, for every role. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";
import { PasswordForm } from "@/components/password-form";
import { PasswordResetList } from "@/components/password-resets";

export const Route = createFileRoute("/_signed-in/password")({ component: PasswordPage });

function PasswordPage() {
  const { t } = useTranslation();
  const { person } = Route.useRouteContext();
  // An object, so that the same message twice is still news.
  const [done, setDone] = useState<object>();
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done) notice.current?.focus();
  }, [done]);
  return (
    <div className="grid max-w-sm gap-4">
      <PageTitle tab={t("password.title")}>{t("password.title")}</PageTitle>
      {done && (
        <p
          ref={notice}
          tabIndex={-1}
          className="rounded-md border bg-muted px-3 py-2 text-sm outline-none"
        >
          {t("password.done")}
        </p>
      )}
      {!done && <p className="text-sm text-muted-foreground">{t("password.about")}</p>}
      <PasswordForm email={person.user.email} onDone={() => setDone({})} />
      <PasswordResetList />
    </div>
  );
}
