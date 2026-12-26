/** One email: the composer while it is a draft, plain text once it is submitted. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { Sharing } from "@/components/manager-view/sharing";
import { QuickMarking } from "@/components/marking/quick-marking";
import { MissedProblems } from "@/components/missed/missed-problems";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { loginSearch, personQuery } from "@/session";
import { AiAssisted } from "./ai-assisted";
import { createAutosave, type Draft } from "./autosave";
import type { FoundPlace } from "./conversations";
import { EmailText } from "./email-text";
import { ItemFrame } from "./item-frame";
import { goToBox, goToReading, MarkedBox, marksAt, showMark } from "./marked-text";
import { type Mark, wholePlace } from "./marks";
import { SaveProblem, troubleOf } from "./save-problem";
import { useCheck } from "./use-check";
import { useConversations } from "./use-conversations";
import { useLeaving } from "./use-leaving";
import { useLookFirst } from "./use-look-first";
import { useMarks } from "./use-marks";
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

  const locked = isLocked(now.state);
  const text = locked ? now.saved.content : now.draft.content;
  const look = useLookFirst({ type: "email", content: text }, `groundwork:look:${personId}:${id}`);
  const check = useCheck({
    item: { ...item, state: now.state },
    prepare: async () => {
      const { content } = await autosave.settle();
      begin(content);
      const { updatedAt } = autosave.read();
      return { updatedAt, marks: look.marksIn({ type: "email", content }) };
    },
    onAnswer: (checkId) => {
      answered(checkId);
      look.clear();
    },
    // Reads the new state.
    onChecked: autosave.settle,
  });

  const isSaved = now.status === "saved";
  // biome-ignore lint/correctness/useExhaustiveDependencies: only at the moment a save worked
  useEffect(() => {
    if (isSaved) check.forgetError();
  }, [isSaved]);

  const conversations = useConversations(check);
  const {
    marks: all,
    begin,
    answered,
  } = useMarks({
    view: check.view,
    content: text,
    item,
    copyKey: `groundwork:marks:${personId}:${id}`,
  });
  const boxes: Boxes = {
    subject: useRef<HTMLInputElement>(null),
    body: useRef<HTMLTextAreaElement>(null),
    attachments: useRef<HTMLTextAreaElement>(null),
  };
  const marks = conversations.dress(all);
  const goTo = (mark: Mark) =>
    locked ? goToReading(mark) : goToBox(boxes[mark.field].current, mark);
  const places = marks.filter(conversations.isListed).map((mark) => ({
    key: [mark.kind, mark.field, mark.place, mark.span].join(),
    name:
      mark.span && mark.field !== "attachments"
        ? t(`work.check.places.words.${mark.field}`, {
            words: text[mark.field].slice(...mark.span),
          })
        : t(`work.check.places.${mark.place === "words" ? "whole" : mark.place}`),
    unsure: mark.kind === "question",
    goTo: () => {
      conversations.chooseMark([mark.id]);
      goTo(mark);
    },
  }));
  /** From the finding, so it stays the same while the text changes. */
  const nameOf = (findings: FoundPlace[]) => {
    const [first] = findings;
    if (!first) return "";
    const { location, quote } = first;
    const field = location === "email.subject" ? "subject" : "body";
    const place = quote
      ? t(`work.check.places.words.${field}`, { words: quote })
      : t(`work.check.places.${wholePlace(location)}`);
    const count = findings.length - 1;
    return count > 0 ? t("work.mentor.morePlaces", { place, count }) : place;
  };

  const trouble = troubleOf(now);
  const status = now.status === "saving" || now.status === "waiting" ? now.status : "saved";
  return (
    <ItemFrame
      title={now.draft.content.subject || t("work.untitled.email")}
      tab={tab}
      item={{ ...item, state: now.state }}
      coaching={{
        check,
        conversations,
        look,
        places,
        work: {
          nameOf,
          marked: marks,
          goTo: (id) => {
            const mark = marks.find((one) => one.id === id);
            if (mark) goTo(mark);
          },
          show: showMark,
        },
        onDeleted: () => {
          autosave.leave();
          look.clear();
        },
      }}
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
      below={
        <MissedProblems
          workItemId={id}
          work={{ type: "email", content: now.saved.content }}
          check={check}
          isChecked={now.state !== "draft"}
        />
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
        <EmailText content={now.saved.content} marks={marks} onChoose={conversations.chooseMark} />
      ) : check.isFirst && look.isMarking ? (
        <QuickMarking {...look} />
      ) : (
        <EmailFields
          draft={now.draft}
          marks={marks}
          onChoose={conversations.chooseMark}
          boxes={boxes}
          readOnly={now.status === "gone"}
          wrong={now.status === "refused" ? (now.error?.fields ?? []) : []}
          onChange={autosave.change}
        />
      )}
      {locked && item.submittedAt && (
        <Sharing
          workItemId={id}
          work={{
            type: "email",
            title: now.saved.content.subject,
            content: now.saved.content,
            note: "",
          }}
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

type Boxes = {
  subject: RefObject<HTMLInputElement | null>;
  body: RefObject<HTMLTextAreaElement | null>;
  attachments: RefObject<HTMLTextAreaElement | null>;
};
type FieldsProps = {
  draft: Draft;
  marks: Mark[];
  onChoose: (findingIds: string[]) => void;
  boxes: Boxes;
  readOnly: boolean;
  /** The fields the API refused, by their path. */
  wrong: readonly string[];
  onChange: (draft: Draft) => void;
};

/** There is no `maxLength`: it would silently cut off pasted text. The API names what's too long. */
function EmailFields(props: FieldsProps) {
  const { draft, marks, onChoose, boxes, readOnly, wrong, onChange } = props;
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
        ref={boxes.subject}
        className="relative"
        around={(box) => (
          <MarkedBox
            marks={marks}
            field="subject"
            onChoose={onChoose}
            text={content.subject}
            box={boxes.subject}
            isLine
          >
            {box}
          </MarkedBox>
        )}
        autoComplete="off"
        readOnly={readOnly}
        value={content.subject}
        error={error("subject")}
        onChange={(event) => change({ subject: event.target.value })}
        onClick={({ currentTarget }) =>
          onChoose(marksAt("subject", marks, currentTarget.selectionStart))
        }
      />
      <TextAreaField
        label={t("work.email.body")}
        ref={boxes.body}
        className="relative min-h-72"
        around={(box) => (
          <MarkedBox
            marks={marks}
            field="body"
            onChoose={onChoose}
            text={content.body}
            box={boxes.body}
          >
            {box}
          </MarkedBox>
        )}
        readOnly={readOnly}
        value={content.body}
        error={error("body")}
        onChange={(event) => change({ body: event.target.value })}
        onClick={({ currentTarget }) =>
          onChoose(marksAt("body", marks, currentTarget.selectionStart))
        }
      />
      <TextAreaField
        label={t("work.email.attachments")}
        hint={t("work.email.attachmentsAbout")}
        ref={boxes.attachments}
        around={(box) => (
          <MarkedBox marks={marks} field="attachments" onChoose={onChoose} box={boxes.attachments}>
            {box}
          </MarkedBox>
        )}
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
