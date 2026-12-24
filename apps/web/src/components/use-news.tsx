/**
 * After a change: reads again what it changed, then says what was done. The button that was
 * pressed can be gone by then, so the message gets the focus.
 */
import { useEffect, useRef, useState } from "react";

export function useNews(readAgain: () => Promise<unknown>) {
  // An object, so that the same message a second time is news again.
  const [news, setNews] = useState<{ message: string }>();
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news) line.current?.focus();
  }, [news]);
  return {
    onDone: async (message: string) => {
      await readAgain();
      setNews({ message });
    },
    news: news && (
      <p ref={line} tabIndex={-1} className="outline-none">
        {news.message}
      </p>
    ),
  };
}
