/**
 * One AI draft: start, mark and decide, then the result and the coaching, all on this page
 * (M15.2). The draft is on the left; what the junior does with it is on the right, or below it
 * on a phone.
 */
import { Link } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import { MarkedWork, type Shown } from "../marking/marked-work";
import { Marking } from "../marking/marking";
import { type Mark, nameOf } from "../marking/places";
import { ExerciseLabel } from "./exercise-label";
import {
  type Decision,
  type Exercise,
  nameOfExercise,
  type Review,
  type ReviewStep,
  titleOf,
  useReviewStep,
  workOf,
} from "./exercises";
import { MarkLine } from "./mark-line";
import { ReviewResult } from "./review-result";

const reviews = api["draft-reviews"][":id"];
const DECISIONS = ["send", "fix", "reject"] as const satisfies readonly Decision[];

export function ReviewPage({ exercise }: { exercise: Exercise }) {
  const { t } = useTranslation();
  const { id, engagement, review } = exercise;
  const step = useReviewStep(id);
  const start = () =>
    step.mutate(() => answer(api.exercises[":id"].reviews.$post({ param: { id } })));
  const title = nameOfExercise(t, { id, type: exercise.work.type, title: titleOf(exercise) });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="min-w-0 wrap-anywhere">
          <PageTitle tab={title}>{title}</PageTitle>
        </div>
        <Link to="/exercises" className="text-sm underline underline-offset-4">
          {t("exercises.back")}
        </Link>
      </div>
      <ExerciseLabel />
      {!review ? (
        <Start step={step} onStart={start} />
      ) : review.result ? (
        <Finished exercise={exercise} review={review} step={step} onAgain={start} />
      ) : (
        <Open key={review.id} exercise={exercise} review={review} step={step} />
      )}
      <p className="text-sm text-muted-foreground">
        {t("work.engagement")}: {engagement}
      </p>
    </div>
  );
}

function Start({ step, onStart }: { step: ReviewStep; onStart: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="grid max-w-2xl gap-3 rounded-lg border p-4 text-sm">
      <h2 className="text-base font-semibold">{t("exercises.start.title")}</h2>
      <p>{t("exercises.start.what")}</p>
      <p>{t("exercises.start.how")}</p>
      <p>{t("exercises.start.after")}</p>
      <StepError step={step} />
      <Button className="justify-self-start" aria-disabled={step.isPending} onClick={onStart}>
        {t("exercises.start.submit")}
      </Button>
    </section>
  );
}

const StepError = ({ step }: { step: ReviewStep }) => {
  const { t } = useTranslation();
  if (!step.error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {errorText(t, step.error)}
    </p>
  );
};

/** The draft on the left, and beside or below it what belongs to it. */
function Columns({ draft, children }: { draft: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section
        aria-label={t("exercises.draft")}
        className="grid min-w-0 gap-4 rounded-lg border p-4"
      >
        <Badge variant="outline">{t("exercises.label")}</Badge>
        {draft}
      </section>
      <div className="grid gap-4 rounded-lg border p-4 text-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
        {children}
      </div>
    </div>
  );
}

type OpenProps = { exercise: Exercise; review: Review; step: ReviewStep };

