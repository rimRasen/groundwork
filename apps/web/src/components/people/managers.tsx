/** Who manages a junior: each manager with a button to end it, and one to assign another. */
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { SelectField } from "@/components/select-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";
import type { ListedPerson } from "./people";

type Props = {
  junior: ListedPerson;
  /** Every manager of the firm. */
  managers: readonly ListedPerson[];
  onDone: (message: string) => void;
};

export function Managers({ junior, managers, onDone }: Props) {
  const { t } = useTranslation();
  const assigned = managers.filter((manager) => junior.managerIds.includes(manager.id));
  const others = managers.filter((manager) => !junior.managerIds.includes(manager.id));
  return (
    <div className="flex flex-wrap items-center gap-2 max-lg:justify-end">
      {assigned.length === 0 && (
        <span className="text-muted-foreground">{t("people.managers.nobody")}</span>
      )}
      {assigned.map((manager) => (
        <AssignedManager key={manager.id} junior={junior} manager={manager} onDone={onDone} />
      ))}
      {others.length > 0 && <Assign junior={junior} managers={others} onDone={onDone} />}
    </div>
  );
}

function AssignedManager({
  junior,
  manager,
  onDone,
}: Omit<Props, "managers"> & { manager: ListedPerson }) {
  const { t } = useTranslation();
  const names = { manager: manager.name, junior: junior.name };
  const end = useMutation({
    mutationFn: () =>
      answer(
        api.admin.assignments[":managerId"][":juniorId"].$delete({
          param: { managerId: manager.id, juniorId: junior.id },
        }),
      ),
    onSuccess: () => onDone(t("people.managers.removed", names)),
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge variant="outline">{manager.name}</Badge>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("people.managers.removeFor", names)}
        disabled={end.isPending}
        onClick={() => end.mutate()}
      >
        {t("people.managers.remove")}
      </Button>
      {end.error && (
        <span role="alert" className="text-sm text-destructive">
          {errorText(t, end.error)}
        </span>
      )}
    </span>
  );
}

function Assign({ junior, managers, onDone }: Props) {
  const { t } = useTranslation();
  const send = async (form: FormData) => {
    const managerId = String(form.get("managerId"));
    await answer(api.admin.assignments.$post({ json: { managerId, juniorId: junior.id } }));
    const manager = managers.find(({ id }) => id === managerId)?.name ?? "";
    return t("people.managers.assigned", { manager, junior: junior.name });
  };
  return (
    <FormDialog
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={t("people.managers.assignFor", { name: junior.name })}
        >
          {t("people.managers.assign")}
        </Button>
      }
      title={t("people.managers.title", { name: junior.name })}
      description={t("people.managers.about", { name: junior.name })}
      submit={t("people.managers.assign")}
      send={send}
      onDone={onDone}
    >
      <SelectField
        label={t("roles.manager")}
        name="managerId"
        options={managers.map(({ id, name }) => ({ value: id, text: name }))}
      />
    </FormDialog>
  );
}
