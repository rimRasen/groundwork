/**
 * A page's heading. Opening the page moves the focus here and names the browser tab, so
 * people who use a keyboard or a screen reader notice that the page changed.
 */
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

export function PageTitle({ children, tab }: { children: ReactNode; tab: string }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = t("app.tab", { page: tab });
    heading.current?.focus();
  }, [t, tab]);
  return (
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
      {children}
    </h1>
  );
}
