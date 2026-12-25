/**
 * Marking places with one click each, without saying why (M5.8): a sentence, a cell, or a part
 * where something is missing. A second click takes the mark away. Like `Marking`, it knows
 * nothing about right or wrong.
 */
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { MarkedWork } from "./marked-work";
import { type AnyWork, isSamePlace, PARTS, type Place, partName } from "./places";

type Props = {
  work: AnyWork;
  /** In the order they were made: the first has the number 1. */
  marks: (Place & { id: string })[];
  /** Marks this place, or takes its mark away. */
  toggle: (place: Place) => void;
};

export function QuickMarking({ work, marks, toggle }: Props) {
  const { t } = useTranslation();
  // An empty subject has no words to choose.
  const hasNoSubject = work.type === "email" && work.content.subject === "";
  const parts = [
    ...(hasNoSubject ? ["email.subject"] : []),
    ...PARTS[work.type].map(({ location }) => location),
  ];
  return (
    <div className="grid min-w-0 gap-3">
      <MarkedWork
        work={work}
        shown={marks.map((mark, i) => ({ id: mark.id, place: mark, number: i + 1, look: "mine" }))}
        onPick={toggle}
      />
      <p className="text-sm text-muted-foreground">{t("marking.quick.again")}</p>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-2">{t("marking.quick.missing")}</legend>
        <div className="flex flex-wrap gap-2">
          {parts.map((location) => {
            const place = { location, span: null };
            const isMarked = marks.some((mark) => isSamePlace(mark, place));
            return (
              <Button
                key={location}
                variant={isMarked ? "default" : "outline"}
                size="sm"
                aria-pressed={isMarked}
                onClick={() => toggle(place)}
              >
                {partName(t, location)}
              </Button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
