/**
 * The parts of a long page, beside it and in view while it scrolls. Only where there is room:
 * on a small screen the list would push the page itself down.
 */
import { useTranslation } from "react-i18next";

/** `id` is the one of the part's heading. */
export type PagePart = { id: string; title: string };

export function OnThisPage({ parts }: { parts: readonly PagePart[] }) {
  const { t } = useTranslation();
  const go = (id: string) => {
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.scrollIntoView?.({ block: "start" });
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  return (
    <nav aria-label={t("page.parts")} className="grid gap-1 text-sm max-lg:hidden print:hidden">
      <p className="font-semibold">{t("page.parts")}</p>
      <ul className="grid border-l">
        {parts.map(({ id, title }) => (
          <li key={id}>
            <button
              type="button"
              className="w-full cursor-pointer rounded-sm py-1 pl-3 text-left text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => go(id)}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
