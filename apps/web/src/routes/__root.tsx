import { createRootRoute, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: () => (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b px-6 py-4">
        <span className="font-semibold tracking-tight">Groundwork</span>
      </header>
      <main className="px-6 py-8">
        <Outlet />
      </main>
    </div>
  ),
});
