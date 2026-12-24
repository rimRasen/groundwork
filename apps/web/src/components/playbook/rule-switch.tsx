/** Switches a rule on or off. It isn't an edit, so it makes no new version. */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import { PLAYBOOK, type RuleNow } from "./rules";

export function RuleSwitch({ rule }: { rule: Pick<RuleNow, "id" | "enabled" | "rule"> }) {
  const { t } = useTranslation();
  const id = useId();
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: async (enabled: boolean) => {
      const param = { id: rule.id };
      await answer(api.admin.playbook.rules[":id"].enabled.$put({ param, json: { enabled } }));
      await client.invalidateQueries({ queryKey: PLAYBOOK });
    },
  });
  const on = change.isPending ? change.variables : rule.enabled;
  const { title } = rule.rule;
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex items-center gap-2">
        {/* Not disabled while it saves, or the keyboard would lose its place. */}
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="size-4 shrink-0"
          checked={on}
          aria-checked={on}
          aria-describedby={`${id}-about`}
          onChange={(event) => {
            if (!change.isPending) change.mutate(event.target.checked);
          }}
        />
        <Label htmlFor={id}>{t("playbook.switch.label")}</Label>
      </div>
      <p id={`${id}-about`} className="text-muted-foreground">
        {t(on ? "playbook.switch.onAbout" : "playbook.switch.offAbout")}
      </p>
      <p role="status" className="sr-only">
        {change.isSuccess &&
          t(rule.enabled ? "playbook.switch.turnedOn" : "playbook.switch.turnedOff", { title })}
      </p>
      {change.error && (
        <p role="alert" className="text-destructive">
          {errorText(t, change.error)}
        </p>
      )}
    </div>
  );
}
