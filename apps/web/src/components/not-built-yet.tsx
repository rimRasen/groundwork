/** Stands in for a page that a later slice builds, so the navigation has somewhere to go. */
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";

export function NotBuiltYet({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle tab={title}>{title}</PageTitle>
      <p className="mt-2 text-muted-foreground">{t("notBuiltYet")}</p>
    </>
  );
}
