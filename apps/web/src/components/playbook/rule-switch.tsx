/** Switches a rule on or off. It isn't an edit, so it makes no new version. */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import { PLAYBOOK, type RuleNow } from "./rules";

type Props = {
  rule: Pick<RuleNow, "id" | "enabled" | "version">;
  title: string;
  /** In a table: the page around it says what the switch does. */
  compact?: boolean;
};

export function RuleSwitch({ rule, title, compact = false }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: async (enabled: boolean) => {
      const param = { id: rule.id };
      const json = { enabled, version: rule.version };
      await answer(api.admin.playbook.rules[":id"].enabled.$put({ param, json }));
    },
    // Also when it was refused: someone else may have changed the rule.
    onSettled: () => client.invalidateQueries({ queryKey: PLAYBOOK }),
  });
  const on = change.isPending ? change.variables : rule.enabled;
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
          {...(compact
            ? { "aria-label": t("playbook.switch.labelFor", { title }) }
            : { "aria-describedby": `${id}-about` })}
          onChange={(event) => {
            if (!change.isPending) change.mutate(event.target.checked);
          }}
        />
        <Label htmlFor={id}>
          {compact ? t(on ? "playbook.on" : "playbook.off") : t("playbook.switch.label")}
        </Label>
      </div>
      {!compact && (
        <p id={`${id}-about`} className="text-muted-foreground">
          {t(on ? "playbook.switch.onAbout" : "playbook.switch.offAbout")}
        </p>
      )}
      <p role="status" className="sr-only">
        {change.isSuccess &&
          t(rule.enabled ? "playbook.switch.turnedOn" : "playbook.switch.turnedOff", { title })}
      </p>
      {change.error && (
        <p role="alert" className="whitespace-normal text-destructive">
          {errorText(t, change.error)}
        </p>
      )}
    </div>
  );
}
