/** Periods and changes of a readiness report in words. */
import type { TFunction } from "i18next";
import { monthAndYear, monthName } from "@/dates";
import { rateOf } from "../progress/sentences";
import type { Statement } from "./queries";

/** "July to November 2026", "November 2025 to January 2026", or "November 2026". */
export function monthsText(t: TFunction, { from, to }: { from: string; to: string }) {
  if (from === to) return monthAndYear(to);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return t("progress.months", {
    from: sameYear ? monthName(from) : monthAndYear(from),
    to: monthAndYear(to),
  });
}

/** From the first to the second half of the report's months. */
export function sayChange(t: TFunction, { before, now }: NonNullable<Statement["change"]>) {
  if (!before || !now) return t("reports.changeLeftOut");
  return t("reports.change", {
    ...{ before: before.problems, beforeChecks: before.opportunities },
    ...{ beforeMonths: monthsText(t, before), beforeRate: rateOf(before) },
    ...{ now: now.problems, nowChecks: now.opportunities },
    ...{ nowMonths: monthsText(t, now), nowRate: rateOf(now) },
  });
}
