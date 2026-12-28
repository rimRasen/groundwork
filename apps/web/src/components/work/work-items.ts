/** A junior's work items and the firm's engagements, as the pages read them. */
import type { SheetLayout, WorkpaperContent as StoredSheet } from "@groundwork/core";
import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import { answer, api } from "@/api";

export type Item = InferResponseType<(typeof api)["work-items"][":id"]["$get"], 200>;
export type EmailItem = Extract<Item, { type: "email" }>;
export type WorkpaperItem = Extract<Item, { type: "workpaper" }>;
export type EmailContent = NonNullable<EmailItem["content"]>;
/**
 * A sheet as pages draw it, in our template or, with a layout, in any other (M17.6). People
 * besides the junior get the layout without the answers and the cells that nobody could place.
 */
export type WorkpaperContent = Omit<StoredSheet, "layout"> & {
  layout?:
    | (Omit<SheetLayout, "answers" | "unused"> & Partial<Pick<SheetLayout, "answers" | "unused">>)
    | undefined;
};
export type ListedItem = InferResponseType<
  (typeof api)["work-items"]["$get"],
  200
>["items"][number];
export type ItemState = Item["state"];
export type Engagement = InferResponseType<typeof api.engagements.$get, 200>["engagements"][number];

export type AnyWork =
  | { type: "email"; content: EmailContent }
  | { type: "workpaper"; content: WorkpaperContent };

/** The work in an answer of the API, which has a sheet that isn't in our template under another
 * name (M17.5). Undefined once the text is gone. */
export function workOf(
  answered:
    | { type: "email"; content: EmailContent | null }
    | { type: "workpaper"; content: WorkpaperContent | null; sheet?: WorkpaperContent | undefined },
): AnyWork | undefined {
  if (answered.type === "email") {
    const { type, content } = answered;
    return content ? { type, content } : undefined;
  }
  const { type, content, sheet } = answered;
  const drawn = content ?? sheet;
  return drawn ? { type, content: drawn } : undefined;
}

/** A workpaper as everybody but the junior gets it: the API leaves the same out for them. */
export function forOthers({ layout, ...content }: WorkpaperContent): WorkpaperContent {
  if (!layout) return content;
  const { answers: _answers, unused: _unused, ...shown } = layout;
  return { ...content, layout: shown };
}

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
