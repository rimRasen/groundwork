/** The AI drafts to review, and a junior's reviews of them, as the pages read them (M15.2). */
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type { TFunction } from "i18next";
import { answer, api } from "@/api";
import type { AnyWork } from "../marking/places";

export type Exercise = InferResponseType<(typeof api.exercises)[":id"]["$get"], 200>;
export type Review = NonNullable<Exercise["review"]>;
export type Result = NonNullable<Review["result"]>;
export type Problem = Result["problems"][number];
export type Decision = Result["decision"];

export const exercisesQuery = queryOptions({
  queryKey: ["exercises"],
  queryFn: async () => (await answer(api.exercises.$get())).drafts,
});

/** The junior's numbers about their reviews (M15.3). Theirs alone. */
export const judgmentQuery = queryOptions({
  queryKey: ["judgment"],
  queryFn: () => answer(api.me.judgment.$get()),
});

export const exerciseQuery = (id: string) =>
  queryOptions({
    queryKey: ["exercise", id],
    queryFn: () => answer(api.exercises[":id"].$get({ param: { id } })),
    refetchOnWindowFocus: false,
  });

/** The text a mark points into, with its kind. */
export const workOf = ({ work }: Exercise): AnyWork => work;
export const titleOf = ({ work }: Exercise) =>
  work.type === "email" ? work.content.subject : work.content.header.title;
/**
 * Several drafts have the same title. The number comes from the draft's id (XW07), so it stays
 * the same when others come and go, and it says nothing about what is in the draft.
 */
export const nameOfExercise = (
  t: TFunction,
  { id, type, title }: { id: string; type: "email" | "workpaper"; title: string },
) =>
  t("exercises.name", {
    kind: t(`work.kinds.${type}`),
    number: Number(id.replace(/\D/g, "")),
    title,
  });

/** Every step of a review answers with the whole review, which then is what the page shows. */
export function useReviewStep(exerciseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: () => Promise<Review>) => request(),
    onSuccess: (review) => {
      queryClient.setQueryData(
        exerciseQuery(exerciseId).queryKey,
        (old) => old && { ...old, review },
      );
      void queryClient.invalidateQueries({ queryKey: exercisesQuery.queryKey });
      void queryClient.invalidateQueries({ queryKey: judgmentQuery.queryKey });
    },
  });
}
export type ReviewStep = ReturnType<typeof useReviewStep>;
