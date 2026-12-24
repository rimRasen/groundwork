/** The marks of an email's newest check, kept in step with the text while it is written. */
import { useEffect, useState } from "react";
import { follow, fromKept, type Mark, marksOf, startTraces, type Traces, toKeep } from "./marks";
import type { CheckView } from "./use-check";
import type { EmailContent, EmailItem } from "./work-items";

type Traced = { checkId: string; traces: Traces };
type State = {
  content: EmailContent;
  /** For the check that was just asked for: its answer isn't here yet. */
  begun?: Traces | undefined;
  /** The newest first. One more, because the page can still show the check before it. */
  traced: Traced[];
};
const withNewest = (newest: Traced, traced: Traced[]) =>
  [newest, ...traced.filter(({ checkId }) => checkId !== newest.checkId)].slice(0, 2);

type Options = {
  view: CheckView | undefined;
  /** The text on the page, saved or not. */
  content: EmailContent;
  item: Pick<EmailItem, "content" | "state" | "revision">;
  /** Names the copy in this tab: one per person and work item. */
  copyKey: string;
};

export function useMarks({ view, content, item, copyKey }: Options) {
  const [state, setState] = useState<State>({ content, traced: [] });
  let now = state;
  if (content !== now.content) {
    now = {
      content,
      begun: now.begun && follow(now.begun, content),
      traced: now.traced.map((one) => ({ ...one, traces: follow(one.traces, content) })),
    };
  }
  const checkId = view?.checkId;
  if (view && checkId && !now.traced.some((one) => one.checkId === checkId)) {
    const newest = { checkId, traces: read(copyKey, checkId, content) ?? guess(view) };
    now = { ...now, traced: withNewest(newest, now.traced) };
  }
  // Follows the text while rendering, so no mark is ever shown at an old place.
  if (now !== state) setState(now);

  /** A check from an earlier visit, or from another tab. */
  function guess({ revision }: CheckView): Traces {
    const isChecked = item.state !== "draft" && item.revision === revision;
    if (!isChecked || !item.content) return startTraces(content, false);
    return follow(startTraces(item.content), content);
  }

  const traces = now.traced.find((one) => one.checkId === checkId)?.traces;
  useEffect(() => {
    if (!checkId || !traces) return;
    try {
      sessionStorage.setItem(copyKey, JSON.stringify({ checkId, kept: toKeep(traces) }));
    } catch {
      // Then a reload finds the marks by their words.
    }
  }, [copyKey, checkId, traces]);

  return {
    marks: view && traces ? marksOf(view.findings, traces) : ([] as Mark[]),
    /** This text is about to be checked. */
    begin: (checked: EmailContent) =>
      setState((old) => ({ ...old, begun: follow(startTraces(checked), old.content) })),
    /** This is the check of that text. */
    answered: (checkId: string) =>
      setState(({ begun, ...old }) =>
        begun ? { ...old, traced: withNewest({ checkId, traces: begun }, old.traced) } : old,
      ),
  };
}

function read(copyKey: string, checkId: string, content: EmailContent): Traces | undefined {
  try {
    const copy = JSON.parse(sessionStorage.getItem(copyKey) ?? "null");
    return copy?.checkId === checkId ? fromKept(copy.kept, content) : undefined;
  } catch {
    return undefined;
  }
}
