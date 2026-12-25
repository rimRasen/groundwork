/** Chooses a workpaper file, and says what is wrong with one that was refused. */
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, type FileIssue } from "@/api";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import en from "@/locales/en.json";

const MAX_BYTES = 2 * 1024 * 1024;
const ABOUT_THE_FILE = [
  "file_too_large",
  "not_an_xlsx_file",
  "not_the_template",
  "file_unreadable",
  "other_reference",
];

/** The file, read completely. */
export async function readFile(file: File | undefined): Promise<File> {
  if (!file) throw new ApiError("file_unreadable", ["file"]);
  if (file.size > MAX_BYTES) throw new ApiError("file_too_large", ["file"]);
  // A file that was saved again after it was chosen can't be sent: the browser would only
  // report a failed request, as if Groundwork didn't answer.
  const bytes = await file.arrayBuffer().catch(() => {
    throw new ApiError("file_unreadable", ["file"]);
  });
  return new File([bytes], file.name, { type: file.type });
}

/** Refusals that are about the file are shown at its field. */
export async function atFileField<T>(upload: Promise<T>): Promise<T> {
  return upload.catch((error: unknown) => {
    if (error instanceof ApiError && ABOUT_THE_FILE.includes(error.code)) {
      throw new ApiError(error.code, ["file"], error.issues, [], error.references);
    }
    throw error;
  });
}

type Props = { error: unknown; onChoose: (file: File | undefined) => void };

export function FileField({ error, onChoose }: Props) {
  const { t } = useTranslation();
  const id = useId();
  /** A refusal of an earlier file says nothing about the one chosen after it. */
  const [outdated, setOutdated] = useState<unknown>();
  const issueText = ({ problem, cell = "", expected = "" }: FileIssue) => {
    const known = Object.hasOwn(en.work.file.issues, problem);
    const key = known
      ? (problem as keyof typeof en.work.file.issues)
      : cell
        ? "other"
        : "otherFile";
    return t(`work.file.issues.${key}`, { cell, expected });
  };
  const isWrong = error instanceof ApiError && error.fields.includes("file");
  const wrong = isWrong && error !== outdated ? error : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("work.file.label")}</Label>
      <Input
        id={id}
        type="file"
        accept=".xlsx"
        // Emptied first: browsers don't report choosing the same file again, and after a
        // refusal that is what people do.
        onClick={(event) => {
          event.currentTarget.value = "";
          onChoose(undefined);
        }}
        onChange={(event) => {
          setOutdated(error);
          onChoose(event.target.files?.[0]);
        }}
        {...(wrong ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {})}
      />
      {/* A file of the web app, not of the firm: it has labels only (build-template.ts). */}
      <a
        href="/workpaper-template.xlsx"
        download
        className="justify-self-start text-sm underline underline-offset-4"
      >
        {t("work.file.template")}
      </a>
      {wrong && (
        <div id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {wrong.issues.length === 0 ? (
            errorText(t, wrong)
          ) : (
            <>
              <p>{t("work.file.fix")}</p>
              <ul className="mt-1 list-disc pl-5">
                {wrong.issues.map((issue) => (
                  <li key={`${issue.problem} ${issue.cell} ${issue.expected}`}>
                    {issueText(issue)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
