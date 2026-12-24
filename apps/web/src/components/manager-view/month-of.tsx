/** Reads one finished month for a page, and says what went wrong when it can't be shown. */
import { keepPreviousData, type UseQueryOptions, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { LoadError } from "@/components/load-error";
import { SelectField } from "@/components/select-field";
import { monthAndYear } from "@/dates";

/** What the page needs to draw the month and to offer another one. */
export type Shown<T> = {
  view: T;
  /** Another month was chosen, and its numbers aren't here yet. */
  waitingFor?: string | undefined;
  onMonth: (month: string) => void;
};

type Props<T> = {
  // biome-ignore lint/suspicious/noExplicitAny: each query has its own key
  query: UseQueryOptions<T, Error, T, any>;
  /** The chosen month, if one was. */
  month: string | undefined;
  loading: string;
  children: (shown: Shown<T>) => ReactNode;
};

/** Give it another `key` for another junior, or their numbers show until the new ones are here. */
export function MonthOf<T>({ query, month, loading, children }: Props<T>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, error, refetch, isPlaceholderData } = useQuery<T, Error, T>({
    ...query,
    // The list of months stays, and so does the focus on it.
    placeholderData: keepPreviousData,
  });
  if (error instanceof ApiError && error.code === "invalid_input") {
    return (
      <div className="grid gap-2">
        <p role="alert">{t("managerView.wrongMonth")}</p>
        <Link to="." search={{}} className="w-fit underline underline-offset-4">
          {t("managerView.lastMonth")}
        </Link>
      </div>
    );
  }
  if (error && !data) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p>{loading}</p>;
  return children({
    view: data,
    waitingFor: isPlaceholderData ? month : undefined,
    onMonth: (chosen) => void navigate({ to: ".", search: { month: chosen }, resetScroll: false }),
  });
}

/** The choice among the recorded months. */
export function MonthField({
  view: { month, months },
  waitingFor,
  onMonth,
}: Shown<{ month: string; months: readonly string[] }>) {
  const { t } = useTranslation();
  const chosen = waitingFor ?? month;
  // The month shown may not be recorded, and still has to be in the list.
  const choices = [...new Set([...months, month, chosen])].sort().reverse();
  return (
    <SelectField
      label={t("managerView.month")}
      name="month"
      value={chosen}
      onChange={(event) => onMonth(event.target.value)}
      options={choices.map((one) => ({ value: one, text: monthAndYear(one) }))}
    />
  );
}
