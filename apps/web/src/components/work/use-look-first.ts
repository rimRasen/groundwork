/** The junior's own marks before the first check (M5.8), kept in step with the work. Nothing
 * is sent until they check. A copy without any text stays in this tab, for a reload. */
import { useEffect, useRef, useState } from "react";
import type { AnyWork, Place } from "../marking/places";
import { fromKept, moved, type OwnMark, toggled, toKeep } from "./look-first";

type State = {
  work: AnyWork;
  marks: OwnMark[];
  isMarking: boolean;
  /** How many marks went away because their place has changed. */
  lost: number;
};

export type LookFirst = ReturnType<typeof useLookFirst>;

/** `copyKey` names the copy in this tab: one per person and work item. */
export function useLookFirst(work: AnyWork, copyKey: string) {
  const [state, setState] = useState<State>(() => ({
    ...{ work, marks: read(copyKey, work), isMarking: false, lost: 0 },
  }));
  let now = state;
  if (work.content !== now.work.content) {
    const marks = moved(now.marks, now.work, work);
    now = { ...now, work, marks, lost: now.lost + now.marks.length - marks.length };
    // Follows the text while rendering, so no mark is ever shown at an old place.
    setState(now);
  }
  const { marks, isMarking, lost } = now;
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
    try {
      if (marks.length > 0) sessionStorage.setItem(copyKey, toKeep(marks, now.work));
      else sessionStorage.removeItem(copyKey);
    } catch {
      // Then they are only on the page.
    }
  }, [now, marks, copyKey]);

  const change = (marks: OwnMark[]) => setState((old) => ({ ...old, marks, lost: 0 }));
  return {
    /** The work that the marks are in. */
    work: now.work,
    marks,
    isMarking,
    lost,
    start: () => setState((old) => ({ ...old, isMarking: true, lost: 0 })),
    stop: () => setState((old) => ({ ...old, isMarking: false })),
    toggle: (place: Place) => change(toggled(marks, place)),
    clear: () => setState((old) => ({ ...old, marks: [], isMarking: false, lost: 0 })),
    /** The marks in the text that is about to be checked. The page can be ahead of it. */
    marksIn: (checked: AnyWork): Place[] =>
      moved(latest.current.marks, latest.current.work, checked).map(({ location, span }) => ({
        ...{ location, span },
      })),
  };
}

function read(copyKey: string, work: AnyWork): OwnMark[] {
  try {
    return fromKept(sessionStorage.getItem(copyKey), work);
  } catch {
    return [];
  }
}
