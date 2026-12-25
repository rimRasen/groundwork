/**
 * Where somebody with a password that an admin set chooses their own (D-031). There is no
 * navigation, because the API answers nothing else until they did.
 */
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";
import { PasswordForm } from "@/components/password-form";
import { PasswordResetNotice, passwordResetsQuery } from "@/components/password-resets";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { errorText } from "@/error-text";
import { isOwnPath, loginSearch, personQuery, signOut } from "@/session";

type Search = { redirect?: string | undefined };

export const Route = createFileRoute("/first-password")({
  validateSearch: (search): Search => ({
    redirect: isOwnPath(search.redirect) ? search.redirect : undefined,
  }),
  beforeLoad: async ({ context: { queryClient }, search }) => {
    const person = await queryClient.fetchQuery(personQuery);
    if (!person) {
      throw redirect({ to: "/login", search: loginSearch(search.redirect ?? "/", false) });
    }
    if (!person.mustChoosePassword) throw redirect({ to: "/" });
    return { person };
  },
  // Read before the page is drawn, so that the form doesn't move. An error is shown on it.
  loader: ({ context: { queryClient } }) => queryClient.prefetchQuery(passwordResetsQuery),
  component: FirstPasswordPage,
});

function FirstPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { person, queryClient } = Route.useRouteContext();
  const { redirect: from } = Route.useSearch();
  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      queryClient.clear();
      return router.navigate({ to: "/login" });
    },
  });
  const onDone = () => {
    // What was asked before was answered with a refusal, and who this is has changed too.
    queryClient.clear();
    router.history.push(from ?? "/");
  };
  return (
    <main className="px-4 py-8 sm:py-16">
      <Card className="mx-auto max-w-sm">
        <CardHeader>
          <PageTitle tab={t("password.first.title")}>{t("password.first.title")}</PageTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p>{t("password.first.why")}</p>
          <PasswordResetNotice />
          <PasswordForm email={person.user.email} isFirst onDone={onDone} />
          {leave.error && (
            <p role="alert" className="text-sm text-destructive">
              {errorText(t, leave.error)}
            </p>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            disabled={leave.isPending}
            onClick={() => leave.mutate()}
          >
            {t("nav.signOut")}
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
