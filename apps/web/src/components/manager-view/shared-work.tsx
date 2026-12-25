/**
 * One piece of shared work, as a manager reads it: the submitted version and the note. No
 * marks, no findings and no date. The junior sees the same before sharing.
 */
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { EmailText } from "@/components/work/email-text";
import { Sheet } from "@/components/work/sheet";
import type { NewExample } from "./queries";

export function SharedWork({ example }: { example: NewExample }) {
  const { t } = useTranslation();
  const id = useId();
  const { type, title, note } = example;
  return (
    <article
      aria-labelledby={id}
      className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-4 text-sm text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="min-w-0 font-semibold wrap-anywhere">
          {title || t(`work.untitled.${type}`)}
        </h3>
        <Badge variant="outline">{t(`work.kinds.${type}`)}</Badge>
      </div>
      {note.trim() ? (
        <p className="wrap-anywhere whitespace-pre-wrap">
          <span className="text-muted-foreground">{t("managerView.examples.note")}</span>{" "}
          <span>{t("managerView.examples.quote", { note: note.trim() })}</span>
        </p>
      ) : (
        <p className="text-muted-foreground">{t("managerView.examples.noNote")}</p>
      )}
      <details>
        <summary
          aria-describedby={id}
          className="w-fit cursor-pointer underline underline-offset-4"
        >
          {t(`managerView.examples.read.${type}`)}
        </summary>
        <div className="mt-3 min-w-0">
          {example.type === "email" ? (
            <EmailText content={example.content} />
          ) : (
            <Sheet content={example.content} />
          )}
        </div>
      </details>
    </article>
  );
}
