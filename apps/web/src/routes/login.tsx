import { useMutation } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PageTitle } from "@/components/page-title";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { errorText } from "@/error-text";
import { isOwnPath, type LoginSearch, personQuery, signIn } from "@/session";

export const Route = createFileRoute("/login")({
  validateSearch: (search): LoginSearch => ({
    // Written out as undefined: the router keeps a key that is left out as it came in.
    redirect: isOwnPath(search.redirect) ? search.redirect : undefined,
    ended: search.ended === true ? true : undefined,
  }),
  beforeLoad: async ({ context }) => {
    if (await context.queryClient.fetchQuery(personQuery)) throw redirect({ to: "/" });
  },
  component: LoginPage,
});

function LoginPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();
  const { redirect: from, ended } = Route.useSearch();
  const password = useRef<HTMLInputElement>(null);
  const login = useMutation({
    mutationFn: signIn,
    onSuccess: () => {
      // Nothing of the person who was here before stays.
      queryClient.clear();
      router.history.push(from ?? "/");
    },
    onError: () => password.current?.focus(),
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    login.mutate({ email: String(form.get("email")), password: String(form.get("password")) });
  };
  return (
    <main className="px-4 py-8 sm:py-16">
      <Card className="mx-auto max-w-sm">
        <CardHeader>
          <PageTitle tab={t("login.title")}>{t("app.name")}</PageTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {ended && <p>{t("login.ended")}</p>}
          <form onSubmit={onSubmit} className="grid gap-4">
            <TextField
              label={t("login.email")}
              name="email"
              type="email"
              autoComplete="username"
              required
            />
            <TextField
              ref={password}
              label={t("login.password")}
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            {login.error && (
              <p role="alert" className="text-sm text-destructive">
                {errorText(t, login.error)}
              </p>
            )}
            <Button type="submit" disabled={login.isPending}>
              {t("login.submit")}
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">{t("login.noAccount")}</p>
        </CardContent>
      </Card>
    </main>
  );
}
