import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { NotBuiltYet } from "@/components/not-built-yet";
import { onlyFor } from "@/session";

/** Built in M7.6. */
export const Route = createFileRoute("/_signed-in/reports")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior", "manager"),
  component: Page,
});

function Page() {
  const { t } = useTranslation();
  return <NotBuiltYet title={t("nav.reports")} />;
}
