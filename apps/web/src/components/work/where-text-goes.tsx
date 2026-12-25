/**
 * Says that an AI service of another company reads what is sent, beside whatever sends it:
 * before a junior's first check, and where they write to the mentor. Nothing while no text
 * leaves our own computers. Who it is comes from the API, which knows what is configured.
 */
import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const signedIn = getRouteApi("/_signed-in");

type Props = { what: "check" | "mentor"; id?: string; className?: string };

export function WhereTextGoes({ what, id, className }: Props) {
  const { t } = useTranslation();
  const { textGoesTo } = signedIn.useRouteContext().person;
  if (textGoesTo.length === 0) return null;
  return (
    <p id={id} className={cn("text-muted-foreground", className)}>
      {t(`work.sentTo.${what}`, { company: textGoesTo.join(", ") })}
    </p>
  );
}
