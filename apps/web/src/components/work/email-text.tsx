/** An email to read, not to change: a submitted one, or another version of a draft. */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { type EmailContent, engagementsQuery } from "./work-items";

export function EmailText({ content }: { content: EmailContent }) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const { to, subject, body, attachments } = content;
  const place =
    to.type === "internal"
      ? t("work.email.toColleague")
      : t("work.email.toClient", {
          client: engagements.find(({ client }) => client === to.client)?.clientName ?? to.client,
        });
  const parts = [
    [t("work.email.to"), `${to.name.trim() || t("work.email.noName")} (${place})`],
    [t("work.email.subject"), subject || t("work.untitled.email")],
    [t("work.email.attachmentsShort"), attachments.join(", ") || t("work.email.noAttachments")],
  ] as const;
  return (
    <div className="grid gap-3 text-sm wrap-anywhere">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        {parts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="font-medium">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t pt-3 whitespace-pre-wrap">{body}</p>
    </div>
  );
}
