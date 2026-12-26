/**
 * Deletes a draft that was started by mistake. Shown only while nobody has checked it: after
 * that its result counts, and the API refuses.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { workItemsQuery } from "./work-items";

type Props = {
  id: string;
  kind: "email" | "workpaper";
  name: string;
  /** Drops what this tab still keeps of it, so that nothing asks about unsaved text. */
  onDeleted: () => void;
};

export function DeleteDraft({ id, kind, name, onDeleted }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  async function send() {
    try {
      await answer(api["work-items"][":id"].$delete({ param: { id } }));
    } catch (error) {
      // Deleted in another tab, which is what was asked for.
      if (!(error instanceof ApiError && error.code === "work_item_not_found")) throw error;
    }
    onDeleted();
    // The list must not show it for a moment while it is read again.
    queryClient.setQueryData(workItemsQuery.queryKey, (items) =>
      items?.filter((item) => item.id !== id),
    );
    void queryClient.invalidateQueries({ queryKey: workItemsQuery.queryKey });
    return id;
  }
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="sm" className="w-fit text-muted-foreground">
          {t("work.delete.open")}
        </Button>
      }
      title={t("work.delete.title")}
      description={t(`work.delete.about.${kind}`, { name })}
      submit={t("work.delete.open")}
      destructive
      send={send}
      onDone={() => void navigate({ to: "/work" })}
    >
      {null}
    </FormDialog>
  );
}
