/** What a manager sees of their team and of a junior, and what the junior shares with them. */
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";
import type { EmailContent, WorkpaperContent } from "@/components/work/work-items";

export type ManagerView = InferResponseType<(typeof api.me)["manager-view"]["$get"], 200>;
export type TeamOverview = InferResponseType<typeof api.team.overview.$get, 200>;
export type HardRules = InferResponseType<(typeof api.playbook)["hard-for-everyone"]["$get"], 200>;
export type SharedExample = { id: string; title: string | null; note: string } & (
  | { type: "email"; content: EmailContent }
  | { type: "workpaper"; content: WorkpaperContent }
);
/** All that is shared. The API has the workpapers that aren't in our template in a list of their
 * own (M17.5). */
export const sharedIn = ({
  sharedExamples,
  sharedSheets = [],
}: Pick<ManagerView, "sharedExamples" | "sharedSheets">): SharedExample[] => [
  ...sharedExamples,
  ...sharedSheets.map(({ sheet, ...example }) => ({ ...example, content: sheet })),
];
/** Before it is shared it has no id. Each kind of work keeps its own content. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type NewExample = WithoutId<SharedExample>;

const query = (month?: string) => ({ query: month === undefined ? {} : { month } });

export const juniorsQuery = queryOptions({
  queryKey: ["team", "juniors"],
  queryFn: async () => (await answer(api.team.juniors.$get())).juniors,
});

/** For a manager: a month of all their juniors. */
export const teamQuery = (month?: string) =>
  queryOptions({
    queryKey: ["team", "overview", month],
    queryFn: (): Promise<TeamOverview> => answer(api.team.overview.$get(query(month))),
  });

/** The rules that were hard for everyone in the firm, up to the end of a month. No names. */
export const hardRulesQuery = (month: string) =>
  queryOptions({
    queryKey: ["hard-for-everyone", month],
    queryFn: (): Promise<HardRules> => answer(api.playbook["hard-for-everyone"].$get(query(month))),
  });

/** For a manager, about one of their juniors. */
export const juniorQuery = (id: string, month?: string) =>
  queryOptions({
    queryKey: ["team", "junior", id, month],
    queryFn: (): Promise<ManagerView> =>
      answer(api.team.juniors[":id"].$get({ param: { id }, ...query(month) })),
    // The junior sees each opening (M7.7). A computer that is back online isn't one.
    refetchOnReconnect: false,
  });

/** For a new report: the months it can cover. It doesn't open the junior's page. */
export const reportMonthsQuery = (id: string) =>
  queryOptions({
    queryKey: ["team", "report-months", id],
    queryFn: () => answer(api.team.juniors[":id"].months.$get({ param: { id } })),
  });

/** For the junior, about themselves: the same answer. */
export const myManagerViewQuery = (month?: string) =>
  queryOptions({
    queryKey: ["manager-view", month],
    queryFn: (): Promise<ManagerView> => answer(api.me["manager-view"].$get(query(month))),
  });

/** The junior's own list, with the work each one belongs to. */
export const mySharedQuery = queryOptions({
  queryKey: ["shared-examples"],
  queryFn: async () => (await answer(api.me["shared-examples"].$get())).examples,
});

/** After sharing or stopping. */
export const readSharedAgain = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: mySharedQuery.queryKey }),
    queryClient.invalidateQueries({ queryKey: ["manager-view"] }),
  ]);

export type MonthSearch = { month?: string | undefined };

/** For `validateSearch`: something that can't be a month is as good as none. */
export const monthSearch = ({ month }: Record<string, unknown>): MonthSearch =>
  typeof month === "string" && /^2\d{3}-(0[1-9]|1[0-2])$/.test(month)
    ? { month }
    : { month: undefined };
