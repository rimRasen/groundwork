import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { exerciseQuery } from "@/components/exercises/exercises";
import { ReviewPage } from "@/components/exercises/review-page";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { onlyFor } from "@/session";

/** One AI draft to review (M15.2). */
export const Route = createFileRoute("/_signed-in/exercises/$id")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: ExercisePage,
});

function ExercisePage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const { data: exercise, error, refetch } = useQuery(exerciseQuery(id));
  if (error instanceof ApiError && error.code === "exercise_not_found") {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageTitle tab={t("exercises.notFound")}>{t("exercises.notFound")}</PageTitle>
        <p>{t("exercises.notFoundAbout")}</p>
        <Link to="/exercises" className="underline underline-offset-4">
          {t("exercises.back")}
        </Link>
      </div>
    );
  }
  if (exercise) return <ReviewPage key={id} exercise={exercise} />;
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  return <p>{t("exercises.opening")}</p>;
}
