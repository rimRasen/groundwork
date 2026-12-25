/** Problems the checker missed (M8.4), as the junior's page and the admin's queue read them. */
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";
import type { Queue } from "@/components/disputes/queries";
import type { EmailContent, WorkpaperContent } from "@/components/work/work-items";

const queue = api.admin["missed-problems"];
const ofWork = api["work-items"][":id"]["missed-problems"];

type Page = InferResponseType<(typeof queue)["$get"], 200>;
export type Missed = Page["items"][number];
export type Report = InferResponseType<(typeof ofWork)["$get"], 200>["reports"][number];
export type Work =
  | { type: "email"; content: EmailContent }
  | { type: "workpaper"; content: WorkpaperContent };

/** Every query about the queue starts with this. */
export const MISSED = ["missed-problems"];
/** Few at a time: each comes with the whole text it is about. */
const PAGE = "10";

export const missedQuery = (status: Queue) =>
  infiniteQueryOptions({
    queryKey: [...MISSED, status],
    queryFn: ({ pageParam: after }): Promise<Page> =>
      answer(queue.$get({ query: { status, limit: PAGE, ...(after ? { after } : {}) } })),
    initialPageParam: "",
    getNextPageParam: ({ next }) => next,
  });

/** For the junior: what anyone reported about this work. */
export const reportsQuery = (id: string) =>
  queryOptions({
    queryKey: ["reports-about", id],
    queryFn: async () => (await answer(ofWork.$get({ param: { id } }))).reports,
  });
