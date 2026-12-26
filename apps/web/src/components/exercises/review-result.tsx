/**
 * After a review: what was found, what was missed and what was marked without need (M15.2).
 * What is wrong in a missed problem comes step by step, with the mentor's hints. It is not in
 * the API's answer before.
 */
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { Button } from "@/components/ui/button";
import { amount } from "@/dates";
import { goToShown } from "../marking/marked-work";
import { nameOf, partName } from "../marking/places";
import { Section, Steps } from "../work/conversation";
import { hintButton } from "../work/conversations";
import {
  type Exercise,
  type Problem,
  type Result,
  type Review,
  type ReviewStep,
  workOf,
} from "./exercises";
import { MarkLine } from "./mark-line";

type Props = { exercise: Exercise; review: Review; step: ReviewStep };

export function ReviewResult({ exercise, review, step }: Props) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that finished the review is gone. On a later visit the title keeps the focus.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  const { marks, result } = review;
  if (!result) return null;
  const work = workOf(exercise);
  const { problems } = result;
  const found = problems.filter(({ caught }) => caught);
  const missed = problems.filter(({ caught }) => !caught);
  const numbered = marks.map((mark, i) => ({ ...mark, number: i + 1 }));
  const needless = numbered.filter((mark) => mark.problems?.length === 0);
  return (
    <>
      <div className="grid gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          {t("exercises.result.title")}
        </h2>
        {problems.length === 0 ? (
          <>
            <p className="font-medium">{t("exercises.result.fine")}</p>
            <p>{t(`exercises.result.${marks.length > 0 ? "fineMarked" : "fineUnmarked"}`)}</p>
          </>
        ) : (
          <p className="font-medium">
            {[
              found.length > 0 && t("exercises.result.caught", { count: found.length }),
              missed.length > 0 && t("exercises.result.missed", { count: missed.length }),
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        )}
        <DecisionText result={result} missed={missed.length} />
      </div>
      {missed.length > 0 && (
        <Part title={t("exercises.result.missedTitle")}>
          {missed.map((problem, i) => (
            <li key={problem.id} className="grid gap-2">
              <MarkLine
                number={marks.length + i + 1}
                name={[...new Set(problem.places.map((place) => nameOf(t, place, work)))].join(
                  " · ",
                )}
              />
              <Missed problem={problem} reviewId={review.id} step={step} />
            </li>
          ))}
        </Part>
      )}
      {found.length > 0 && (
        <Part title={t("exercises.result.foundTitle")}>
          <li className="text-muted-foreground">{t("exercises.result.compare")}</li>
          {found.map((problem) => (
            <li key={problem.id} className="grid gap-2">
              {numbered
                .filter((mark) => mark.problems?.includes(problem.id))
                .map((mark) => (
                  <div key={mark.id} className="grid gap-1">
                    <MarkLine number={mark.number} name={nameOf(t, mark, work)} />
                    <Wrote mark={mark} />
                  </div>
                ))}
              <Solution problem={problem} />
            </li>
          ))}
        </Part>
      )}
      {needless.length > 0 && (
        <Part title={t("exercises.result.notWrong")}>
          {needless.map((mark) => (
            <li key={mark.id} className="grid gap-1">
              <MarkLine number={mark.number} name={nameOf(t, mark, work)} />
              <Wrote mark={mark} />
            </li>
          ))}
          <li className="text-muted-foreground">{t("exercises.result.onlyPlanted")}</li>
        </Part>
      )}
    </>
  );
}

function DecisionText({ result, missed }: { result: Result; missed: number }) {
  const { t } = useTranslation();
  const { decision, problems } = result;
  const count = problems.length;
  if (count === 0) return <p>{t(`exercises.result.decision.fine.${decision}`)}</p>;
  if (decision === "send") return <p>{t("exercises.result.decision.send", { count })}</p>;
  if (decision === "reject") return <p>{t("exercises.result.decision.reject")}</p>;
  return (
    <p>
      {missed > 0
        ? t("exercises.result.decision.fixMissed", { count: missed })
        : t("exercises.result.decision.fix")}
    </p>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 border-t pt-4">
      <h3 id={id} className="font-semibold">
        {title}
      </h3>
      <ul className="grid gap-5">{children}</ul>
    </section>
  );
}

function Wrote({ mark: { reason, certainty } }: { mark: Review["marks"][number] }) {
  const { t } = useTranslation();
  const sure = t(`marking.certainty.${certainty}`);
  return <p className="wrap-anywhere">{t("exercises.result.you", { sure, reason })}</p>;
}

const levels = api["draft-reviews"][":id"].problems[":problemId"].level;
type MissedProps = { problem: Problem; reviewId: string; step: ReviewStep };

function Missed({ problem, reviewId, step }: MissedProps) {
  const { t } = useTranslation();
  const { id, level, nextLevel, messages, section, places } = problem;
  const box = useRef<HTMLDivElement>(null);
  const hasPlace = places.some(({ span }) => span);
  // The newest words get the focus once they are on the page: the button can be gone, and they
  // are what was asked for.
  const said = messages.length + (problem.solution ? 1 : 0);
  const saidWhenAsked = useRef<number>(undefined);
  useEffect(() => {
    if (saidWhenAsked.current === undefined || said <= saidWhenAsked.current) return;
    saidWhenAsked.current = undefined;
    const all = box.current?.querySelectorAll<HTMLElement>("[data-message]");
    [...(all ?? [])].at(-1)?.focus();
  }, [said]);
  const take = (next: 1 | 2 | 3) => {
    if (step.isPending) return;
    saidWhenAsked.current = said;
    step.mutate(
      () => answer(levels.$put({ param: { id: reviewId, problemId: id }, json: { level: next } })),
      {
        onError: () => {
          saidWhenAsked.current = undefined;
        },
      },
    );
  };
  return (
    <div ref={box} className="grid gap-2">
      <Steps level={level ?? 0} />
      {messages.map((message) => (
        <div key={message.level} className="grid gap-2">
          <p
            data-message={message.level}
            tabIndex={-1}
            className="scroll-my-20 rounded-md bg-muted px-3 py-2 outline-none"
          >
            <span className="sr-only">{t("work.mentor.title")}: </span>
            {message.text}
          </p>
          {message.level === 2 && section && <Section {...section} isOpen={level === 2} />}
        </div>
      ))}
      {hasPlace && (
        <button
          type="button"
          className="cursor-pointer justify-self-start rounded-sm text-xs text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => goToShown(id)}
        >
          {t("exercises.result.goTo")}
        </button>
      )}
      {nextLevel && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          aria-disabled={step.isPending}
          onClick={() => take(nextLevel)}
        >
          {t(hintButton(level ?? 0, nextLevel, "exercises.result.next"))}
        </Button>
      )}
      <Solution problem={problem} />
    </div>
  );
}

