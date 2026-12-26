/** The file that is followed for the workpaper on the page, if any (follow-file.ts). */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { type Following, followedFiles, type Hold } from "./follow-file";
import { type ItemState, isLocked } from "./work-items";

type Options = {
  personId: string;
  item: { id: string; state: ItemState; updatedAt: string };
  /** What a new version would disturb right now. */
  hold: () => Hold;
  readAgain: () => Promise<unknown>;
};

const never = () => () => {};

/** `isOn` is false once it ended; the page then still says why. */
export function useFollowing({ personId, item, hold, readAgain }: Options): {
  following: Following | undefined;
  isOn: boolean;
} {
  const key = followedFiles.key(personId, item.id);
  const following = useSyncExternalStore(followedFiles.subscribe, () => followedFiles.get(key));
  const isOn = useSyncExternalStore(
    following?.subscribe ?? never,
    () => following !== undefined && following.read().ended === undefined,
  );
  const { state, updatedAt } = item;
  const latest = useRef({ hold, readAgain });
  useLayoutEffect(() => {
    latest.current = { hold, readAgain };
  });
  // Before looking, so that a change from elsewhere is known first.
  useEffect(() => {
    if (isLocked(state)) following?.end("locked");
    else following?.sees(updatedAt);
  }, [following, state, updatedAt]);
  useEffect(() => {
    const stop = following?.watch({
      hold: () => latest.current.hold(),
      readAgain: () => latest.current.readAgain(),
    });
    return () => {
      stop?.();
      // Said once is enough.
      if (following?.read().ended && followedFiles.get(key) === following) {
        followedFiles.forget(key);
      }
    };
  }, [following, key]);
  return { following, isOn };
}

/** A dialog is open, or someone is typing here. Half a reply that was left for the spreadsheet
 * doesn't count: a new version doesn't touch it. */
export function isInTheMiddle(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  const box = document.activeElement;
  const isBox = box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement;
  return document.hasFocus() && isBox && box.value.trim() !== "";
}
