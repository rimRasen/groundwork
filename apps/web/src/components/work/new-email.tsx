/** Starts an email: chooses the engagement, then opens the empty draft. */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { EngagementField } from "./engagement-field";
import { engagementsQuery } from "./work-items";

export function NewEmail({ onDone }: { onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);

  async function send(form: FormData) {
    const chosen = engagements.find(({ code }) => code === form.get("engagement"));
    if (!chosen) throw new ApiError("invalid_input", ["engagement"]);
    const { id } = await answer(
      api["work-items"].$post({
        json: {
          type: "email",
          engagement: chosen.code,
          content: {
            to: { type: "client", client: chosen.client, name: "" },
            subject: "",
            body: "",
            attachments: [],
          },
        },
      }),
    );
    return id;
  }
  return (
    <FormDialog
      trigger={<Button>{t("work.write")}</Button>}
      title={t("work.write")}
      description={t("work.newEmail.about")}
      submit={t("work.newEmail.submit")}
      ready={engagements.length > 0}
      send={send}
      onDone={onDone}
    >
      <EngagementField />
    </FormDialog>
  );
}
