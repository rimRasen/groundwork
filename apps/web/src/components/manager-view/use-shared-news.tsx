/**
 * After sharing or stopping: reads what is shared again, then says what was done. The button
 * that was pressed is gone by then, so the message gets the focus.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { readSharedAgain } from "./queries";

export function useSharedNews() {
  const queryClient = useQueryClient();
  // An object, so that the same message a second time is news again.
  const [news, setNews] = useState<{ message: string }>();
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news) line.current?.focus();
  }, [news]);
  return {
    onDone: async (message: string) => {
      await readSharedAgain(queryClient);
      setNews({ message });
    },
    news: news && (
      <p ref={line} tabIndex={-1} className="outline-none">
        {news.message}
      </p>
    ),
  };
}
