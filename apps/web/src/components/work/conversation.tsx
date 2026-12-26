/**
 * One conversation with the mentor: about one rule, at all its places (M5.6). Folded it is one
 * line. It never says what the rule is; the API leaves that out until the worked example.
 */
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/error-text";
import { cn } from "@/lib/utils";
import { hintButton, outcomeOf, type Thread } from "./conversations";
import { StandardText } from "./standard-text";
import type { Check, CheckView } from "./use-check";
import { useKeptText } from "./use-kept-text";
import { WhereTextGoes } from "./where-text-goes";

const actions = api.threads[":id"];
const STEPS = ["flag", "question", "section", "example"] as const;

type Props = {
  thread: Thread;
  number: number;
  /** Where the problem is, never what it is. */
  name: string;
  isUnfolded: boolean;
  /** The newest check still finds it. */
  isFound: boolean;
  /** It was found, and then the junior changed that place. */
  isChanged: boolean;
  /** Not only that place: the whole work was replaced. */
  isReplaced?: boolean | undefined;
  /** Where it is in the new version, if a line was added or removed above it. */
  movedTo?: string | undefined;
  check: Check;
  /** Folds or unfolds it. */
  onToggle: () => void;
  /** The junior did something in it, so it stays unfolded. */
  onAct: () => void;
  /** Missing when the place isn't marked any more. */
  onGoTo?: (() => void) | undefined;
};

