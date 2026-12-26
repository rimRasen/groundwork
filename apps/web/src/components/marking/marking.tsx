/**
 * Marking places in a piece of work (M15.2): choose a sentence or a cell, or say that something
 * is missing, then say why and how sure. It knows nothing about right or wrong, so it can't
 * give anything away. Made to be used for a junior's own work too (M5.8).
 */
import { type RefObject, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { MarkForm } from "./mark-form";
import { MarkedWork } from "./marked-work";
import {
  type About,
  type AnyWork,
  isSamePlace,
  type Mark,
  nameOf,
  PARTS,
  type Place,
  wordsOf,
} from "./places";

type Props = {
  work: AnyWork;
  /** In the order they were made: the first has the number 1. */
  marks: Mark[];
  /** Both reject when it didn't work. The form stays open then and says why. */
  onSave: (place: Place, about: About, markId?: string) => Promise<unknown>;
  onRemove: (markId: string) => Promise<unknown>;
  /** The mark whose form was opened from outside, for example from a list. */
  editing: Mark | undefined;
  onEdit: (mark: Mark | undefined) => void;
  /** Gets the focus after the form when the place it was opened from is gone. */
  fallback: RefObject<HTMLElement | null>;
};

export function Marking({ work, marks, onSave, onRemove, editing, onEdit, fallback }: Props) {
  const { t } = useTranslation();
  /** A place that isn't marked yet, or the question which part something is missing in. */
  const [chosen, setChosen] = useState<Place | "missing">();
  const pick = (place: Place) => {
    const words = wordsOf(place);
    const same = marks.find((mark) => {
      if (isSamePlace(mark, place)) return true;
      // A mark from elsewhere can cover more or less than one sentence.
      const other = wordsOf(mark);
      const isField = mark.location === place.location;
      return words && other && isField && other.start <= words.start && words.end <= other.end;
    });
    if (same) onEdit(same);
    else setChosen(place);
  };
  const close = () => {
    setChosen(undefined);
    onEdit(undefined);
  };
  const place = editing ?? (chosen === "missing" ? undefined : chosen);
  const isMissing = chosen === "missing" || (editing !== undefined && editing.span === null);
  return (
    <>
      <MarkedWork
        work={work}
        shown={marks.map((mark, i) => ({ id: mark.id, place: mark, number: i + 1, look: "mine" }))}
        onPick={pick}
      />
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => setChosen("missing")}
      >
        {t("marking.missing")}
      </Button>
      {(place || chosen) && (
        <MarkForm
          key={editing?.id ?? "new"}
          name={place && nameOf(t, place, work)}
          isMissing={isMissing}
          parts={place ? [] : PARTS[work.type]}
          mark={editing}
          fallback={fallback}
          onClose={close}
          onSave={(about, location) =>
            onSave(place ?? { location: location ?? "", span: null }, about, editing?.id)
          }
          onRemove={editing && (() => onRemove(editing.id))}
        />
      )}
    </>
  );
}
