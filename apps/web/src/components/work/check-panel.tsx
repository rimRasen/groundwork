/** What came out of the check, and the buttons to check and submit. Never what is wrong. */
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import type { Check } from "./use-check";

type Props = {
  kind: "email" | "workpaper";
  check: Check;
  /** Left of the buttons. */
  actions?: ReactNode;
};

export function CheckPanel({ kind, check, actions }: Props) {
  const { t } = useTranslation();
  const result = useRef<HTMLParagraphElement>(null);
  const { view, error, isChecking } = check;
  const open = view?.findings ?? [];
  const unsure = open.filter((finding) => finding.kind === "question").length;

  const news = () => {
    if (isChecking) return [t("work.check.checking")];
    if (!view) return [];
    const count = open.length;
    const nothing = count === 0 && view.status === "done";
    return [
      t(`work.check.${view.status}.${kind}`),
      nothing && t("work.check.nothing"),
      count > 0 && t("work.check.marked", { count }),
      unsure > 0 && t("work.check.unsure", { count: unsure }),
    ];
  };
  return (
    <section aria-label={t("work.check.title")} className="grid gap-3 border-t pt-4 text-sm">
      {/* Always there, so that screen readers read out what appears in it. */}
      <p ref={result} tabIndex={-1} aria-live="polite" className="outline-none empty:hidden">
        {news().filter(Boolean).join(" ")}
      </p>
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
            onClick={check.check}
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
              onClick={check.check}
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
