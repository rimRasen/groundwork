/** What people see when a page can't open, or doesn't exist. */
import { type ErrorComponentProps, Link, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";

export function ErrorPage({ error }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <div className="flex flex-col items-start gap-4 px-4 py-8">
      <PageTitle tab={t("errorPage.title")}>{t("errorPage.title")}</PageTitle>
      <p>{errorText(t, error)}</p>
      <Button onClick={() => void router.invalidate()}>{t("actions.tryAgain")}</Button>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-4 px-4 py-8">
      <PageTitle tab={t("notFoundPage.title")}>{t("notFoundPage.title")}</PageTitle>
      <Link to="/" className="underline underline-offset-4">
        {t("notFoundPage.home")}
      </Link>
    </div>
  );
}
