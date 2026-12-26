/**
 * Checking and submitting (M4.6), and what the junior does in a conversation (M5.6). The exact
 * checks answer at once; the model's part follows, so a running check is asked for again until
 * it is done or counts as failed.
 *
 * Everything answers a whole `CheckView`, and there is one copy of it here. Answers can cross:
 * see `take`.
 */
import {
  notifyManager,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ApiError, answer, api } from "@/api";
import type { Place } from "../marking/places";
import { type ItemState, isLocked } from "./work-items";

const item = api["work-items"][":id"];
export type CheckView = InferResponseType<typeof item.check.$get, 200>;
export type Finding = CheckView["findings"][number];

/** How often a running check is asked for (docs/design/api/work-and-checks.md). */
export const ASK_AGAIN_MS = 2_000;

/** Longer than the mentor takes for a reply. */
const REPLY_MS = 10_000;

/** The page was reloaded, or the connection failed, before the mentor's reply came. */
const isReplyDue = ({ threads }: CheckView) =>
  threads.some(({ state, messages }) => {
    const last = messages.at(-1);
    const isAsked = state === "open" && last?.author === "junior";
    return isAsked && Date.now() - Date.parse(last.createdAt) < REPLY_MS;
  });

/** The newest check. Like the work itself, it is never read again behind the page's back. */
const readCheck = (id: string) => answer(item.check.$get({ param: { id } }));
const checkQuery = (id: string) =>
  queryOptions({
    queryKey: ["check", id],
    queryFn: () =>
      readCheck(id).catch((error) => {
        if (error instanceof ApiError && error.code === "not_checked_yet") return null;
        throw error;
      }),
    refetchInterval: ({ state: { data } }) =>
      data && (data.status === "running" || isReplyDue(data)) ? ASK_AGAIN_MS : false,
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

/** Refusals that say the conversation isn't as this page shows it. */
const NOT_AS_SHOWN = [
  "thread_waiting",
  "thread_disputed",
  "thread_closed",
  "thread_not_found",
  "level_not_next",
  "not_a_question",
];

/** The stored work: its version, and what the junior has marked in it so far (M5.8). */
export type Prepared = { updatedAt: string; marks: Place[] };
/** Before the first check: compare nothing, or say that it looks clean. */
export type Instead = "skip" | "clean";

type Options = {
  item: { id: string; state: ItemState; revision: number };
  /** Saves what isn't saved, and makes sure that the stored work is the one on the page.
   * Throws if that didn't work: then nothing is checked. */
  prepare: (action: "check" | "submit") => Promise<Prepared>;
  /** The answer is here, and will be on the page in a moment. */
  onAnswer?: (checkId: string) => void;
  /** After the answer: the work has another state now. */
  onChecked: () => Promise<unknown>;
};
export type Check = ReturnType<typeof useCheck>;

export function useCheck({ item: work, prepare, onAnswer, onChecked }: Options) {
  const { id } = work;
  const queryClient = useQueryClient();
  const { queryKey } = checkQuery(id);
  // The first revision stays a draft until its first check, so there is nothing to ask for.
  const neverChecked = work.state === "draft" && work.revision === 1;
  const known = queryClient.getQueryData(queryKey) !== undefined;
  const newest = useQuery({ ...checkQuery(id), enabled: known || !neverChecked });
  const isFirst = neverChecked && !newest.data;

  async function readNow() {
    await queryClient.cancelQueries({ queryKey });
    await queryClient.fetchQuery({ ...checkQuery(id), staleTime: 0 });
  }
  /**
   * Waits for a request and shows its answer. If another answer came in the meantime, nothing
   * tells which of the two is newer: a reply of the mentor takes seconds, and a new check can
   * be here by then. Then neither is trusted, and the check is read again.
   */
  async function take(request: () => Promise<CheckView>, onView?: (view: CheckView) => void) {
    const stored = () => queryClient.getQueryState<CheckView | null>(queryKey);
    const before = stored()?.dataUpdateCount ?? 0;
    const view = await request();
    // One that is on its way was asked for before this happened.
    await queryClient.cancelQueries({ queryKey });
    const now = stored();
    if ((now?.dataUpdateCount ?? 0) === before) {
      notifyManager.batch(() => {
        onView?.(view);
        queryClient.setQueryData(queryKey, view);
      });
      return view;
    }
    onView?.(view);
    await readNow().catch(() => {
      if (view.startedAt >= (now?.data?.startedAt ?? "")) queryClient.setQueryData(queryKey, view);
    });
    return view;
  }

  /**
   * The page takes in another version of the work, which `show` puts on it. The check on the page
   * has compared the version before, so it is read again first unless it `fits`: then the work and
   * its marks change in one step, and a mark that stays never blinks or loses the focus.
   */
  async function takeIn(show: () => void, fits: (view: CheckView) => boolean) {
    const view = queryClient.getQueryData<CheckView | null>(queryKey);
    let isShown = false;
    const showOnce = () => {
      if (!isShown) show();
      isShown = true;
    };
    if (view && !fits(view)) {
      // Without an answer the new version has no marks. The panel says what went wrong.
      await take(() => readCheck(id), showOnce).catch(() => void newest.refetch());
    }
    showOnce();
  }

  /** The first check takes along what the junior marked, whichever button starts it. */
  async function send(action: "check" | "submit", instead?: Instead, evenIfHeldBack = false) {
    const { updatedAt, marks } = await prepare(action);
    const looksClean = instead === "clean";
    const hasLooked = isFirst && instead !== "skip" && (looksClean || marks.length > 0);
    const selfReview = { updatedAt, looksClean, marks: looksClean ? [] : marks };
    // An answer that is on its way is about an older check.
    await queryClient.cancelQueries({ queryKey });
    return take(
      () =>
        answer(
          item[action].$post({
            param: { id },
            // The API checks the places. They are wider here, for any piece of work.
            json: {
              ...(hasLooked && { selfReview: selfReview as never }),
              ...(evenIfHeldBack && { evenIfHeldBack }),
            },
          }),
        ),
      (view) => onAnswer?.(view.checkId),
    );
  }
  const press = useMutation({
    mutationFn: (instead?: Instead) => send("check", instead),
    // Also after an error: it may have been submitted in another tab.
    onSettled: () => onChecked().catch(() => {}),
  });

  /** Something the junior does with what the check found. Throws if it didn't work. */
  const act = (request: () => Promise<CheckView>) =>
    take(request).catch(async (error) => {
      if (error instanceof ApiError && NOT_AS_SHOWN.includes(error.code)) {
        await readNow().catch(() => {});
      }
      throw error;
    });
  const everything = useMutation({
    mutationFn: () => act(() => answer(item["show-everything"].$post({ param: { id } }))),
  });

  return {
    view: newest.data ?? undefined,
    /** Why the last press did nothing, or why the check can't be read. */
    error: press.error ?? newest.error,
    isChecking: press.isPending,
    canRetry: press.error === null && newest.error !== null,
    /** The reason for it is gone. */
    forgetError: () => {
      if (press.isError) press.reset();
    },
    /** Asks for the check again. */
    readAgain: () => void newest.refetch(),
    check: (instead?: Instead) => {
      if (!press.isPending) press.mutate(instead);
    },
    /** `evenIfHeldBack`: they know that there are problems they haven't seen (M6.7). */
    submit: (evenIfHeldBack: boolean) =>
      send("submit", undefined, evenIfHeldBack).catch(async (error) => {
        // Another tab was faster. Once the page knows, the next try takes no marks along.
        if (error instanceof ApiError && error.code === "already_checked") {
          await onChecked().catch(() => {});
        }
        throw error;
      }),
    act,
    takeIn,
    /** Ends the lesser help in this piece of work (M6.7). */
    showEverything: () => {
      if (!everything.isPending) everything.mutate();
    },
    everything: {
      isPending: everything.isPending,
      error: everything.error,
      /** It worked, and the check on the page is still the one it was pressed for. */
      isShown: everything.isSuccess && everything.data.checkId === newest.data?.checkId,
    },
    /** Whether the page doesn't know yet if there is a check. */
    isReading: newest.isLoading,
    /** After the dialog closed. */
    onSubmitted: () => onChecked().catch(() => {}),
    /** Nobody has checked this work yet, so the junior can look at it first (M5.8). */
    isFirst,
    isLocked: isLocked(work.state),
    /** Not checked since the last change. */
    isDraft: work.state === "draft",
  };
}
