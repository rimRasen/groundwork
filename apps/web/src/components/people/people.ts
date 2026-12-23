/** The people of the firm, as the admin's page reads them. */
import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";

export type ListedPerson = InferResponseType<typeof api.admin.users.$get>["users"][number];

export const peopleQuery = queryOptions({
  queryKey: ["people"],
  queryFn: async () => (await answer(api.admin.users.$get())).users,
});
