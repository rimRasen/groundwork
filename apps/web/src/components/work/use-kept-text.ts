/** Text in a small box that isn't sent yet. It survives a reload and signing in again, like
 * the unsaved text of an email (autosave.ts). */
import { useState } from "react";

export function useKeptText(key: string) {
  const [text, setText] = useState(() => {
    try {
      return sessionStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  });
  const change = (next: string) => {
    setText(next);
    try {
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch {
      // Then it is only on the page.
    }
  };
  return [text, change] as const;
}
