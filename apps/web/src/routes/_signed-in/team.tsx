import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { NotBuiltYet } from "@/components/not-built-yet";
import { onlyFor } from "@/session";

/** Built in M7.2. */
export const Route = createFileRoute("/_signed-in/team")({
  beforeLoad: ({ context }) => onlyFor(context.person, "manager"),
  component: Page,
});

function Page() {
  const { t } = useTranslation();
  return <NotBuiltYet title={t("nav.team")} />;
}
