/** The marked places as a list: each can be reached with the keyboard and is read out. */
import { useTranslation } from "react-i18next";

export type PlaceItem = {
  key: string;
  /** Where it is, never what is wrong there. */
  name: string;
  unsure: boolean;
  /** Puts the focus there. */
  goTo: () => void;
};

/** Two findings at the same place are one line. */
export function PlaceList({ places }: { places: PlaceItem[] }) {
  const { t } = useTranslation();
  if (places.length === 0) return null;
  const lines = new Map<string, PlaceItem & { count: number }>();
  for (const place of places) {
    const count = (lines.get(place.key)?.count ?? 0) + 1;
    lines.set(place.key, { ...place, count });
  }
  return (
    <ul aria-label={t("work.check.places.label")} className="grid justify-items-start gap-1">
      {[...lines.values()].map(({ key, name, unsure, count, goTo }) => (
        <li key={key} className="flex max-w-full flex-wrap items-baseline gap-x-2">
          <button
            type="button"
            className="min-w-0 cursor-pointer text-left underline underline-offset-4 wrap-anywhere"
            onClick={goTo}
          >
            {name}
          </button>
          {count > 1 && <span>{t("work.check.places.several", { count })}</span>}
          {unsure && (
            <span className="rounded-full border border-dashed border-sky-700 px-2 text-xs">
              {t("work.check.places.unsure")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
