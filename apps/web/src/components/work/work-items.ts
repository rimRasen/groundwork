/** A junior's work items and the firm's engagements, as the pages read them. */
import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import { answer, api } from "@/api";

export type Item = InferResponseType<(typeof api)["work-items"][":id"]["$get"], 200>;
export type EmailItem = Extract<Item, { type: "email" }>;
export type WorkpaperItem = Extract<Item, { type: "workpaper" }>;
export type EmailContent = NonNullable<EmailItem["content"]>;
export type WorkpaperContent = NonNullable<WorkpaperItem["content"]>;
export type ListedItem = InferResponseType<
  (typeof api)["work-items"]["$get"],
  200
>["items"][number];
export type ItemState = Item["state"];
export type Engagement = InferResponseType<typeof api.engagements.$get, 200>["engagements"][number];

/** Neither can be changed any more. */
export const isLocked = (state: ItemState): state is "submitted" | "closed" =>
  state === "submitted" || state === "closed";

export const workItemsQuery = queryOptions({
  queryKey: ["work-items"],
  queryFn: async () => (await answer(api["work-items"].$get())).items,
});

/** Only cleared work has no title at all. */
export const titleOf = (t: TFunction, { title, type }: Pick<ListedItem, "title" | "type">) =>
  title || t(`work.untitled.${title === null ? "cleared" : type}`);

export const readItem = (id: string): Promise<Item> =>
  answer(api["work-items"][":id"].$get({ param: { id } }));

/**
 * Read anew each time the page opens and never again behind its back: a remembered copy could
 * be older than what was typed since. The composer looks for changes itself (autosave.ts).
 */
export const workItemQuery = (id: string) =>
  queryOptions({
    queryKey: ["work-item", id],
    queryFn: () => readItem(id),
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const engagementsQuery = queryOptions({
  queryKey: ["engagements"],
  queryFn: async () => (await answer(api.engagements.$get())).engagements,
  staleTime: 5 * 60_000,
});
