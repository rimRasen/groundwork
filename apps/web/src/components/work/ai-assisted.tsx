/** The junior's own note that another AI tool helped. Nobody else sees it (D-013). */
import { type ComponentProps, useId } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";

export function AiAssisted(props: Omit<ComponentProps<"input">, "type" | "id">) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0" {...props} />
      <Label htmlFor={id} className="leading-snug font-normal">
        {t("work.aiAssisted")}
      </Label>
    </div>
  );
}
