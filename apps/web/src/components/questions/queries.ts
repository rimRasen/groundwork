/** Questions about a number, and who opened a junior's page or report (M7.7). */
import { infiniteQueryOptions, type QueryClient } from "@tanstack/react-query";
import { answer, api } from "@/api";
import type { ManagerView } from "../manager-view/queries";

export type Question = ManagerView["questions"][number];

/** After asking or answering: every page that shows the question. */
export const readQuestionsAgain = (queryClient: QueryClient) =>
  Promise.all(
    [["manager-view"], ["team", "junior"], ["report"]].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

/** For the junior: who opened the page about them, or this report. A part has ten days. */
export const viewsQuery = (report?: string) =>
  infiniteQueryOptions({
    queryKey: ["views", report],
    queryFn: ({ pageParam }) => {
      const which = report === undefined ? {} : { report };
      const from = pageParam === null ? {} : { before: pageParam };
      return answer(api.me.views.$get({ query: { ...which, ...from } }));
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
