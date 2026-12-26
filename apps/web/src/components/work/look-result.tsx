/** After the first check: what the junior had marked beside what the check found (M5.8). It
 * never calls a mark wrong, because the check can miss things. */
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { nameOfMark } from "../marking/places";
import { goToMissedProblems } from "../missed/missed-problems";
import type { CheckView } from "./use-check";

type Review = NonNullable<CheckView["selfReview"]>;
type Props = {
  review: Review;
  hasFailed: boolean;
  /** Something may be held back that isn't in these numbers (M6.7). */
  isPart: boolean;
  /** Where a conversation's problem is. */
  nameOf: (threadId: string) => string;
  /** Unfolds a conversation. */
  onChoose: (threadId: string) => void;
};

const LINK =
  "min-w-0 cursor-pointer rounded-sm text-left underline underline-offset-4 outline-none wrap-anywhere focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function LookResult({ review, hasFailed, isPart, nameOf, onChoose }: Props) {
  const { t } = useTranslation();
  const { looksClean, marks, result } = review;
  const says = () => {
    if (!result) {
      if (hasFailed) return t("work.look.result.failed");
      return t(`work.look.result.${looksClean ? "waitingClean" : "waiting"}`);
    }
    const { spotted, total } = result;
    if (total === 0 && isPart) return t("work.look.result.nothingPart");
    if (total === 0) return t(`work.look.result.${looksClean ? "clean" : "nothing"}`);
    if (looksClean) return t("work.look.result.notClean", { count: total });
    return t(`work.look.result.${isPart ? "spottedPart" : "spotted"}`, { spotted, total });
  };
  const named = (some: Review["marks"]) =>
    some.map((mark) => {
      const name = nameOfMark(t, mark);
      return { key: `${name} ${JSON.stringify(mark.span)}`, line: name };
    });
  const isFlagged = ({ threadIds }: Review["marks"][number]) => (threadIds?.length ?? 0) > 0;
  const notFlagged = result ? marks.filter((mark) => !isFlagged(mark)) : [];
  return (
    <section aria-label={t("work.look.result.label")} className="grid gap-3 border-b px-4 py-3">
      <p data-result tabIndex={-1} aria-live="polite" className="font-medium outline-none">
        {says()}
      </p>
      {/* Someone who marked nothing finds all of them below. */}
      {result && !looksClean && (
        <>
          <Lines title={t("work.look.result.found")} lines={named(marks.filter(isFlagged))} />
          <Lines
            title={t("work.look.result.missed")}
            lines={result.missed.map((id) => ({
              key: id,
              line: (
                <button type="button" className={LINK} onClick={() => onChoose(id)}>
                  {nameOf(id)}
                </button>
              ),
            }))}
          />
          <Lines title={t("work.look.result.notFlagged")} lines={named(notFlagged)}>
            <p className="text-muted-foreground">{t("work.look.result.canMiss")}</p>
            <button type="button" className={LINK} onClick={goToMissedProblems}>
              {t("work.look.result.report")}
            </button>
          </Lines>
        </>
      )}
    </section>
  );
}

type LinesProps = {
  title: string;
  lines: { key: string; line: ReactNode }[];
  children?: ReactNode;
};

function Lines({ title, lines, children }: LinesProps) {
  const id = useId();
  if (lines.length === 0) return null;
  return (
    <div className="grid justify-items-start gap-1">
      <h3 id={id} className="text-muted-foreground">
        {title}
      </h3>
      <ul aria-labelledby={id} className="grid gap-1">
        {lines.map(({ key, line }) => (
          <li key={key} className="line-clamp-3 min-w-0 wrap-anywhere">
            {line}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
