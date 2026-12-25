/** Ends a manager's access to one piece of shared work. */
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";

type Props = {
  id: string;
  title: string;
  /** Names the work on the button, where there can be several. */
  named?: boolean;
  onDone: (message: string) => void;
};

export function StopSharing({ id, title, named = false, onDone }: Props) {
  const { t } = useTranslation();
  async function send() {
    try {
      await answer(api.me["shared-examples"][":id"].$delete({ param: { id } }));
    } catch (error) {
      // Stopped in another tab, or its text was deleted. That is what was asked for.
      if (!(error instanceof ApiError && error.code === "example_not_found")) throw error;
    }
    return t("work.share.stopped");
  }
  return (
    <FormDialog
      trigger={
        <Button
          variant="outline"
          size="sm"
          {...(named && { "aria-label": t("work.share.stopNamed", { title }) })}
        >
          {t("work.share.stop")}
        </Button>
      }
      title={t("work.share.stopAsk", { title })}
      description={t("work.share.stopAbout")}
      submit={t("work.share.stop")}
      send={send}
      onDone={onDone}
    >
      {null}
    </FormDialog>
  );
}
