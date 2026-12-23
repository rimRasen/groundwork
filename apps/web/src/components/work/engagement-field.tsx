/** Chooses the engagement, and with it the client, that new work belongs to. */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/load-error";
import { SelectField } from "@/components/select-field";
import { engagementsQuery } from "./work-items";

export function EngagementField() {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(engagementsQuery);
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p>{t("work.engagements.loading")}</p>;
  if (data.length === 0) return <p>{t("work.engagements.none")}</p>;
  return (
    <SelectField
      label={t("work.engagement")}
      name="engagement"
      options={data.map(({ code, clientName }) => ({
        value: code,
        text: t("work.about", { code, client: clientName }),
      }))}
    />
  );
}
