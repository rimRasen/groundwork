/**
 * What only the printed report has (M7.6). The PDF is the browser's print of the page. Its
 * state and moment stand above the report and, in browsers that can do it, on every sheet.
 */
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { dateAndTime } from "@/dates";
import type { Report } from "./queries";
import { monthsText } from "./words";

/** As a string in CSS. A name may have any character in it. */
const cssString = (text: string) =>
  `"${text.replace(/["\\\p{Cc}]/gu, (one) => `\\${one.charCodeAt(0).toString(16)} `)}"`;

/** `readAt` is when the numbers were read, which can be long before they are printed. */
export function Paper({ report, readAt }: { report: Report; readAt: number }) {
  const { t } = useTranslation();
  const { state } = report;
  const { name } = report.junior;
  const moment = dateAndTime(readAt);
  const onEverySheet = t("reports.print.page", {
    ...{ title: t("reports.title", { name }), period: monthsText(t, report) },
    ...{ state: t(`reports.state.${state}`), moment },
  });
  return (
    <>
      <style>
        {`@page { margin: 20mm 16mm; @top-left { content: ${cssString(onEverySheet)}; ` +
          "font: 8pt sans-serif; width: 100% } " +
          '@bottom-right { content: counter(page) " / " counter(pages); font: 8pt sans-serif } }'}
      </style>
      <Button variant="outline" className="w-fit print:hidden" onClick={() => window.print()}>
        {t("reports.print.button")}
      </Button>
      <div className="hidden gap-2 text-sm print:grid">
        {state !== "final" && (
          <p className="border-2 border-foreground p-2 text-lg font-semibold">
            {t(state === "draft" ? "reports.print.draft" : "reports.print.notFinal", { name })}
          </p>
        )}
        <p>{t("reports.print.read", { moment })}</p>
      </div>
    </>
  );
}
