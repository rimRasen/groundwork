/** Explanations behind one line, so that they don't stand between the reader and the numbers. */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function Folded({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="max-w-3xl text-sm">
      <summary className="w-fit cursor-pointer underline underline-offset-4">{title}</summary>
      <div className="mt-2 grid gap-2">{children}</div>
    </details>
  );
}

/**
 * Before a person's numbers. What a reader needs in order not to misjudge somebody is the line
 * that always shows; the rest can be opened.
 */
export function HowToRead({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-1">
      <p className="max-w-3xl text-sm">{t("managerView.how.short")}</p>
      <Folded title={t("managerView.how.open")}>{children}</Folded>
    </div>
  );
}
