/** Reads one month for `ManagerView`, and says what went wrong when it can't be shown. */
import { keepPreviousData, type UseQueryOptions, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { LoadError } from "@/components/load-error";
import { ManagerView } from "./manager-view";
import type { ManagerView as View } from "./queries";

type Props = {
  // biome-ignore lint/suspicious/noExplicitAny: each query has its own key
  query: UseQueryOptions<View, Error, View, any>;
  /** The chosen month, if one was. */
  month: string | undefined;
};

/** Give it another `key` for another junior, or their numbers show until the new ones are here. */
export function MonthOf({ query, month }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, error, refetch, isPlaceholderData } = useQuery({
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
  if (!data) return <p>{t("managerView.loading")}</p>;
  return (
    <ManagerView
      view={data}
      waitingFor={isPlaceholderData ? month : undefined}
      onMonth={(chosen) =>
        void navigate({ to: ".", search: { month: chosen }, resetScroll: false })
      }
    />
  );
}
