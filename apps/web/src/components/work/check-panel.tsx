/** What came out of the check, and the buttons to check and submit. Never what is wrong. */
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { errorText } from "@/error-text";
import { type PlaceItem, PlaceList } from "./place-list";
import type { Check } from "./use-check";
import { WhereTextGoes } from "./where-text-goes";
import { type ItemState, isLocked } from "./work-items";

type Props = {
  kind: "email" | "workpaper";
  state: ItemState;
  check: Check;
  /** How many findings are to be looked at again. */
  found: number;
  /** Those of them that are still where the check found them. */
  places: PlaceItem[];
  /** Left of the buttons. */
  actions?: ReactNode;
};

export function CheckPanel({ kind, state, check, found, places, actions }: Props) {
  const { t } = useTranslation();
  const whereId = useId();
  const result = useRef<HTMLParagraphElement>(null);
  const { view, error, isChecking } = check;
  const getsLess = (view?.lessHelp.length ?? 0) > 0;
  /** Submitting was refused, because there are problems the junior hasn't seen (M6.7). */
  const [isHeldBack, setHeldBack] = useState(false);
  const submit = async () => {
    try {
      return (await check.submit(isHeldBack)).checkId;
    } catch (error) {
      if (error instanceof ApiError && error.code === "problems_held_back") setHeldBack(true);
      throw error;
    }
  };
  const unsure = places.filter((place) => place.unsure).length;
  /** Once nothing can be changed any more, the marks are something that was. */
  const then = isLocked(state) && (`work.check.then.${state}` as const);

  const news = () => {
    if (isChecking) return [t("work.check.checking")];
    if (!view) return [];
    const count = places.length;
    // Finished, and then the text was changed: the result is about the text before.
    const isOld = check.isDraft && view.status !== "running";
    return [
      t(`work.check.${isOld ? "old" : view.status}.${kind}`),
      found === 0 &&
        view.status === "done" &&
        !isOld &&
        !getsLess &&
        t(then ? `${then}.nothing` : "work.check.nothing"),
      count > 0 && t(then ? `${then}.marked` : "work.check.marked", { count }),
      unsure > 0 && t(then ? "work.check.then.unsure" : "work.check.unsure", { count: unsure }),
      count < found && kind === "email" && t("work.check.gone", { count: found - count }),
      // Another version of a workpaper (M3.10): what its marks mean, and what a missing one doesn't.
      isOld && kind === "workpaper" && count > 0 && t("work.check.stay"),
      isOld && kind === "workpaper" && count < found && t("work.check.left"),
      getsLess && t("work.check.lessHelp"),
    ];
  };
  return (
    <section aria-label={t("work.check.title")} className="grid gap-3 border-t pt-4 text-sm">
      {/* Always there, so that screen readers read out what appears in it. */}
      <p ref={result} tabIndex={-1} aria-live="polite" className="outline-none empty:hidden">
        {news().filter(Boolean).join(" ")}
      </p>
      <PlaceList
        places={places}
        label={t(then ? "work.check.then.places" : "work.check.places.label")}
      />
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
          <>
            <WhereTextGoes what="check" id={whereId} />
            <Button
              variant="outline"
              className="w-fit aria-disabled:opacity-50"
              aria-disabled={isChecking}
              aria-describedby={whereId}
              onClick={() => check.check()}
            >
              {t("work.check.again")}
            </Button>
          </>
        )
      ) : (
        <>
          <WhereTextGoes what="check" id={whereId} />
          <div className="flex flex-wrap items-center gap-3">
            {actions}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
              <Button
                className="aria-disabled:opacity-50"
                aria-disabled={isChecking}
                aria-describedby={whereId}
                onClick={() => check.check()}
              >
                {t("work.check.check")}
              </Button>
              <FormDialog
                trigger={<Button variant="outline">{t("work.check.submit")}</Button>}
                title={t(`work.submit.title.${kind}`)}
                description={[
                  places.length > 0 && t("work.submit.places", { count: places.length }),
                  t("work.submit.about"),
                  getsLess && !isHeldBack && t("work.submit.lessHelp"),
                ]
                  .filter(Boolean)
                  .join(" ")}
                submit={t(isHeldBack ? "work.submit.anyway" : "work.check.submit")}
                onOpen={() => setHeldBack(false)}
                send={submit}
                onDone={() => {
                  result.current?.focus();
                  void check.onSubmitted();
                }}
              >
                {isHeldBack && (
                  <DialogClose asChild>
                    <Button type="button" className="w-fit" onClick={check.showEverything}>
                      {t("work.submit.show")}
                    </Button>
                  </DialogClose>
                )}
              </FormDialog>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
