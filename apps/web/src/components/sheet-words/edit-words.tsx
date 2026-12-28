/**
 * The firm's words for its workpapers, in one form. It names the version it started from. When
 * another admin was faster, nothing is overwritten: what was typed stays, and the admin decides.
 */
import { SHEET_COLUMNS, SHEET_PARTS, type SheetName, type SheetSettings } from "@groundwork/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { CheckField } from "@/components/check-fields";
import { OnThisPage } from "@/components/on-this-page";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { useUnsavedChanges } from "@/components/use-unsaved-changes";
import { capital, partName } from "@/components/work/sheet-question";
import { listOf, whenChanged } from "@/dates";
import { errorText } from "@/error-text";
import { type StoredWords, saveWords, wordsQuery } from "./queries";
import {
  changedSections,
  formOf,
  KINDS,
  settingsIn,
  type WordsForm,
  type WordsProblem,
} from "./words-form";

const settingsOf = ({ words, required, marks }: StoredWords): SheetSettings => ({
  ...{ words, required, marks },
});

export function EditWords({ stored }: { stored: StoredWords }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { mark, dialog } = useUnsavedChanges();
  /** What the form started from. The page may load a newer version behind it. */
  const [opened, setOpened] = useState(stored);
  const [form, setForm] = useState(() => formOf(settingsOf(stored)));
  /** The version another admin saved in the meantime. */
  const [newest, setNewest] = useState<StoredWords>();
  const [problems, setProblems] = useState<WordsProblem[]>([]);
  const element = useRef<HTMLFormElement>(null);
  const conflict = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLParagraphElement>(null);

  const start = (from: StoredWords) => {
    mark(false);
    setOpened(from);
    setForm(formOf(settingsOf(from)));
    setNewest(undefined);
    setProblems([]);
  };
  const save = useMutation({
    mutationFn: async (settings: SheetSettings) => {
      const { changedAt } = newest ?? opened;
      try {
        return await saveWords({ settings, changedAt });
      } catch (error) {
        if (error instanceof ApiError && error.code === "changed_elsewhere") {
          setNewest(await client.fetchQuery({ ...wordsQuery, staleTime: 0 }));
        }
        throw error;
      }
    },
    onSuccess: (saved) => {
      client.setQueryData(wordsQuery.queryKey, saved);
      start(saved);
    },
  });
  const isConflict = save.error instanceof ApiError && save.error.code === "changed_elsewhere";

  useEffect(() => {
    if (problems.length > 0) {
      element.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }
  }, [problems]);
  useEffect(() => {
    if (newest) conflict.current?.focus();
  }, [newest]);
  useEffect(() => {
    if (save.isSuccess) done.current?.focus();
  }, [save.isSuccess]);

  const change = (part: Partial<WordsForm>) => {
    mark(true);
    if (save.isSuccess) save.reset();
    setForm((now) => ({ ...now, ...part }));
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    const result = settingsIn(form);
    if ("problems" in result) {
      save.reset();
      return setProblems(result.problems);
    }
    setProblems([]);
    save.mutate(result.settings);
  };
  const wrong = (field: string) => {
    const problem = problems.find((one) => one.field === field);
    return problem && t(`sheetWords.wrong.${problem.why}`, { word: problem.word });
  };
  const fields = { form, change, wrong };
  const { changedAt, changedBy } = opened;
  return (
    <>
      <div className="grid max-w-3xl gap-2 text-sm">
        <p>{t("sheetWords.about")}</p>
        <p>{t("sheetWords.when")}</p>
        <p>{t("sheetWords.whenRules")}</p>
        <p className="text-muted-foreground">
          {changedAt === null
            ? t("sheetWords.never")
            : t(changedBy ? "sheetWords.changedBy" : "sheetWords.changed", {
                ...{ name: changedBy, when: whenChanged(t, changedAt) },
              })}
        </p>
      </div>
      {save.isSuccess && (
        <p ref={done} tabIndex={-1} className="text-sm font-medium outline-none">
          {t("sheetWords.saved")}
        </p>
      )}
      {newest && (
        <div
          ref={conflict}
          role="alert"
          tabIndex={-1}
          className="grid gap-2 rounded-md border border-destructive px-3 py-3 text-sm outline-none"
        >
          <p className="font-medium">
            {t("sheetWords.conflict.title", { name: newest.changedBy ?? t("sheetWords.someone") })}
          </p>
          <p>
            {t("sheetWords.conflict.about", {
              sections: listOf(
                changedSections(formOf(settingsOf(opened)), formOf(settingsOf(newest))).map(
                  (section) => t(`sheetWords.sections.${section}`),
                ),
              ),
            })}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={save.isPending}
            onClick={() => {
              start(newest);
              save.reset();
            }}
          >
            {t("sheetWords.conflict.useNewest")}
          </Button>
        </div>
      )}
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_12rem]">
        <form ref={element} noValidate onSubmit={onSubmit} className="grid min-w-0 gap-8">
          <Section
            id={sectionId("columns")}
            title={t("sheetWords.sections.columns")}
            about={t("sheetWords.columnsAbout")}
          >
            <Words names={SHEET_COLUMNS} {...fields} />
          </Section>
          <Section
            id={sectionId("parts")}
            title={t("sheetWords.sections.parts")}
            about={t("sheetWords.partsAbout")}
          >
            <Words names={SHEET_PARTS} {...fields} />
          </Section>
          <div className="grid items-start gap-6 sm:grid-cols-2">
            <Section id={sectionId("difference")} title={t("sheetWords.sections.difference")}>
              <SelectField
                label={t("sheetWords.difference.label")}
                name="difference"
                value={form.difference}
                onChange={(event) =>
                  change({ difference: event.target.value as WordsForm["difference"] })
                }
                options={[
                  { value: "per_client - per_audit", text: t("sheetWords.difference.clientFirst") },
                  { value: "per_audit - per_client", text: t("sheetWords.difference.auditFirst") },
                  { value: "", text: t("sheetWords.ask") },
                ]}
              />
            </Section>
            <Section id={sectionId("dates")} title={t("sheetWords.sections.dates")}>
              <SelectField
                label={t("sheetWords.dates.label")}
                name="dates"
                value={form.dates}
                onChange={(event) => change({ dates: event.target.value as WordsForm["dates"] })}
                options={[
                  { value: "day.month.year", text: t("sheetWords.dates.dots") },
                  { value: "day/month/year", text: t("sheetWords.dates.dayFirst") },
                  { value: "month/day/year", text: t("sheetWords.dates.monthFirst") },
                  { value: "", text: t("sheetWords.ask") },
                ]}
              />
            </Section>
          </div>
          <Marks {...fields} />
          <OwnParts {...fields} />
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background py-3">
            <Button type="submit" disabled={save.isPending}>
              {t(newest ? "sheetWords.conflict.submit" : "sheetWords.submit")}
            </Button>
            {problems.length > 0 && (
              <p role="alert" className="text-sm text-destructive">
                {wrong("") ?? t("sheetWords.wrong.above")}
              </p>
            )}
            {save.error && !isConflict && (
              <p role="alert" className="text-sm text-destructive">
                {errorText(t, save.error)}
              </p>
            )}
          </div>
        </form>
        <div className="lg:sticky lg:top-4">
          <OnThisPage
            parts={SECTIONS.map((one) => ({
              id: sectionId(one),
              title: t(`sheetWords.sections.${one}`),
            }))}
          />
        </div>
      </div>
      {dialog}
    </>
  );
}

