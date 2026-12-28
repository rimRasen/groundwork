import type { SheetSettings } from "@groundwork/core";
import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";

const wordsApi = api.admin["sheet-words"];
type Answer = InferResponseType<typeof wordsApi.$get, 200>;
export type StoredWords = SheetSettings & Pick<Answer, "changedAt" | "changedBy">;
export const wordsQuery = queryOptions({
  queryKey: ["sheet-words"],
  queryFn: (): Promise<StoredWords> => answer(wordsApi.$get()),
});
type Json = Parameters<typeof wordsApi.$put>[0]["json"];
export const saveWords = (json: Json) => answer(wordsApi.$put({ json }));
