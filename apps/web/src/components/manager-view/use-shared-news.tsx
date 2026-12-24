/** After sharing or stopping: reads what is shared again, then says what was done. */
import { useQueryClient } from "@tanstack/react-query";
import { useNews } from "@/components/use-news";
import { readSharedAgain } from "./queries";

export function useSharedNews() {
  const queryClient = useQueryClient();
  return useNews(() => readSharedAgain(queryClient));
}
