/** Before the first check: the junior can look for problems first, or not (M5.8). "Check my
 * work" skips it with one click, and so does the button here. */
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { nameOfMark, quoteOf } from "../marking/places";
import type { Check } from "./use-check";
import type { LookFirst } from "./use-look-first";
import { WhereTextGoes } from "./where-text-goes";

type Props = { check: Check; look: LookFirst };

export function LookFirstStep({ check, look }: Props) {
  const { t } = useTranslation();
  const { work, marks, isMarking, lost } = look;
  const stop = work.type === "email" ? "stop" : "stopSheet";
  const whereId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const isBusy = check.isChecking;
  return (
    <section className="grid gap-3 border-t px-4 py-3" aria-label={t("work.look.title")}>
      <h3 ref={heading} tabIndex={-1} className="font-medium outline-none">
        {t("work.look.title")}
      </h3>
      <p className="text-muted-foreground">{t("work.look.about")}</p>
      <p aria-live="polite" className="empty:hidden">
        {lost > 0 && t("work.look.lost", { count: lost })}
      </p>
      {marks.length > 0 && (
        <ol aria-label={t("work.look.marks")} className="grid gap-2">
          {marks.map((mark, i) => (
            <li key={mark.id} className="flex items-start gap-2">
              <span className="shrink-0 rounded-full border px-1.5 text-xs leading-5">{i + 1}</span>
              <span className="line-clamp-2 min-w-0 grow wrap-anywhere">
                {nameOfMark(t, { ...mark, quote: quoteOf(mark, work) })}
              </span>
              <button
                type="button"
                aria-label={t("work.look.removeFor", { number: i + 1 })}
                className="cursor-pointer rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => {
                  look.toggle(mark);
                  heading.current?.focus();
                }}
              >
                {t("work.look.remove")}
              </button>
            </li>
          ))}
        </ol>
      )}
      {/* These buttons check too. On a phone the same sentence stands right above this panel. */}
      <WhereTextGoes what="check" id={whereId} className="max-lg:hidden" />
      <div className="flex flex-wrap gap-2">
        {marks.length > 0 ? (
          <Button
            size="sm"
            aria-disabled={isBusy}
            aria-describedby={whereId}
            onClick={() => check.check()}
          >
            {t("work.look.check", { count: marks.length })}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            aria-disabled={isBusy}
            aria-describedby={whereId}
            onClick={() => check.check("clean")}
          >
            {t("work.look.clean")}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={isMarking ? look.stop : look.start}>
          {t(`work.look.${isMarking ? stop : "start"}`)}
        </Button>
        {(isMarking || marks.length > 0) && (
          <Button
            size="sm"
            variant="ghost"
            aria-disabled={isBusy}
            aria-describedby={whereId}
            onClick={() => check.check("skip")}
          >
            {t("work.look.skip")}
          </Button>
        )}
      </div>
    </section>
  );
}