/** The form's parts, as the words of another admin's change name them too. */
const SECTIONS = ["columns", "parts", "difference", "dates", "marks", "own"] as const;
const sectionId = (section: (typeof SECTIONS)[number]) => `words-${section}`;

function Section({
  id,
  title,
  about,
  children,
}: {
  id: string;
  title: string;
  about?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 content-start gap-3">
      <legend id={id} className="mb-1 scroll-mt-4 text-lg font-semibold outline-none">
        {title}
      </legend>
      {about && <p className="max-w-3xl text-sm text-muted-foreground">{about}</p>}
      {children}
    </fieldset>
  );
}

type Fields = {
  form: WordsForm;
  change: (part: Partial<WordsForm>) => void;
  wrong: (field: string) => string | undefined;
};

function Words({ names, form, change, wrong }: Fields & { names: readonly SheetName[] }) {
  const { t } = useTranslation();
  const { words, required } = form;
  return (
    <div className="grid divide-y border-y">
      {names.map((name) => {
        const what = capital(partName(t, name));
        return (
          <div
            key={name}
            className="grid items-center gap-x-6 gap-y-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <TextAreaField
              beside
              label={what}
              hint={t(`sheetWords.examples.${name}`)}
              value={words[name]}
              rows={1}
              // Not behind the bar with the button when the focus moves here.
              className="min-h-9 scroll-mb-24"
              autoComplete="off"
              error={wrong(`words.${name}`)}
              onChange={(event) => change({ words: { ...words, [name]: event.target.value } })}
            />
            <CheckField
              label={t("sheetWords.required")}
              aria-label={t("sheetWords.requiredFor", { what })}
              checked={required.includes(name)}
              onChange={(event) =>
                change({
                  required: event.target.checked
                    ? [...required, name]
                    : required.filter((one) => one !== name),
                })
              }
            />
          </div>
        );
      })}
    </div>
  );
}

