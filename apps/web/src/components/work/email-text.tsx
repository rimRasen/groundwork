/** An email to read, not to change: a submitted one, or another version of a draft. */
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MarkedReading } from "./marked-text";
import type { Mark } from "./marks";
import { type EmailContent, engagementsQuery } from "./work-items";

type Props = {
  content: EmailContent;
  /** Where the check of this text found something. */
  marks?: Mark[];
  onChoose?: (findingIds: string[]) => void;
  /** Shows the text of a field in another way than with these marks. */
  field?: (name: Mark["field"], text: string) => ReactNode;
};

export function EmailText({ content, marks = [], onChoose, field }: Props) {
  const { t } = useTranslation();
  const show =
    field ??
    ((name: Mark["field"], text: string) => (
      <MarkedReading field={name} marks={marks} onChoose={onChoose} text={text} />
    ));
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const { to, subject, body, attachments } = content;
  const name = to.name.trim() || t("work.email.noName");
  const recipient =
    to.type === "internal"
      ? t("work.email.sentToColleague", { name })
      : t("work.email.sentToClient", {
          name,
          client: engagements.find(({ client }) => client === to.client)?.clientName ?? to.client,
        });
  const parts = [
    [t("work.email.to"), recipient],
    [t("work.email.subject"), show("subject", subject || t("work.untitled.email"))],
    [
      t("work.email.attachmentsShort"),
      show("attachments", attachments.join(", ") || t("work.email.noAttachments")),
    ],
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
      <div className="border-t pt-3 whitespace-pre-wrap">{show("body", body)}</div>
    </div>
  );
}
