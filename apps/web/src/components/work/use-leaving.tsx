/**
 * Leaving the composer: unsaved text is saved first. If that doesn't work, the junior decides.
 * Closing or reloading the browser tab can't wait, so there the browser asks.
 */
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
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
import type { Autosave } from "./autosave";

/** Longer than a save normally takes. Then it is better to ask than to seem stuck. */
const PATIENCE_MS = 4_000;

/** Answers the dialog, for the page to show. */
export function useLeaving(autosave: Autosave) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<{ answer: (leave: boolean) => void }>();

  const mayLeave = useCallback(
    async (to?: string) => {
      if (autosave.isSafe()) return true;
      let patience: ReturnType<typeof setTimeout> | undefined;
      const tooLong = new Promise<false>((resolve) => {
        patience = setTimeout(() => resolve(false), PATIENCE_MS);
      });
      const saved = await Promise.race([autosave.saveNow(), tooLong]);
      clearTimeout(patience);
      if (saved) return true;
      // Signing in leads back here, and the text is waiting in this tab.
      const { status, kept } = autosave.read();
      if (to === "/login" && status === "signed_out" && kept) return true;
      const leave = await new Promise<boolean>((answer) => setAsking({ answer }));
      setAsking(undefined);
      if (leave) autosave.leave();
      return leave;
    },
    [autosave],
  );
  useBlocker({
    shouldBlockFn: async ({ next }) => !(await mayLeave(next.pathname)),
    enableBeforeUnload: () => !autosave.isSafe(),
  });
  useEffect(() => guardLeaving(mayLeave), [mayLeave]);

  return (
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
}
