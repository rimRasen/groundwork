/**
 * Below submitted work: who can read it, and the junior's choice to share it or to stop. It
 * is on the page of the work, so the text they decide about is in front of them.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { FormDialog } from "@/components/form-dialog";
import { LoadError } from "@/components/load-error";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import { mySharedQuery, type NewExample } from "./queries";
import { SharedWork } from "./shared-work";
import { StopSharing } from "./stop-sharing";
import { useSharedNews } from "./use-shared-news";

type Props = {
  workItemId: string;
  /** The work as a manager would get it, without a note yet. */
  work: NewExample;
  /** The sheet has cells that nobody could place, and a manager doesn't get those. */
  isPart?: boolean;
};

export function Sharing({ workItemId, work, isPart }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { data: examples, error, refetch } = useQuery(mySharedQuery);
  const { news, onDone } = useSharedNews();
  const shared = examples?.find((one) => one.workItemId === workItemId);
  return (
    <section aria-labelledby={id} className="grid justify-items-start gap-2 border-t pt-4 text-sm">
      <h2 id={id} className="font-semibold">
        {t("work.share.title")}
      </h2>
      {news}
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {examples && !shared && (
        <>
          <p>{t("work.share.private")}</p>
          <Share
            workItemId={workItemId}
            work={work}
            isPart={isPart}
            onDone={(done) => void onDone(done)}
          />
        </>
      )}
      {shared && (
        <>
          <p>{t("work.share.shared")}</p>
          {shared.note && (
            <p className="wrap-anywhere whitespace-pre-wrap">
              {t("work.share.yourNote", { note: shared.note })}
            </p>
          )}
          <Link to="/manager-view" className="underline underline-offset-4">
            {t("progress.managers.link")}
          </Link>
          <StopSharing
            id={shared.id}
            title={work.title || t(`work.untitled.${work.type}`)}
            onDone={(done) => void onDone(done)}
          />
        </>
      )}
    </section>
  );
}

type ShareProps = Omit<Props, "isPart"> & { isPart: boolean | undefined } & {
  onDone: (message: string) => void;
};

function Share({ workItemId, work, isPart, onDone }: ShareProps) {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  return (
    <FormDialog
      trigger={<Button variant="outline">{t("work.share.open")}</Button>}
      title={t("work.share.ask")}
      description={t("work.share.about")}
      submit={t("work.share.submit")}
      onOpen={() => setNote("")}
      fields={["note"]}
      send={async () => {
        await answer(api.me["shared-examples"].$post({ json: { workItemId, note } }));
        return t("work.share.done");
      }}
      onDone={onDone}
    >
      {(wrong) => (
        <>
          <TextAreaField
            label={t("work.share.note")}
            hint={t("work.share.noteAbout")}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            error={wrong("note") ? t("work.share.noteTooLong") : undefined}
          />
          <div className="grid grid-cols-1 gap-2 text-sm">
            <h3 className="font-medium">{t("work.share.preview")}</h3>
            <p>{t("work.share.shown")}</p>
            <SharedWork example={{ ...work, note }} />
            {isPart && <p>{t("work.share.leftOver")}</p>}
            <p>{t("work.share.notShown")}</p>
            <p>{t("work.share.reports")}</p>
            <p>{t("work.share.ends")}</p>
          </div>
        </>
      )}
    </FormDialog>
  );
}
