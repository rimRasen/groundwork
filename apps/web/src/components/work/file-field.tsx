/**
 * Chooses a workpaper file, and says what is wrong with one that was refused. Where the browser
 * can do it, the file can be followed afterwards (M3.9). That takes a handle, which only the
 * browser's newer window for choosing a file gives, or dropping the file on the field.
 */
import type { TFunction } from "i18next";
import { type DragEvent, type MouseEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, type FileIssue } from "@/api";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import en from "@/locales/en.json";
import { MAX_BYTES } from "./file-limits";
import type { FileHandle } from "./follow-file";
import { WhereTextGoes } from "./where-text-goes";

/** With a handle, the junior asked to follow it. */
export type Chosen = { file: File; handle?: FileHandle | undefined };

/** Not in every browser, so TypeScript doesn't know them. */
type Picker = (options: object) => Promise<FileHandle[]>;
type Dropped = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<(FileHandle & { kind: string }) | null>;
};
const picker = () => (window as { showOpenFilePicker?: Picker }).showOpenFilePicker;
const XLSX = {
  types: [
    {
      accept: {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
      },
    },
  ],
};

const ABOUT_THE_FILE = [
  "file_too_large",
  "not_an_xlsx_file",
  "not_the_template",
  "file_unreadable",
  "other_reference",
];

/** The file as it is now: one that is followed can have been saved since it was chosen. */
export async function readChosen(chosen: Chosen | undefined): Promise<{ taken: File; file: File }> {
  const newest = await chosen?.handle?.getFile().catch(() => {
    throw new ApiError("file_unreadable", ["file"]);
  });
  const taken = newest ?? chosen?.file;
  const file = await readFile(taken);
  return { taken: taken ?? file, file };
}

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

/** What the template asks for at this place. */
export function issueText(t: TFunction, { problem, cell = "", expected = "" }: FileIssue): string {
  const known = Object.hasOwn(en.work.file.issues, problem);
  const key = known ? (problem as keyof typeof en.work.file.issues) : cell ? "other" : "otherFile";
  return t(`work.file.issues.${key}`, { cell, expected });
}

type Props = {
  error: unknown;
  onChoose: (chosen: Chosen | undefined) => void;
  /** The file belongs to a work item, so it can be followed. */
  mayFollow?: boolean;
};

export function FileField({ error, onChoose, mayFollow = false }: Props) {
  const { t } = useTranslation();
  const id = useId();
  /** A refusal of an earlier file says nothing about the one chosen after it. */
  const [outdated, setOutdated] = useState<unknown>();
  const input = useRef<HTMLInputElement>(null);
  const [follows, setFollows] = useState(false);
  const [chosen, setChosen] = useState<Chosen>();
  const dropped = useRef<Promise<FileHandle | undefined>>(undefined);
  const choose = (next: Chosen | undefined) => {
    setChosen(next);
    onChoose(next);
  };

  /** Emptied first: browsers don't report choosing the same file again, and after a refusal
   * that is what people do. */
  const empty = () => {
    if (input.current) input.current.value = "";
    choose(undefined);
  };
  async function onClick(event: MouseEvent) {
    empty();
    const pick = follows ? picker() : undefined;
    if (!pick) return;
    event.preventDefault();
    try {
      const [handle] = await pick(XLSX);
      if (!handle) return;
      const file = await handle.getFile();
      // The field shows the name, as for any other file.
      const shown = new DataTransfer();
      shown.items.add(file);
      if (input.current) input.current.files = shown.files;
      setOutdated(error);
      choose({ file, handle });
    } catch {
      // The window was closed without choosing a file.
    }
  }
  const onDrop = ({ dataTransfer }: DragEvent) => {
    // Only now, not later: the browser forgets what was dropped.
    const item = dataTransfer.items[0] as Dropped | undefined;
    dropped.current = item?.getAsFileSystemHandle?.().then(
      (handle) => (handle?.kind === "file" ? handle : undefined),
      () => undefined,
    );
  };
  async function onChange(file: File | undefined) {
    setOutdated(error);
    const handle = follows ? await dropped.current : undefined;
    dropped.current = undefined;
    if (follows && !handle) setFollows(false);
    choose(file && { file, handle });
  }
  const onFollow = (next: boolean) => {
    setFollows(next);
    // Following takes a file that was chosen for it.
    if (next) empty();
    else if (chosen) choose({ file: chosen.file });
  };
  const isWrong = error instanceof ApiError && error.fields.includes("file");
  const wrong = isWrong && error !== outdated ? error : undefined;
  return (
    <div className="grid gap-2">
      {mayFollow && picker() && <FollowChoice isOn={follows} onChange={onFollow} />}
      <Label htmlFor={id}>{t("work.file.label")}</Label>
      <Input
        ref={input}
        id={id}
        type="file"
        accept=".xlsx"
        onClick={(event) => void onClick(event)}
        onDrop={onDrop}
        onChange={(event) => void onChange(event.target.files?.[0])}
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
                    {issueText(t, issue)}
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

/** Before the field, because it decides how the file is chosen. */
function FollowChoice({ isOn, onChange }: { isOn: boolean; onChange: (isOn: boolean) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="grid gap-1 pb-2 text-sm">
      <div className="flex items-start gap-2">
        <input
          id={id}
          type="checkbox"
          className="mt-0.5 size-4 shrink-0"
          checked={isOn}
          aria-describedby={`${id}-about`}
          onChange={(event) => onChange(event.target.checked)}
        />
        <Label htmlFor={id} className="leading-snug font-normal">
          {t("work.follow.offer")}
        </Label>
      </div>
      <div id={`${id}-about`} className="grid gap-1 pl-6 text-muted-foreground">
        <p>{t("work.follow.about")}</p>
        {isOn && <WhereTextGoes what="follow" />}
      </div>
    </div>
  );
}
