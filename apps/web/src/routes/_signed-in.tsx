/** The frame around every page that needs a signed-in person. */
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import { mayLeave } from "@/leaving";
import { firstPasswordSearch, loginSearch, NAVIGATION, personQuery, signOut } from "@/session";

export const Route = createFileRoute("/_signed-in")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
    const before = queryClient.getQueryData(personQuery.queryKey);
    const person = await queryClient.fetchQuery(personQuery);
    if (!person) {
      throw redirect({ to: "/login", search: loginSearch(location.href, Boolean(before)) });
    }
    if (person.mustChoosePassword) {
      throw redirect({ to: "/first-password", search: firstPasswordSearch(location.href) });
    }
    return { person };
  },
  component: SignedInLayout,
});

function SignedInLayout() {
  const { t } = useTranslation();
  const router = useRouter();
  const { person, queryClient } = Route.useRouteContext();
  const leave = useMutation({
    mutationFn: async () => {
      // Unsaved text can only be saved while the session lasts.
      if (!(await mayLeave())) return false;
      await signOut();
      return true;
    },
    onSuccess: (left) => {
      if (!left) return;
      queryClient.clear();
      return router.navigate({ to: "/login" });
    },
  });
  return (
    <>
      <header className="border-b px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2">
          <span className="font-semibold tracking-tight">{t("app.name")}</span>
          <nav aria-label={t("nav.label")}>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {NAVIGATION[person.role].map(({ to, label }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="inline-block py-1 underline-offset-4 hover:underline aria-[current=page]:font-semibold"
                  >
                    {t(label)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex flex-wrap items-center gap-3 text-sm sm:ml-auto">
            <span className="text-muted-foreground">
              {t("nav.who", { name: person.user.name, role: t(`roles.${person.role}`) })}
            </span>
            <Link
              to="/password"
              className="inline-block py-1 underline-offset-4 hover:underline aria-[current=page]:font-semibold"
            >
              {t("nav.password")}
            </Link>
            <Button
              variant="outline"
              size="sm"
              disabled={leave.isPending}
              onClick={() => leave.mutate()}
            >
              {t("nav.signOut")}
            </Button>
          </div>
        </div>
        {leave.error && (
          <p role="alert" className="mx-auto max-w-6xl pt-2 text-sm text-destructive">
            {errorText(t, leave.error)}
          </p>
        )}
      </header>
      <main className="px-4 py-6 print:p-0">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </>
  );
}