type Change = NonNullable<Problem["solution"]>["changes"][number];

/** What was planted, beside the text without it, and what it would have led to. */
function Solution({ problem: { solution } }: { problem: Problem }) {
  const { t } = useTranslation();
  if (!solution) return null;
  const { rule, changes, consequence } = solution;
  const textOf = (value: string | number) => {
    const text = typeof value === "number" ? amount(value) : value.trim();
    return text || <span className="text-muted-foreground">{t("exercises.result.nothing")}</span>;
  };
  const nameOfChange = (change: Change) =>
    change.in === "cell"
      ? t("marking.names.cell", { count: 1, cells: change.cell })
      : change.in === "body"
        ? undefined
        : partName(t, `email.${change.in}`);
  return (
    <div
      data-message="solution"
      tabIndex={-1}
      className="grid scroll-my-20 gap-3 rounded-md border px-3 py-2 outline-none"
    >
      <div className="grid gap-1">
        <p className="font-medium">{t("exercises.result.problem", { title: rule.title })}</p>
        <p>{rule.statement}</p>
        <Link
          to="/playbook/$id"
          params={{ id: rule.id }}
          className="w-fit underline underline-offset-4"
        >
          {t("exercises.result.readRule")}
        </Link>
      </div>
      {changes.map((change) => (
        <dl key={JSON.stringify(change)} className="grid gap-1">
          {nameOfChange(change) && <dt className="font-medium">{nameOfChange(change)}</dt>}
          <dt className="text-xs text-muted-foreground">{t("exercises.result.now")}</dt>
          <dd className="border-l-2 border-dashed border-amber-700 pl-2 whitespace-pre-line wrap-anywhere dark:border-amber-300">
            {textOf(change.now)}
          </dd>
          <dt className="text-xs text-muted-foreground">{t("exercises.result.was")}</dt>
          <dd className="border-l-2 pl-2 whitespace-pre-line wrap-anywhere">
            {textOf(change.was)}
          </dd>
        </dl>
      ))}
      <div className="grid gap-1">
        <p className="font-medium">{t("exercises.result.consequence")}</p>
        <p>{consequence}</p>
      </div>
    </div>
  );
}
