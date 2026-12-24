/**
 * Checking and submitting (M4.6). The exact checks answer at once; the model's part follows,
 * so a running check is asked for again until it is done or counts as failed.
 */
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ApiError, answer, api } from "@/api";
import { type ItemState, isLocked } from "./work-items";

const item = api["work-items"][":id"];
export type CheckView = InferResponseType<typeof item.check.$get, 200>;
export type Finding = CheckView["findings"][number];

/** How often a running check is asked for (docs/design/api/work-and-checks.md). */
export const ASK_AGAIN_MS = 2_000;

/** The newest check. Like the work itself, it is never read again behind the page's back. */
const checkQuery = (id: string) =>
  queryOptions({
    queryKey: ["check", id],
    queryFn: () =>
      answer(item.check.$get({ param: { id } })).catch((error) => {
        if (error instanceof ApiError && error.code === "not_checked_yet") return null;
        throw error;
      }),
    refetchInterval: ({ state }) => (state.data?.status === "running" ? ASK_AGAIN_MS : false),
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

type Options = {
  item: { id: string; state: ItemState; revision: number };
  /** Saves what isn't saved, and makes sure that the stored work is the one on the page.
   * Throws if that didn't work: then nothing is checked. */
  prepare: () => Promise<void>;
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

  async function send(action: "check" | "submit") {
    await prepare();
    // An answer that is on its way is about an older check.
    await queryClient.cancelQueries({ queryKey });
    const view: CheckView = await answer(item[action].$post({ param: { id } }));
    onAnswer?.(view.checkId);
    queryClient.setQueryData(queryKey, view);
    return view;
  }
  const press = useMutation({
    mutationFn: () => send("check"),
    // Also after an error: it may have been submitted in another tab.
    onSettled: () => onChecked().catch(() => {}),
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
    check: () => {
      if (!press.isPending) press.mutate();
    },
    submit: () => send("submit"),
    /** After the dialog closed. */
    onSubmitted: () => onChecked().catch(() => {}),
    isLocked: isLocked(work.state),
    /** Not checked since the last change. */
    isDraft: work.state === "draft",
  };
}
