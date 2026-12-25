import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ExerciseLabel } from "@/components/exercises/exercise-label";
import { exercisesQuery } from "@/components/exercises/exercises";
import { JudgmentNote } from "@/components/exercises/judgment-note";
import { LoadError } from "@/components/load-error";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { onlyFor } from "@/session";

/** AI drafts to review, for practice (M15.2). Nobody else sees what a junior did with them. */
export const Route = createFileRoute("/_signed-in/exercises/")({
  beforeLoad: ({ context }) => onlyFor(context.person, "junior"),
  component: ExercisesPage,
});

function ExercisesPage() {
  const { t } = useTranslation();
  const { data: drafts, error, refetch } = useQuery(exercisesQuery);
  return (
    <div className="grid gap-4">
      <PageTitle tab={t("nav.exercises")}>{t("nav.exercises")}</PageTitle>
      <ExerciseLabel />
      <p className="max-w-3xl text-sm">{t("exercises.about")}</p>
      <JudgmentNote />
      {error && <LoadError error={error} onRetry={() => void refetch()} />}
      {!drafts && !error && <p>{t("exercises.loading")}</p>}
      {drafts?.length === 0 && <p>{t("exercises.none")}</p>}
      {drafts && drafts.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("exercises.draft")}</TableHead>
              <TableHead>{t("work.kind")}</TableHead>
              <TableHead>{t("work.state")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {drafts.map(({ id, title, type, state }) => (
              <TableRow key={id}>
                <TableHead scope="row" className="whitespace-normal wrap-anywhere">
                  <Link
                    to="/exercises/$id"
                    params={{ id }}
                    className="underline underline-offset-4"
                  >
                    {title}
                  </Link>
                </TableHead>
                <TableCell>{t(`work.kinds.${type}`)}</TableCell>
                <TableCell>
                  <Badge variant="outline">{t(`exercises.states.${state}`)}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
