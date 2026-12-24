/** A manager makes a draft for a junior and some finished months (M7.6). */
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { LoadError } from "@/components/load-error";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/ui/button";
import { monthAndYear } from "@/dates";
import { juniorQuery } from "../manager-view/queries";
import { hasEvidence } from "../progress/progress";
import { reportsQuery } from "./queries";

/** As many months as a skill's chart shows. */
const USUAL_MONTHS = 6;

type Props = {
  juniors: readonly { id: string; name: string }[];
  /** The one whose reports are on the page. */
  junior: string | undefined;
};

export function NewReport({ juniors, junior }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<{ id?: string; from?: string; to?: string }>({});
  const [isOpen, setIsOpen] = useState(false);
  const preset = juniors.find(({ id }) => id === (chosen.id ?? junior)) ?? juniors[0];
  const id = preset?.id ?? "";
  const { data, error, refetch } = useQuery({ ...juniorQuery(id), enabled: isOpen && id !== "" });
  const { data: reports } = useQuery({ ...reportsQuery(id), enabled: isOpen && id !== "" });
  if (!preset) return null;

  const { name } = preset;
  const months = data?.months ?? [];
  const from = chosen.from ?? months[Math.min(USUAL_MONTHS, months.length) - 1] ?? "";
  const ends = months.filter((month) => month >= from);
  const to = chosen.to && ends.includes(chosen.to) ? chosen.to : (ends[0] ?? "");
  const same = reports?.filter((report) => report.from === from && report.to === to) ?? [];
  const optionsOf = (some: readonly string[]) =>
    some.map((month) => ({ value: month, text: monthAndYear(month) }));

  return (
    <FormDialog
      trigger={<Button className="w-fit">{t("reports.create.open")}</Button>}
      title={t("reports.create.title")}
      description={t("reports.create.about")}
      submit={t("reports.create.submit")}
      ready={months.length > 0}
      onOpen={() => {
        setChosen({});
        setIsOpen(true);
      }}
      onClose={() => setIsOpen(false)}
      fields={["from", "to"]}
      // Its answer is the report's id: the message is the report itself.
      send={async () => {
        const request = api.team.juniors[":id"].reports.$post({
          param: { id },
          json: { from, to },
        });
        return (await answer(request)).id;
      }}
      onDone={(report) => void navigate({ to: "/reports/$id", params: { id: report } })}
    >
      {(wrong) => {
        const errorAt = (field: string) =>
          wrong(field) ? t("reports.create.wrongMonth") : undefined;
        return (
          <>
            <SelectField
              label={t("reports.create.junior")}
              name="junior"
              value={id}
              onChange={(event) => setChosen({ id: event.target.value })}
              options={juniors.map((one) => ({ value: one.id, text: one.name }))}
            />
            {error && !data && <LoadError error={error} onRetry={() => void refetch()} />}
            {!data && !error && <p className="text-sm">{t("reports.create.loading")}</p>}
            {data && months.length === 0 && (
              <p className="text-sm">{t("reports.create.noMonths", { name })}</p>
            )}
            {data && months.length > 0 && (
              <>
                <div className="flex flex-wrap gap-4">
                  <SelectField
                    label={t("reports.create.from")}
                    name="from"
                    value={from}
                    onChange={(event) => setChosen({ ...chosen, from: event.target.value })}
                    options={optionsOf(months)}
                    error={errorAt("from")}
                  />
                  <SelectField
                    label={t("reports.create.to")}
                    name="to"
                    value={to}
                    onChange={(event) => setChosen({ ...chosen, to: event.target.value })}
                    options={optionsOf(ends)}
                    error={errorAt("to")}
                  />
                </div>
                <div className="grid gap-2 text-sm">
                  {same.length > 0 && (
                    <p className="font-medium">
                      {t(
                        same.some(({ state }) => state === "draft")
                          ? "reports.create.same.draft"
                          : "reports.create.same.other",
                      )}
                    </p>
                  )}
                  {!data.skills.some(hasEvidence) && (
                    <p className="font-medium">{t("reports.create.noNumbers", { name })}</p>
                  )}
                  <p className="font-medium">{t("reports.create.forever")}</p>
                  <p>{t("reports.create.private", { name })}</p>
                  <p>{t("reports.create.live")}</p>
                </div>
              </>
            )}
          </>
        );
      }}
    </FormDialog>
  );
}