export function Conversation(props: Props) {
  const { thread, number, name, isUnfolded, isFound, isChanged, check, onToggle, onGoTo } = props;
  const { t } = useTranslation();
  const { id, state, level, nextLevel } = thread;
  const param = { id };
  const box = useRef<HTMLLIElement>(null);
  const whereId = useId();
  const [isDisputing, setDisputing] = useState(false);
  const [reply, setReply] = useKeptText(`groundwork:reply:${id}`);

  const act = (request: () => Promise<CheckView>) => {
    props.onAct();
    return check.act(request);
  };
  const step = useMutation({ mutationFn: act });
  const send = useMutation({
    mutationFn: (text: string) =>
      act(() => answer(actions.messages.$post({ param, json: { text } }))),
    onSuccess: () => setReply(""),
  });
  const take = (request: () => Promise<CheckView>) => {
    if (step.isPending) return;
    send.reset();
    step.mutate(request);
  };
  const goTo = (level: 1 | 2 | 3) =>
    take(() => answer(actions.level.$put({ param, json: { level } })));
  const say = (event: FormEvent) => {
    event.preventDefault();
    if (send.isPending || !reply.trim()) return;
    step.reset();
    send.mutate(reply.trim());
  };

  // What had the focus can be gone after an action. Then the newest words get it, or the
  // heading if it folded. Someone who is typing has the focus somewhere, and keeps it.
  const isBusy = step.isPending || send.isPending;
  const wasBusy = useRef(false);
  useEffect(() => {
    const isOver = wasBusy.current && !isBusy;
    wasBusy.current = isBusy;
    if (!isOver || (document.activeElement && document.activeElement !== document.body)) return;
    const said = box.current?.querySelectorAll<HTMLElement>("[data-message]");
    ([...(said ?? [])].at(-1) ?? box.current?.querySelector("button"))?.focus();
  }, [isBusy]);

  const error = step.error ?? send.error;
  const isOpen = state === "open";
  const isClosed = state === "closed";
  const { dispute } = thread;
  const isDecided = dispute === "upheld" || dispute === "rejected";
  const tag =
    dispute === "open"
      ? "admin"
      : dispute === "upheld"
        ? "upheld"
        : isClosed
          ? outcomeOf(thread, isFound)
          : dispute === "rejected"
            ? "rejected"
            : thread.kind === "question"
              ? "unsure"
              : undefined;
  const isReadAgain = isOpen && thread.pending && check.view?.status === "running";
  const always = (isUnfolded || !isClosed) && (level < 3 || !thread.dispute) && !isDisputing;
  const flag = thread.messages[0]?.text;

  return (
    <li
      ref={box}
      data-thread={id}
      className={cn(
        "grid scroll-mt-14 gap-2 border-t px-4 py-3 first:border-t-0",
        isClosed && "text-muted-foreground",
      )}
    >
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 grow">
          <button
            type="button"
            aria-expanded={isUnfolded}
            className="flex w-full cursor-pointer items-start gap-2 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={onToggle}
          >
            <span className="shrink-0 rounded-full border px-1.5 text-xs leading-5">{number}</span>
            <span
              className={cn("min-w-0 wrap-anywhere", isUnfolded ? "font-medium" : "line-clamp-1")}
            >
              {name}
            </span>
          </button>
        </h3>
        {tag && (
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 text-xs leading-5",
              tag === "unsure" && "border-dashed border-sky-700",
            )}
          >
            {t(`work.mentor.tags.${tag}`)}
          </span>
        )}
      </div>

      {!isUnfolded && isOpen && !isChanged && flag && (
        <p className="line-clamp-1 text-muted-foreground">{flag}</p>
      )}
      {props.movedTo && (isOpen || isUnfolded) && (
        <p>{t("work.mentor.moved", { cells: props.movedTo })}</p>
      )}
      {/* The mentor says it too. The junior asked, so the answer isn't hidden by folding it. */}
      {isDecided && !isUnfolded && (
        <p className="text-foreground">{t(`work.mentor.decided.${dispute}`)}</p>
      )}
      {isUnfolded && (
        <>
          {state !== "disputed" && state !== "waiting" && <Steps level={level} />}
          {state === "waiting" && <p className="text-muted-foreground">{t("work.mentor.waits")}</p>}
          <Messages thread={thread} />
          {onGoTo && (
            <LinkButton className="justify-self-start" onClick={onGoTo}>
              {t("work.mentor.goTo")}
            </LinkButton>
          )}
        </>
      )}
      {isChanged && (isOpen || isUnfolded) && (
        <p>{t(props.isReplaced ? "work.mentor.replaced" : "work.mentor.changed")}</p>
      )}
      {isUnfolded && tag === "shown" && !isChanged && !check.isLocked && (
        <p>{t("work.mentor.yourTurn")}</p>
      )}
      {isReadAgain && <p className="text-muted-foreground">{t("work.mentor.again")}</p>}

      {isUnfolded && isOpen && (
        <form onSubmit={say} className="flex gap-2">
          <Input
            aria-describedby={whereId}
            aria-label={t("work.mentor.reply")}
            placeholder={t("work.mentor.replyShort")}
            autoComplete="off"
            className="h-8"
            readOnly={send.isPending}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="aria-disabled:opacity-50"
            aria-disabled={send.isPending || !reply.trim()}
          >
            {t("work.mentor.send")}
          </Button>
        </form>
      )}
      {isUnfolded && isOpen && <WhereTextGoes what="mentor" id={whereId} className="text-xs" />}
      {/* Always there, so that screen readers read out what appears in it. */}
      <p role="status" className="text-muted-foreground empty:hidden">
        {send.isPending && t("work.mentor.typing")}
      </p>
      {isUnfolded && nextLevel && !isDisputing && (
        <div className="grid gap-2">
          {thread.exampleFirst && (
            <p className="text-muted-foreground">{t("work.mentor.firstTime.about")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {thread.exampleFirst ? (
              <>
                <StepButton isBusy={step.isPending} onClick={() => goTo(nextLevel)}>
                  {t("work.mentor.firstTime.think")}
                </StepButton>
                <StepButton isBusy={step.isPending} onClick={() => goTo(3)}>
                  {t("work.mentor.firstTime.example")}
                </StepButton>
              </>
            ) : (
              <StepButton isBusy={step.isPending} onClick={() => goTo(nextLevel)}>
                {t(hintButton(level, nextLevel, "work.mentor.example"))}
              </StepButton>
            )}
            {isOpen && thread.kind === "question" && (
              <StepButton
                isBusy={step.isPending}
                onClick={() => take(() => answer(actions["fine-as-it-is"].$post({ param })))}
              >
                {t("work.mentor.fine")}
              </StepButton>
            )}
          </div>
        </div>
      )}

      {always && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-dotted pt-2">
          {level < 3 && (
            <LinkButton
              onClick={() => take(() => answer(actions["short-on-time"].$post({ param })))}
            >
              {t("work.mentor.shortOnTime")}
            </LinkButton>
          )}
          {!thread.dispute && (
            <LinkButton onClick={() => setDisputing(true)}>{t("work.mentor.wrong")}</LinkButton>
          )}
        </div>
      )}
      {isDisputing && !thread.dispute && (
        <DisputeForm
          threadId={id}
          isPending={step.isPending}
          onCancel={() => {
            setDisputing(false);
            box.current?.querySelector("button")?.focus();
          }}
          onSend={(reason) =>
            take(() =>
              answer(actions.dispute.$post({ param, json: reason ? { reason } : {} })).then(
                (view) => {
                  setDisputing(false);
                  return view;
                },
              ),
            )
          }
        />
      )}
      {error && !isBusy && (
        <p role="alert" className="text-destructive">
          {errorText(t, error)}
        </p>
      )}
    </li>
  );
}

type StepButtonProps = { isBusy: boolean; onClick: () => void; children: ReactNode };
/** All ways to go on look the same, so none seems to be the better one. */
const StepButton = ({ isBusy, onClick, children }: StepButtonProps) => (
  <Button
    variant="outline"
    size="sm"
    className="text-foreground aria-disabled:opacity-50"
    aria-disabled={isBusy}
    onClick={onClick}
  >
    {children}
  </Button>
);

