import { createRootRoute, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b px-6 py-4">
        <span className="font-semibold tracking-tight">{t("app.name")}</span>
      </header>
      <main className="px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
