/**
 * Asks before a page is left while a form has changes that aren't saved. Closing or reloading
 * the browser tab can't wait for an answer, so there the browser asks.
 */
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { guardLeaving } from "@/leaving";

export function useUnsavedChanges() {
  const { t } = useTranslation();
  const changed = useRef(false);
  const [asking, setAsking] = useState<{ answer: (leave: boolean) => void }>();

  /** True at once when nothing would be lost. */
  const mayLeave = useCallback(async () => {
    if (!changed.current) return true;
    const leave = await new Promise<boolean>((answer) => setAsking({ answer }));
    setAsking(undefined);
    // Signing out asks first and then leaves the page, which shouldn't ask again.
    if (leave) changed.current = false;
    return leave;
  }, []);
  useBlocker({
    shouldBlockFn: async () => !(await mayLeave()),
    enableBeforeUnload: () => changed.current,
  });
  useEffect(() => guardLeaving(mayLeave), [mayLeave]);

  const mark = useCallback((unsaved: boolean) => {
    changed.current = unsaved;
  }, []);
  const dialog = (
    <Dialog open={asking !== undefined} onOpenChange={(open) => open || asking?.answer(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-snug">{t("work.leave.title")}</DialogTitle>
          <DialogDescription>{t("work.leave.about")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => asking?.answer(true)}>
            {t("work.leave.leave")}
          </Button>
          <Button onClick={() => asking?.answer(false)}>{t("work.leave.stay")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { mark, mayLeave, dialog };
}
