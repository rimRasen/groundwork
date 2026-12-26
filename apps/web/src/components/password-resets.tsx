/** Tells a person each time an admin set a new first password for them, and who (D-032). */
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { LoadError } from "@/components/load-error";
import { Note } from "@/components/note";
import { dateAndTime } from "@/dates";

/** A reset ends the session, and signing in empties the cache, so this can't hide a new one. */
export const passwordResetsQuery = queryOptions({
  queryKey: ["password-resets"],
  queryFn: () => answer(api.me["password-resets"].$get()),
  staleTime: 30_000,
});

type Reset = InferResponseType<(typeof api.me)["password-resets"]["$get"]>["resets"][number];

/** With the time, so that two on one day don't look like one that is shown twice. */
const lineOf = (t: TFunction, { admin, at }: Reset) =>
  admin
    ? t("password.resets.line", { name: admin.name, date: dateAndTime(at) })
    : t("password.resets.lineNobody", { date: dateAndTime(at) });

/** Above the form for choosing a password, with what to do. Nothing without a reset. */
export function PasswordResetNotice() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(passwordResetsQuery);
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data?.resets.length) return null;
  return (
    <div className="grid gap-2 rounded-md border bg-muted px-3 py-2 text-sm">
      {data.resets.map((reset) => (
        <p key={reset.at}>{lineOf(t, reset)}</p>
      ))}
      <p>{t("password.resets.advice")}</p>
    </div>
  );
}

/** The whole list, under its own heading. Nothing without a reset. */
export function PasswordResetList() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(passwordResetsQuery);
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data?.resets.length) return null;
  return (
    <Note title={t("password.resets.title")}>
      <ul className="grid list-disc gap-1 pl-5">
        {data.resets.map((reset) => (
          <li key={reset.at}>{lineOf(t, reset)}</li>
        ))}
      </ul>
    </Note>
  );
}
