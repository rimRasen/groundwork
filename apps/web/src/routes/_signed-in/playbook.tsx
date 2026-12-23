import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { NotBuiltYet } from "@/components/not-built-yet";
import { onlyFor } from "@/session";

/** Built in M3.4. */
export const Route = createFileRoute("/_signed-in/playbook")({
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: Page,
});

function Page() {
  const { t } = useTranslation();
  return <NotBuiltYet title={t("nav.playbook")} />;
}
