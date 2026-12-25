/** The mentor beside the work: one conversation per problem, one of them unfolded (M5.6). */
import { Fragment, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Conversation } from "./conversation";
import { type FoundPlace, outcomeOf, type Thread } from "./conversations";
import { LessHelp } from "./less-help";
import { LookFirstStep } from "./look-first-step";
import { LookResult } from "./look-result";
import type { Check } from "./use-check";
import { type Conversations, isBeside } from "./use-conversations";
import type { LookFirst } from "./use-look-first";

/** How the panel finds its way in the work. */
export type Work = {
  /** Where these findings are, never what they are about. */
  nameOf: (places: FoundPlace[]) => string;
  /** The marks that still stand, by their finding. */
  marked: { id: string }[];
  /** Puts the focus on the finding's mark. */
  goTo: (findingId: string) => void;
  /** Only brings it into sight. */
  show: (findingId: string) => void;
  /** The whole work was replaced since the check, so nobody knows which places are different. */
  isReplaced?: boolean;
};

/** The junior still has to change the text, or has to check whether the change works. */
const needsChange = (thread: Thread) =>
  thread.state === "open" || (thread.state === "closed" && outcomeOf(thread, true) === "shown");

type Props = { check: Check; conversations: Conversations; look: LookFirst; work: Work };

export function MentorPanel({ check, conversations, look, work }: Props) {
  const { t } = useTranslation();
  const { view } = check;
  const { threads, unfolded, chosenInWork, news, numberOf, placesOf, isFound } = conversations;
  const panel = useRef<HTMLElement>(null);

  // A mark was chosen: its conversation comes into sight. On a phone the panel is below the
  // work, and the page only moves there when nobody could be typing.
  useEffect(() => {
    if (!chosenInWork) return;
    const item = panel.current?.querySelector<HTMLElement>(`[data-thread="${chosenInWork.id}"]`);
    if (!item || !panel.current) return;
    if (isBeside()) panel.current.scrollTop = item.offsetTop - 48;
    else if (check.isLocked) item.scrollIntoView?.({ block: "start" });
  }, [chosenInWork, check.isLocked]);

  // The button that started the first check may be gone: what came out gets the focus.
  const { isFirst } = check;
  const wasFirst = useRef(isFirst);
  useEffect(() => {
    if (wasFirst.current && !isFirst && document.activeElement === document.body) {
      panel.current?.querySelector<HTMLElement>("[data-result]")?.focus();
    }
    wasFirst.current = isFirst;
  }, [isFirst]);

  const nameOf = (id: string) => {
    const places = placesOf(id);
    return places.length > 0
      ? work.nameOf(places)
      : t("work.mentor.name", { number: numberOf(id) });
  };
  const count = (state: string) => threads.filter((thread) => thread.state === state).length;
  const [open, waiting] = [count("open"), count("waiting")];
  const firstWaiting = threads.find((thread) => thread.state === "waiting")?.id;
  const lessHelp = view?.lessHelp ?? [];
  const isNothing =
    view?.status === "done" &&
    !check.isDraft &&
    view.findings.length === 0 &&
    lessHelp.length === 0;

  return (
    <aside
      ref={panel}
      aria-label={t("work.mentor.title")}
      className="relative rounded-lg border text-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"
    >
      <div className="sticky top-0 z-10 flex items-baseline justify-between gap-3 rounded-t-lg border-b bg-background px-4 py-3">
        <h2
          tabIndex={-1}
          {...(!view?.selfReview && { "data-result": true })}
          className="text-base font-semibold outline-none"
        >
          {t("work.mentor.title")}
        </h2>
        {threads.length > 0 && (
          <span className="text-muted-foreground">
            {t("work.mentor.open", { count: open })}
            {waiting > 0 && `, ${t("work.mentor.waiting", { count: waiting })}`}
          </span>
        )}
      </div>
      {/* Always there, so that screen readers read out what the mentor says. */}
      <div aria-live="polite" className="sr-only">
        {news.map(({ threadId, text }) => (
          <p key={`${threadId} ${text}`}>
            {nameOf(threadId)}: {text}
          </p>
        ))}
      </div>
      {view?.status === "running" && <p className="px-4 pt-3">{t("work.mentor.running")}</p>}
      {view?.status === "failed" && <p className="px-4 pt-3">{t("work.mentor.failed")}</p>}
      {view?.selfReview && (
        <LookResult
          review={view.selfReview}
          hasFailed={view.status === "failed"}
          isPart={lessHelp.some(({ step }) => step === 3)}
          nameOf={nameOf}
          onChoose={conversations.choose}
        />
      )}
      <LessHelp check={check} />
      {threads.length === 0 &&
        lessHelp.length === 0 &&
        view?.status !== "running" &&
        view?.status !== "failed" &&
        (isNothing ? (
          <div className="grid gap-1 px-4 py-3">
            <p className="font-medium">{t("work.mentor.nothing")}</p>
            <p className="text-muted-foreground">{t("work.mentor.nothingAbout")}</p>
          </div>
        ) : (
          <p className="px-4 py-3 text-muted-foreground">{t("work.mentor.start")}</p>
        ))}
      {isFirst && <LookFirstStep check={check} look={look} />}
      <ol className="grid">
        {threads.map((thread) => {
          const { id } = thread;
          const mark = work.marked.find((one) => placesOf(id).some((place) => place.id === one.id));
          return (
            <Fragment key={id}>
              {id === firstWaiting && (
                <li className="border-t px-4 py-3">
                  <p className="font-medium">{t("work.mentor.moreWaiting", { count: waiting })}</p>
                  <p className="text-muted-foreground">{t("work.mentor.moreWaitingAbout")}</p>
                </li>
              )}
              <Conversation
                thread={thread}
                number={numberOf(id)}
                name={nameOf(id)}
                isUnfolded={id === unfolded}
                isFound={isFound(id)}
                isChanged={isFound(id) && !mark && needsChange(thread)}
                isReplaced={work.isReplaced}
                check={check}
                onToggle={() => {
                  conversations.choose(id === unfolded ? null : id);
                  if (id !== unfolded && mark && isBeside()) work.show(mark.id);
                }}
                onAct={() => conversations.choose(id)}
                onGoTo={mark && (() => work.goTo(mark.id))}
              />
            </Fragment>
          );
        })}
      </ol>
    </aside>
  );
}
