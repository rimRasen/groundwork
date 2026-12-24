/** One email: the composer while it is a draft, plain text once it is submitted. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { loginSearch, personQuery } from "@/session";
import { AiAssisted } from "./ai-assisted";
import { createAutosave, type Draft } from "./autosave";
import { EmailText } from "./email-text";
import { ItemFrame } from "./item-frame";
import { SaveProblem, troubleOf } from "./save-problem";
import { useCheck } from "./use-check";
import { useLeaving } from "./use-leaving";
import {
  type EmailContent,
  type EmailItem,
  engagementsQuery,
  isLocked,
  readItem,
  workItemQuery,
} from "./work-items";

type Props = { item: EmailItem; content: EmailContent; personId: string };

export function EmailPage({ item, content, personId }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id } = item;
  const [autosave] = useState(() =>
    createAutosave({
      opened: {
        draft: { content, aiAssisted: item.aiAssisted },
        state: item.state,
        updatedAt: item.updatedAt,
      },
      load: async () => {
        const stored = await readItem(id);
        // When it was submitted, for example. A closed one keeps its text until the page closes.
        if (stored.content) queryClient.setQueryData(workItemQuery(id).queryKey, stored);
        // An email without text is closed, and so shows as closed.
        const text = stored.type === "email" && stored.content ? stored.content : content;
        const { aiAssisted, state, updatedAt } = stored;
        return { draft: { content: text, aiAssisted }, state, updatedAt };
      },
      save: (draft, updatedAt) =>
        answer(api["work-items"][":id"].$put({ param: { id }, json: { ...draft, updatedAt } })),
      copyKey: `groundwork:unsaved:${personId}:${id}`,
    }),
  );
  const now = useSyncExternalStore(autosave.subscribe, autosave.read);
  const [tab] = useState(content.subject || t("work.untitled.email"));
  const statusRef = useRef<HTMLSpanElement>(null);
  const leaveDialog = useLeaving(autosave);

  useEffect(() => {
    autosave.start();
    // Coming back: another tab may have changed it. Going away: this may be the last chance.
    const look = () => {
      if (document.visibilityState === "visible" || !autosave.isSafe()) autosave.look();
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      autosave.stop();
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [autosave]);

  async function goToSignIn() {
    // Signed in again in another tab: then there is no need to go.
    if (await autosave.saveNow()) return;
    queryClient.setQueryData(personQuery.queryKey, null);
    const { href } = router.latestLocation;
    await router.navigate({ to: "/login", search: loginSearch(href, true) });
  }

  const check = useCheck({
    item: { ...item, state: now.state },
    prepare: async () => {
      await autosave.settle();
    },
    // Reads the new state.
    onChecked: autosave.settle,
  });

  const trouble = troubleOf(now);
  const locked = isLocked(now.state);
  const status = now.status === "saving" || now.status === "waiting" ? now.status : "saved";
  return (
    <ItemFrame
      title={now.draft.content.subject || t("work.untitled.email")}
      tab={tab}
      item={{ ...item, state: now.state }}
      check={check}
      status={
        (!locked || trouble) && (
          <span
            ref={statusRef}
            tabIndex={-1}
            className={trouble ? "font-medium text-destructive outline-none" : "outline-none"}
          >
            {t(`work.save.status.${trouble ? "failed" : status}`)}
          </span>
        )
      }
    >
      <p role="status" className="text-sm empty:hidden">
        {now.restored && t("work.save.restored")}
        {now.updated && t("work.save.updated")}
      </p>
      <SaveProblem
        autosave={autosave}
        now={now}
        onSignIn={() => void goToSignIn()}
        onChosen={() => statusRef.current?.focus()}
      />
      {locked ? (
        <EmailText content={now.saved.content} />
      ) : (
        <EmailFields
          draft={now.draft}
          readOnly={now.status === "gone"}
          wrong={now.status === "refused" ? (now.error?.fields ?? []) : []}
          onChange={autosave.change}
        />
      )}
      {leaveDialog}
    </ItemFrame>
  );
}

const COLLEAGUE = "internal";
const names = (lines: string) =>
  lines
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

type FieldsProps = {
  draft: Draft;
  readOnly: boolean;
  /** The fields the API refused, by their path. */
  wrong: readonly string[];
  onChange: (draft: Draft) => void;
};

/** There is no `maxLength`: it would silently cut off pasted text. The API names what's too long. */
function EmailFields({ draft, readOnly, wrong, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const { content } = draft;
  const { to } = content;
  const [lines, setLines] = useState(content.attachments.join("\n"));
  // While typing, blank lines and spaces stay. Another version brings its own names.
  const attachments = content.attachments.join("\n");
  const shownLines = names(lines).join("\n") === attachments ? lines : attachments;

  const change = (part: Partial<EmailContent>) =>
    onChange({ ...draft, content: { ...content, ...part } });
  const error = (field: "name" | "client" | "subject" | "body" | "attachments") => {
    const path = `content.${field === "name" || field === "client" ? "to." : ""}${field}`;
    const isWrong = wrong.some((one) => one === path || one.startsWith(`${path}.`));
    return isWrong ? t(`work.email.wrong.${field}`) : undefined;
  };

  const clients = new Map(engagements.map(({ client, clientName }) => [client, clientName]));
  if (to.type === "client" && !clients.has(to.client)) clients.set(to.client, to.client);
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("work.email.to")}
          name="to"
          value={to.type === "client" ? to.client : COLLEAGUE}
          disabled={readOnly}
          error={error("client")}
          onChange={(event) => {
            const client = event.target.value;
            const { name } = to;
            change({
              to:
                client === COLLEAGUE
                  ? { type: "internal", name }
                  : { type: "client", client, name },
            });
          }}
          options={[
            ...[...clients].map(([value, client]) => ({
              value,
              text: t("work.email.toClient", { client }),
            })),
            { value: COLLEAGUE, text: t("work.email.toColleague") },
          ]}
        />
        <TextField
          label={t("work.email.name")}
          autoComplete="off"
          readOnly={readOnly}
          value={to.name}
          error={error("name")}
          onChange={(event) => change({ to: { ...to, name: event.target.value } })}
        />
      </div>
      <TextField
        label={t("work.email.subject")}
        autoComplete="off"
        readOnly={readOnly}
        value={content.subject}
        error={error("subject")}
        onChange={(event) => change({ subject: event.target.value })}
      />
      <TextAreaField
        label={t("work.email.body")}
        className="min-h-72"
        readOnly={readOnly}
        value={content.body}
        error={error("body")}
        onChange={(event) => change({ body: event.target.value })}
      />
      <TextAreaField
        label={t("work.email.attachments")}
        hint={t("work.email.attachmentsAbout")}
        readOnly={readOnly}
        value={shownLines}
        error={error("attachments")}
        onChange={(event) => {
          setLines(event.target.value);
          change({ attachments: names(event.target.value) });
        }}
      />
      <AiAssisted
        checked={draft.aiAssisted}
        disabled={readOnly}
        onChange={(event) => onChange({ ...draft, aiAssisted: event.target.checked })}
      />
    </div>
  );
}
