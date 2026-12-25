/** The disputes an admin decides about, as the page reads them (M8.3). */
import { infiniteQueryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";

type Page = InferResponseType<(typeof api.admin.disputes)["$get"], 200>;
export type Dispute = Page["items"][number];

/** Waiting for a decision, decided, or never decided before the text was deleted. */
export const QUEUES = ["open", "decided", "expired"] as const;
export type Queue = (typeof QUEUES)[number];

/** Every query about disputes starts with this. */
export const DISPUTES = ["disputes"];

/** Few at a time: each comes with the whole text it is about. */
const PAGE = "10";

export const disputesQuery = (status: Queue) =>
  infiniteQueryOptions({
    queryKey: [...DISPUTES, status],
    queryFn: ({ pageParam: after }): Promise<Page> =>
      answer(
        api.admin.disputes.$get({ query: { status, limit: PAGE, ...(after ? { after } : {}) } }),
      ),
    initialPageParam: "",
    getNextPageParam: ({ next }) => next,
  });
