/** What came out of the check, and the buttons to check and submit. Never what is wrong. */
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import { type PlaceItem, PlaceList } from "./place-list";
import type { Check } from "./use-check";

type Props = {
  kind: "email" | "workpaper";
  check: Check;
  /** How many findings are to be looked at again. */
  found: number;
  /** Those of them that are still where the check found them. */
  places: PlaceItem[];
  /** Left of the buttons. */
  actions?: ReactNode;
};

export function CheckPanel({ kind, check, found, places, actions }: Props) {
  const { t } = useTranslation();
  const result = useRef<HTMLParagraphElement>(null);
  const { view, error, isChecking } = check;
  const unsure = places.filter((place) => place.unsure).length;

  const news = () => {
    if (isChecking) return [t("work.check.checking")];
    if (!view) return [];
    const count = places.length;
    // Finished, and then the text was changed: the result is about the text before.
    const isOld = check.isDraft && view.status !== "running";
    return [
      t(`work.check.${isOld ? "old" : view.status}.${kind}`),
      found === 0 && view.status === "done" && !isOld && t("work.check.nothing"),
      count > 0 && t("work.check.marked", { count }),
      unsure > 0 && t("work.check.unsure", { count: unsure }),
      count < found && kind === "email" && t("work.check.gone", { count: found - count }),
    ];
  };
  return (
    <section aria-label={t("work.check.title")} className="grid gap-3 border-t pt-4 text-sm">
      {/* Always there, so that screen readers read out what appears in it. */}
      <p ref={result} tabIndex={-1} aria-live="polite" className="outline-none empty:hidden">
        {news().filter(Boolean).join(" ")}
      </p>
      <PlaceList places={places} />
      {error && !isChecking && (
        <p role="alert" className="text-destructive">
          {errorText(t, error)}
        </p>
      )}
      {check.canRetry && (
        <Button variant="outline" size="sm" className="w-fit" onClick={check.readAgain}>
          {t("actions.tryAgain")}
        </Button>
      )}
      {check.isLocked ? (
        // A check that failed can still be completed (docs/design/api/work-and-checks.md).
        (view?.status === "failed" || isChecking) && (
          <Button
            variant="outline"
            className="w-fit aria-disabled:opacity-50"
            aria-disabled={isChecking}
            onClick={() => check.check()}
          >
            {t("work.check.again")}
          </Button>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            <Button
              className="aria-disabled:opacity-50"
              aria-disabled={isChecking}
              onClick={() => check.check()}
            >
              {t("work.check.check")}
            </Button>
            <FormDialog
              trigger={<Button variant="outline">{t("work.check.submit")}</Button>}
              title={t(`work.submit.title.${kind}`)}
              description={t("work.submit.about")}
              submit={t("work.check.submit")}
              send={async () => (await check.submit()).checkId}
              onDone={() => {
                result.current?.focus();
                void check.onSubmitted();
              }}
            >
              {null}
            </FormDialog>
          </div>
        </div>
      )}
    </section>
  );
}
