/**
 * The conversations of a work item's newest check: which one is unfolded, and what connects it
 * with its marks. One place for both, so the panel, the marks and the list can't disagree.
 */
import { useState } from "react";
import {
  inOrder,
  isDone,
  type Look,
  lookBack,
  needsChange,
  type Remembered,
  type Standing,
  standingOf,
  type Thread,
} from "./conversations";
import type { Check, Finding } from "./use-check";

/** The panel is beside the work, not below it (Tailwind's `lg`). */
export const isBeside = () => window.matchMedia?.("(min-width: 64rem)").matches ?? false;

/** The unfolded conversation. Without a choice it is the first open one; `null` is none. */
type Choice = { id: string | null; from: "work" | "panel" } | undefined;
type State = {
  remembered?: Remembered;
  /** The first answer is about an earlier visit: nothing in it is news. */
  isEarlier: boolean;
  choice: Choice;
};

export type Conversations = ReturnType<typeof useConversations>;

export function useConversations({ view, isReading, error, isLocked }: Check) {
  const [state, setState] = useState<State>({ isEarlier: true, choice: undefined });
  let now = state;
  if (view && now.remembered?.view !== view) {
    const before = now.remembered;
    const remembered = lookBack(before, view);
    if (!before && now.isEarlier) remembered.news = [];
    const byId = (id: string, threads: Thread[] = []) => threads.find((one) => one.id === id);
    const { id } = now.choice ?? {};
    const isNewCheck = before?.view.checkId !== view.checkId;
    const chosen = id ? byId(id, view.threads) : undefined;
    // After a new check only what is still to be done stays unfolded.
    const isResting = chosen?.state === "closed" || chosen?.state === "disputed";
    const isOver =
      id && (isDone(byId(id, before?.view.threads), chosen) || (isNewCheck && isResting));
    now = { remembered, isEarlier: false, choice: isOver ? undefined : now.choice };
  } else if (!view && !isReading && !error && now.isEarlier) {
    now = { ...now, isEarlier: false };
  }
  // While rendering, so that no mark is ever shown with the state before.
  if (now !== state) setState(now);

  const { remembered, choice } = now;
  const threads = inOrder(view?.threads ?? [], remembered?.numbers);
  const isFound = (threadId: string) =>
    view?.findings.some((finding) => finding.threadId === threadId) ?? false;
  const unfolded = choice ? choice.id : threads.find(({ state }) => state === "open")?.id;
  const threadOf = ({ threadId }: Finding) => threads.find(({ id }) => id === threadId);
  const standings = new Map<string, Standing>(
    view?.findings.map((finding) => [finding.id, standingOf(threadOf(finding))]),
  );
  const threadIdOf = (findingId: string) =>
    view?.findings.find(({ id }) => id === findingId)?.threadId ?? undefined;

  return {
    threads,
    unfolded,
    /** Set when a mark was chosen: the panel then shows its conversation. */
    chosenInWork: choice?.from === "work" ? choice : undefined,
    news: remembered?.news ?? [],
    numberOf: (threadId: string) => remembered?.numbers.get(threadId) ?? 0,
    /** Where the problem is, or was when a check found it last. */
    placesOf: (threadId: string) => threads.find(({ id }) => id === threadId)?.places ?? [],
    isFound,
    /** How many still need a change. Nothing does once the work is submitted. */
    open: isLocked ? 0 : threads.filter((one) => needsChange(one, isFound(one.id))).length,
    choose: (id: string | null) => setState((old) => ({ ...old, choice: { id, from: "panel" } })),
    /** The first of these marks that has a conversation, from a click in the work. */
    chooseMark: (findingIds: string[]) => {
      const ids = findingIds.map(threadIdOf);
      const id = threads.find((thread) => ids.includes(thread.id))?.id;
      if (id) setState((old) => ({ ...old, choice: { id, from: "work" } }));
    },
    /** Leaves out what is settled, and says how to draw the rest. */
    dress: <M extends { id: string }>(marks: M[]): (M & { look: Look })[] =>
      marks.flatMap((mark) => {
        const standing = standings.get(mark.id) ?? "asks";
        if (standing === "settled") return [];
        const threadId = threadIdOf(mark.id);
        const look = {
          number: threadId && remembered?.numbers.get(threadId),
          light: standing !== "asks",
          isChosen: threadId !== undefined && threadId === unfolded,
        };
        return [{ ...mark, look: { ...look, number: look.number || undefined } }];
      }),
    /** To look at again: not what is settled, and not what an admin decides about. */
    isListed: ({ id }: { id: string }) => {
      const standing = standings.get(id) ?? "asks";
      return standing === "asks" || standing === "waits";
    },
    listed: [...standings.values()].filter((one) => one === "asks" || one === "waits").length,
  };
}
