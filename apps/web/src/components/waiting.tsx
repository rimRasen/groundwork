/**
 * One quiet line about what waits for this person, on the page they open first (M9.3). It says
 * who asked or answered, never what about a piece of work. Without news it isn't there, and
 * when it can't be read the page works without it.
 */
import { queryOptions, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { InferResponseType } from "hono/client";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";

export type Waiting = InferResponseType<typeof api.me.waiting.$get, 200>["waiting"][number];

const waitingQuery = queryOptions({
  queryKey: ["waiting"],
  queryFn: async () => (await answer(api.me.waiting.$get())).waiting,
  // Nothing old is shown for a moment after the person did what it asked for.
  gcTime: 0,
  retry: false,
});

export function WaitingForYou() {
  const { t } = useTranslation();
  const { data = [] } = useQuery(waitingQuery);
  if (data.length === 0) return null;
  const title = t("waiting.title");
  return (
    <section aria-label={title} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <span className="text-muted-foreground">{title}</span>
      {data.map((one) => (
        <WaitingLink key={one.kind} one={one} />
      ))}
    </section>
  );
}

function WaitingLink({ one }: { one: Waiting }) {
  const { t } = useTranslation();
  const { kind, count } = one;
  const name = "junior" in one ? one.junior.name : "";
  const look = { className: "underline underline-offset-4" };
  const text = t(`waiting.${kind}`, { count, name });
  switch (kind) {
    case "question": {
      const { junior, month } = one;
      return (
        <Link to="/team/$id" params={{ id: junior.id }} search={{ month }} {...look}>
          {text}
        </Link>
      );
    }
    case "question_answered":
      return (
        <Link to="/manager-view" search={{ month: one.month }} {...look}>
          {text}
        </Link>
      );
    case "dispute_answered":
      return (
        <Link to="/work/$id" params={{ id: one.workItemId }} {...look}>
          {text}
        </Link>
      );
    default:
      return count > 1 ? (
        <Link to="/reports" {...look}>
          {text}
        </Link>
      ) : (
        <Link to="/reports/$id" params={{ id: one.reportId }} {...look}>
          {text}
        </Link>
      );
  }
}