function Open({ exercise, review, step }: OpenProps) {
  const { t } = useTranslation();
  const work = workOf(exercise);
  const { marks } = review;
  const [editing, setEditing] = useState<Mark>();
  const [news, setNews] = useState("");
  // Errors about a mark are shown in its form.
  const saving = useReviewStep(exercise.id);
  const param = { id: review.id };

  // After starting, the button that had the focus is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  const isFresh = useRef(marks.length === 0);
  useEffect(() => {
    if (isFresh.current && document.activeElement === document.body) heading.current?.focus();
  }, []);

  return (
    <Columns
      draft={
        <Marking
          work={work}
          marks={marks}
          editing={editing}
          onEdit={setEditing}
          fallback={heading}
          onSave={async (place, about, markId) => {
            const { location, span } = place;
            await saving.mutateAsync(() =>
              markId
                ? answer(
                    reviews.marks[":markId"].$put({ param: { ...param, markId }, json: about }),
                  )
                : answer(
                    reviews.marks.$post({
                      param,
                      // The API checks the place. It is wider here, for any piece of work.
                      json: { place: { location, span } as never, ...about },
                    }),
                  ),
            );
            const name = nameOf(t, place, work);
            setNews(t(markId ? "exercises.marks.changed" : "exercises.marks.added", { name }));
          }}
          onRemove={async (markId) => {
            await saving.mutateAsync(() =>
              answer(reviews.marks[":markId"].$delete({ param: { ...param, markId } })),
            );
            setNews(t("exercises.marks.removed"));
          }}
        />
      }
    >
      <div className="grid gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          {t("exercises.marks.title")}
        </h2>
        <p role="status" className="sr-only">
          {news}
        </p>
        {marks.length === 0 ? (
          <p className="text-muted-foreground">{t("exercises.marks.none")}</p>
        ) : (
          <ol className="grid gap-3">
            {marks.map((mark, i) => (
              <li key={mark.id} className="grid gap-1">
                <MarkLine number={i + 1} name={nameOf(t, mark, work)} />
                <p className="wrap-anywhere">{mark.reason}</p>
                <p className="flex flex-wrap justify-between gap-x-3 text-muted-foreground">
                  {t(`marking.certainty.${mark.certainty}`)}
                  <button
                    type="button"
                    aria-label={t("exercises.marks.changeFor", { number: i + 1 })}
                    className="cursor-pointer rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => setEditing(mark)}
                  >
                    {t("exercises.marks.change")}
                  </button>
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
      <Decide
        step={step}
        onDecide={(decision) =>
          step.mutate(() => answer(reviews.finish.$post({ param, json: { decision } })))
        }
      />
    </Columns>
  );
}

function Decide({ step, onDecide }: { step: ReviewStep; onDecide: (one: Decision) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [isWrong, setWrong] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step.isPending) return;
    const chosen = new FormData(event.currentTarget).get("decision");
    const decision = DECISIONS.find((one) => one === chosen);
    setWrong(!decision);
    if (decision) onDecide(decision);
    else event.currentTarget.querySelector("input")?.focus();
  };
  return (
    <form onSubmit={submit} className="grid gap-3 border-t pt-4">
      <fieldset
        className="grid gap-2"
        {...(isWrong && { "aria-invalid": true, "aria-describedby": `${id}-error` })}
      >
        <legend className="mb-2 text-base font-semibold">{t("exercises.decide.title")}</legend>
        {DECISIONS.map((one) => (
          <Label key={one} className="items-start leading-snug font-normal">
            <input type="radio" name="decision" value={one} className="mt-0.5 size-4 shrink-0" />
            {t(`exercises.decide.${one}`)}
          </Label>
        ))}
        {isWrong && (
          <p id={`${id}-error`} className="text-destructive">
            {t("exercises.decide.missing")}
          </p>
        )}
      </fieldset>
      <p className="text-muted-foreground">{t("exercises.decide.about")}</p>
      <StepError step={step} />
      <Button type="submit" className="justify-self-start" aria-disabled={step.isPending}>
        {t("exercises.decide.submit")}
      </Button>
    </form>
  );
}

type FinishedProps = OpenProps & { onAgain: () => void };

function Finished({ exercise, review, step, onAgain }: FinishedProps) {
  const { t } = useTranslation();
  const problems = review.result?.problems ?? [];
  const { marks } = review;
  const missed = problems.filter(({ caught }) => !caught);
  // A mark keeps its number; the missed problems go on counting.
  const shown: Shown[] = [
    ...marks.map((mark, i): Shown => {
      const look = mark.problems?.length ? "found" : "fine";
      return { id: mark.id, place: mark, number: i + 1, look };
    }),
    ...missed.flatMap(({ id, places }, i) =>
      places.map((place): Shown => ({ id, place, number: marks.length + i + 1, look: "missed" })),
    ),
  ];
  return (
    <Columns
      draft={
        <>
          <MarkedWork work={workOf(exercise)} shown={shown} />
          {shown.length > 0 && (
            <p className="text-sm text-muted-foreground">{t("exercises.result.legend")}</p>
          )}
        </>
      }
    >
      <ReviewResult exercise={exercise} review={review} step={step} />
      <div className="grid gap-2 border-t pt-4">
        <p className="text-muted-foreground">{t("exercises.result.againAbout")}</p>
        <StepError step={step} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" aria-disabled={step.isPending} onClick={onAgain}>
            {t("exercises.result.again")}
          </Button>
          <Link to="/exercises" className="underline underline-offset-4">
            {t("exercises.back")}
          </Link>
        </div>
      </div>
    </Columns>
  );
}