type LinkButtonProps = { onClick: () => void; className?: string; children: ReactNode };
/** Quiet, but always there. */
const LinkButton = ({ onClick, className, children }: LinkButtonProps) => (
  <button
    type="button"
    className={cn(
      "cursor-pointer rounded-sm text-left text-xs text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
      className,
    )}
    onClick={onClick}
  >
    {children}
  </button>
);

export function Steps({ level }: { level: Thread["level"] }) {
  const { t } = useTranslation();
  return (
    <ol
      aria-label={t("work.mentor.steps.label")}
      className="flex flex-wrap gap-x-1 text-xs text-muted-foreground"
    >
      {STEPS.map((name, i) => (
        <li
          key={name}
          {...(i === level ? { "aria-current": "step" } : {})}
          className={cn(
            "not-last:after:content-['_·']",
            i === level && "font-medium text-foreground",
          )}
        >
          {t(`work.mentor.steps.${name}`)}
        </li>
      ))}
    </ol>
  );
}

function Messages({ thread }: { thread: Thread }) {
  const { t } = useTranslation();
  const { messages, section, rule, level } = thread;
  // Below the message that points to it. Someone short on time never got that message.
  const pointer = messages.findIndex((one) => one.author === "mentor" && one.level === 2);
  const standard = section && <Section {...section} isOpen={level === 2} />;
  if (messages.length === 0) return null;
  return (
    <div className="grid gap-2 text-foreground">
      {messages.map(({ id, author, source, text }, i) => (
        <div key={id} className="contents">
          <div
            data-message={author}
            tabIndex={-1}
            className={cn(
              "scroll-my-20 rounded-md px-3 py-2 whitespace-pre-line outline-none wrap-anywhere",
              author === "mentor" ? "bg-muted" : "ml-6 border",
            )}
          >
            {author === "junior" ? (
              <span className="block text-xs text-muted-foreground">{t("work.mentor.you")}</span>
            ) : source === "generated" ? (
              <span className="block text-xs text-muted-foreground">{t("work.mentor.byAi")}</span>
            ) : (
              <span className="sr-only">{t("work.mentor.title")}: </span>
            )}
            {text}
          </div>
          {i === pointer && standard}
        </div>
      ))}
      {pointer < 0 && standard}
      {rule && (
        <div className="grid gap-1 rounded-md border px-3 py-2">
          <p className="font-medium">{t("work.mentor.rule", { title: rule.title })}</p>
          <p>{rule.statement}</p>
        </div>
      )}
    </div>
  );
}

const sectionQuery = (document: string, section: string) =>
  queryOptions({
    queryKey: ["playbook-section", document, section],
    queryFn: () =>
      answer(api.playbook.sections[":document"][":section"].$get({ param: { document, section } })),
    staleTime: 5 * 60_000,
  });

type SectionProps = { document: string; section: string; isOpen: boolean };

/** The firm's own text. Below the worked example it is folded: that already says it all. */
export function Section({ document, section, isOpen }: SectionProps) {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(sectionQuery(document, section));
  const title = data?.title;
  return (
    <details open={isOpen} className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer font-medium">
        {title
          ? t("work.mentor.section.nameTitle", { section, title })
          : t("work.mentor.section.name", { section })}
      </summary>
      <div className="mt-2 grid gap-2">
        {data ? (
          <>
            <p className="text-xs text-muted-foreground">{data.document.name}</p>
            <StandardText text={data.text} />
          </>
        ) : error ? (
          <>
            <p role="alert" className="text-destructive">
              {errorText(t, error)}
            </p>
            <LinkButton onClick={() => void refetch()}>{t("actions.tryAgain")}</LinkButton>
          </>
        ) : (
          <p className="text-muted-foreground">{t("work.mentor.section.loading")}</p>
        )}
      </div>
    </details>
  );
}

type DisputeProps = {
  threadId: string;
  isPending: boolean;
  onSend: (reason: string) => void;
  onCancel: () => void;
};

function DisputeForm({ threadId, isPending, onSend, onCancel }: DisputeProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [reason, setReason] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // The junior just asked for it.
  useEffect(() => form.current?.querySelector("textarea")?.focus(), []);
  return (
    <form
      ref={form}
      id={formId}
      data-dispute={threadId}
      className="grid gap-2 border-t border-dotted pt-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(reason.trim());
      }}
    >
      <TextAreaField
        label={t("work.mentor.dispute.reason")}
        hint={t("work.mentor.dispute.about")}
        readOnly={isPending}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="aria-disabled:opacity-50"
          aria-disabled={isPending}
        >
          {t("work.mentor.dispute.send")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("actions.cancel")}
        </Button>
      </div>
    </form>
  );
}
