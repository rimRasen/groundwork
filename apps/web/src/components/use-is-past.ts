import { useEffect, useState } from "react";

/** Whether this moment is over. The page changes by itself when it comes. */
export function useIsPast(moment: Date) {
  const at = moment.getTime();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!(at > now)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [at, now]);
  return at <= now;
}
