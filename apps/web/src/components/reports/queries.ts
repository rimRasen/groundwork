/** Readiness reports, for the junior and their managers alike. */
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ApiError, answer, api } from "@/api";

export type Report = InferResponseType<(typeof api.reports)[":id"]["$get"], 200>;
type Reports = InferResponseType<typeof api.reports.$get, 200>;
export type Listed = Reports["reports"][number];
export type DeletedDraft = Reports["deletedDrafts"][number];
export type Statement = Report["strengths"][number];
export type Section = Report["comments"][number]["section"];
/** In the order of the report. */
export const SECTIONS = ["skills", "strengths", "needs_support"] as const satisfies Section[];

/**
 * All reports this person can read, or those about one junior, and what is left of deleted
 * drafts. Newest first.
 */
export const reportsQuery = (junior?: string) =>
  queryOptions({
    queryKey: ["reports", junior],
    queryFn: () => answer(api.reports.$get({ query: junior === undefined ? {} : { junior } })),
  });

/** As it is now, without changing what the page shows. */
export const readReport = (id: string): Promise<Report> =>
  answer(api.reports[":id"].$get({ param: { id } }));

export const reportQuery = (id: string) =>
  queryOptions({
    queryKey: ["report", id],
    queryFn: () => readReport(id),
    // The junior sees when a manager opened it (M7.7). A computer back online isn't that.
    refetchOnReconnect: false,
  });

export const readReportAgain = (queryClient: QueryClient, id: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: reportQuery(id).queryKey }),
    queryClient.invalidateQueries({ queryKey: ["reports"] }),
  ]);

/** Unless the junior is done before, a report can become final this long after sharing. */
const WAITING = 7 * 24 * 60 * 60 * 1000;
export const finalFrom = ({ sharedAt }: Report) =>
  new Date(sharedAt ? Date.parse(sharedAt) + WAITING : Number.NaN);

/** Up to when a question without an answer holds the report back. Long over without one. */
export const heldUntil = ({ questions }: Report) =>
  new Date(Math.max(0, ...questions.map(({ holdsUntil }) => Date.parse(holdsUntil ?? "") || 0)));

/** The report isn't any more what the page shows, so that has to be read again. */
const OUTDATED = [
  ...["report_not_a_draft", "report_final", "waiting_for_junior", "report_not_found"],
  "unanswered_question",
];
export const isOutdated = (error: unknown): error is ApiError =>
  error instanceof ApiError && OUTDATED.includes(error.code);
