/**
 * What the page makes of the conversations with the mentor (M5.6). Pure. The API decides what
 * is said and when; this only says how a conversation and its marks look.
 */
import type { CheckView, Finding } from "./use-check";

export type Thread = CheckView["threads"][number];
/** Where a check found the problem. */
export type FoundPlace = Thread["places"][number];

/**
 * What a finding's mark does, by the state of its conversation (docs/design/screens.md):
 * - `asks`: a full mark, listed as a place to look at again. Also after the worked example and
 *   after submitting: the text there is still the same.
 * - `waits`: listed too, but lighter. Its conversation hasn't started.
 * - `disputed`: lighter and not listed. The junior has answered, and an admin decides.
 * - `settled`: no mark. It is fine as it is.
 */
export type Standing = "asks" | "waits" | "disputed" | "settled";

export function standingOf(thread: Thread | undefined): Standing {
  if (!thread) return "asks";
  const { state, outcome, dispute } = thread;
  if (outcome === "fine_as_it_is" || outcome === "disputed_upheld") return "settled";
  if (dispute === "open") return "disputed";
  return state === "waiting" ? "waits" : "asks";
}

/** The junior still has to change the text, or to check whether the change works. Reading the
 * worked example isn't the end of it. */
export const needsChange = (thread: Thread, isFound: boolean) =>
  thread.state === "open" || (thread.state === "closed" && outcomeOf(thread, isFound) === "shown");

/**
 * As the panel shows them: by their number, so nothing moves while somebody reads it, and
 * the ones that wait below the others. The API has the closed ones last.
 */
export const inOrder = (threads: Thread[], numbers: ReadonlyMap<string, number> | undefined) => {
  const waits = ({ state }: Thread) => Number(state === "waiting");
  const number = ({ id }: Thread) => numbers?.get(id) ?? 0;
  return threads.toSorted((a, b) => waits(a) - waits(b) || number(a) - number(b));
};

/** What the button to the next hint says, by its key. The first one can't be "another". */
export function hintButton<Last extends string>(level: number, next: number, last: Last) {
  if (next === 3) return last;
  return level === 0 ? "work.mentor.firstHint" : "work.mentor.hint";
}

/** How a mark is drawn, beside what it marks. */
export type Look = {
  /** The conversation's number. */
  number?: number | undefined;
  light: boolean;
  /** Its conversation is the unfolded one. */
  isChosen: boolean;
};

/** One line for a closed conversation. The API keeps `revealed` for good, but someone who used
 * the example wants to know whether it worked: the check says so by not finding it any more. */
export function outcomeOf({ outcome, pending }: Thread, isFound: boolean) {
  switch (outcome) {
    case "fixed_after_flag":
    case "fixed_after_question":
    case "fixed_after_pointer":
      return "fixed";
    case "revealed":
    case "short_on_time":
      return isFound || pending ? "shown" : "fixed";
    case "overridden":
      return "asItWas";
    case "fine_as_it_is":
      return "fine";
    default:
      return "closed";
  }
}

export type Remembered = {
  view: CheckView;
  /** Never changes while the page is open, although the API's order does. */
  numbers: ReadonlyMap<string, number>;
  /** What the mentor has said since the answer before this one. */
  news: { threadId: string; text: string }[];
};

/** The first messages first, then those that nobody has spoken about, in the API's order. */
const byOpening = (a: Thread, b: Thread) => opened(a) - opened(b) || 0;
const opened = ({ messages: [first] }: Thread) =>
  first ? Date.parse(first.createdAt) : Number.POSITIVE_INFINITY;

export function lookBack(before: Remembered | undefined, view: CheckView): Remembered {
  const numbers = new Map(before?.numbers);
  for (const { id } of [...view.threads].sort(byOpening)) {
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
  }
  const known = new Set(
    before?.view.threads.flatMap(({ messages }) => messages.map(({ id }) => id)),
  );
  const news = view.threads.flatMap(({ id: threadId, messages }) =>
    messages
      .filter(({ id, author }) => author === "mentor" && !known.has(id))
      .map(({ text }) => ({ threadId, text: text ?? "" })),
  );
  return { view, numbers, news };
}

/** The mentor has finished with it since then, so it folds. One that shows the example or was
 * disputed stays unfolded: there is something new to read in it. */
export function isDone(before: Thread | undefined, now: Thread | undefined): boolean {
  if (!now) return true;
  const hasClosed = now.state === "closed" && before?.state !== "closed";
  return hasClosed && now.level < 3;
}