function Marks({ form, change, wrong }: Fields) {
  const { t } = useTranslation();
  const id = useId();
  const { hasMarks, marks } = form;
  const set = (i: number, part: Partial<WordsForm["marks"][number]>) =>
    change({ marks: marks.map((one, at) => (at === i ? { ...one, ...part } : one)) });
  const none = { symbol: "", meaning: "", isException: false };
  const choose = (next: boolean) =>
    change({ hasMarks: next, ...(next && marks.length === 0 && { marks: [none] }) });
  return (
    <Section id={sectionId("marks")} title={t("sheetWords.sections.marks")}>
      <div className="grid gap-2">
        {([false, true] as const).map((isFirms) => (
          <div key={String(isFirms)} className="flex items-start gap-2">
            <input
              id={`${id}-${isFirms}`}
              type="radio"
              name="marks"
              className="mt-0.5 size-4 shrink-0"
              checked={hasMarks === isFirms}
              onChange={() => choose(isFirms)}
            />
            <label htmlFor={`${id}-${isFirms}`} className="text-sm leading-snug">
              {t(isFirms ? "sheetWords.marks.firms" : "sheetWords.marks.legend")}
            </label>
          </div>
        ))}
      </div>
      {hasMarks && (
        <div className="grid gap-4">
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("sheetWords.marks.exceptionAbout")}
          </p>
          {marks.map((mark, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a mark is only what stands in its fields
              key={i}
              className="grid items-start gap-2 border-t pt-3 sm:grid-cols-[6rem_1fr_auto]"
            >
              <TextField
                label={t("sheetWords.marks.symbol")}
                value={mark.symbol}
                autoComplete="off"
                error={wrong(`marks.${i}`) ?? (i === 0 ? wrong("marks") : undefined)}
                onChange={(event) => set(i, { symbol: event.target.value })}
              />
              <TextField
                label={t("sheetWords.marks.meaning")}
                value={mark.meaning}
                autoComplete="off"
                onChange={(event) => set(i, { meaning: event.target.value })}
              />
              <Remove
                label={t("sheetWords.marks.remove", { mark: mark.symbol || i + 1 })}
                onClick={() => change({ marks: marks.filter((_, at) => at !== i) })}
              />
              <div className="sm:col-span-3">
                <CheckField
                  label={t("sheetWords.marks.exception")}
                  checked={mark.isException}
                  onChange={(event) => set(i, { isException: event.target.checked })}
                />
              </div>
            </div>
          ))}
          {marks.length === 0 && wrong("marks") && (
            <p className="text-sm text-destructive">{wrong("marks")}</p>
          )}
          <Add
            label={t("sheetWords.marks.add")}
            onClick={() => change({ marks: [...marks, none] })}
          />
        </div>
      )}
    </Section>
  );
}

function OwnParts({ form, change, wrong }: Fields) {
  const { t } = useTranslation();
  const { own } = form;
  const set = (i: number, part: Partial<WordsForm["own"][number]>) =>
    change({ own: own.map((one, at) => (at === i ? { ...one, ...part } : one)) });
  return (
    <Section
      id={sectionId("own")}
      title={t("sheetWords.sections.own")}
      about={t("sheetWords.own.about")}
    >
      {own.map((part, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a new part has no name yet
          key={i}
          className="grid items-start gap-2 border-t pt-3 sm:grid-cols-[1fr_auto_auto]"
        >
          <TextAreaField
            label={t("sheetWords.own.word")}
            value={part.words}
            rows={1}
            className="min-h-9"
            autoComplete="off"
            error={wrong(`own.${i}`)}
            onChange={(event) => set(i, { words: event.target.value })}
          />
          <SelectField
            label={t("sheetWords.own.kind")}
            name={`own.${i}.kind`}
            value={part.kind}
            onChange={(event) => set(i, { kind: event.target.value as (typeof KINDS)[number] })}
            options={KINDS.map((kind) => ({ value: kind, text: t(`sheetWords.own.${kind}`) }))}
          />
          <Remove
            label={t("sheetWords.own.remove", { word: part.words.split("\n")[0] || i + 1 })}
            onClick={() => change({ own: own.filter((_, at) => at !== i) })}
          />
        </div>
      ))}
      <Add
        label={t("sheetWords.own.add")}
        onClick={() => change({ own: [...own, { name: "", kind: "parts", words: "" }] })}
      />
    </Section>
  );
}

/** The focus goes to the first field of the new row. */
function Add({ label, onClick }: { label: string; onClick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      type="button"
      size="sm"
      variant="outline"
      className="justify-self-start"
      onClick={() => {
        onClick();
        requestAnimationFrame(() => {
          const row = button.current?.previousElementSibling;
          row?.querySelector<HTMLElement>("input, textarea")?.focus();
        });
      }}
    >
      {label}
    </Button>
  );
}

/** The button goes away with its row, so the focus goes to the section's last button. */
function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="justify-self-start sm:mt-7"
      aria-label={label}
      onClick={(event) => {
        const section = event.currentTarget.closest("fieldset");
        onClick();
        requestAnimationFrame(() => {
          [...(section?.querySelectorAll<HTMLElement>("button") ?? [])].at(-1)?.focus();
        });
      }}
    >
      {t("sheetWords.remove")}
    </Button>
  );
}
