/**
 * The form that saves a rule as a new version. It names the version it started from, so the
 * API refuses it when another admin was faster. Then the text stays, and the admin decides.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, answer, api } from "@/api";
import { CheckField, CheckGroup } from "@/components/check-fields";
import { PageTitle } from "@/components/page-title";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { useUnsavedChanges } from "@/components/use-unsaved-changes";
import { errorText } from "@/error-text";
import { nameOfChoice, nameOfField, nameOfSetting, namesOfParts, wrongText } from "./labels";
import {
  changedParts,
  checkFields,
  type Field,
  fieldsOf,
  partOf,
  readForm,
  shownAs,
  whereRefused,
} from "./rule-form";
import {
  hasWholeRule,
  PLAYBOOK,
  type Playbook,
  type Rule,
  type RuleWithVersions,
  ruleQuery,
  sectionQuery,
} from "./rules";

const SEVERITIES = ["critical", "major", "minor"] as const satisfies readonly Rule["severity"][];

type Props = {
  rule: RuleWithVersions;
  playbook: Playbook;
  onDone: (message: string) => void;
  onCancel: () => void;
};

export function EditRule({ rule, playbook, onDone, onCancel }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { mark, mayLeave, dialog } = useUnsavedChanges();
  /** What the form started from. The page may load a newer version behind it. */
  const [opened, setOpened] = useState(rule);
  const first = useRef(rule);
  /** The version another admin saved in the meantime. */
  const [newest, setNewest] = useState<RuleWithVersions>();
  /** Why each refused field was refused. */
  const [refused, setRefused] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  const conflict = useRef<HTMLDivElement>(null);
  const next = (newest ?? opened).version + 1;

  const save = useMutation({
    mutationFn: async (typed: FormData) => {
      const { id } = opened;
      const from = (newest ?? opened).version;
      const edited = readForm(typed, opened.rule);
      try {
        await checkSection(edited);
        const json = { version: from, rule: edited };
        const saved = await answer(api.admin.playbook.rules[":id"].$put({ param: { id }, json }));
        mark(false);
        await client.invalidateQueries({ queryKey: PLAYBOOK });
        const text = saved.version === from ? "playbook.edit.unchanged" : "playbook.edit.saved";
        return t(text, { version: saved.version });
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === "rule_changed") {
          const now = await client.fetchQuery(ruleQuery(id));
          if (hasWholeRule(now)) setNewest(now);
        }
        if (error.code !== "invalid_input") throw error;
        throw new ApiError(error.code, whereRefused(error.fields, typed, opened.rule));
      }
    },
    onMutate: () => setRefused({}),
    onError: (error, typed) => {
      if (!(error instanceof ApiError)) return;
      const wrong = fieldsOf(opened.rule).filter(({ path }) => error.fields.includes(path));
      setRefused(
        Object.fromEntries(
          wrong.map((field) => [field.path, wrongText(t, field, String(typed.get(field.path)))]),
        ),
      );
    },
    onSuccess: onDone,
  });

  /** The API takes any section, but the mentor could show nothing for one that isn't there. */
  async function checkSection({ source }: Rule) {
    const before = opened.rule.source;
    if (source.document === before.document && source.section === before.section) return;
    const wrong = new ApiError("invalid_input", ["source.section"]);
    if (!source.section) throw wrong;
    try {
      await client.fetchQuery(sectionQuery(source));
    } catch (error) {
      const missing = ["section_not_found", "not_found"];
      throw error instanceof ApiError && missing.includes(error.code) ? wrong : error;
    }
  }

  useEffect(() => {
    if (Object.keys(refused).length > 0) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }
  }, [refused]);
  useEffect(() => {
    if (newest) conflict.current?.focus();
  }, [newest]);
  useEffect(() => {
    if (opened !== first.current) form.current?.querySelector<HTMLElement>("input")?.focus();
  }, [opened]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(new FormData(event.currentTarget));
  };
  const startFromNewest = () => {
    if (!newest) return;
    mark(false);
    save.reset();
    setRefused({});
    setOpened(newest);
    setNewest(undefined);
  };
  const cancel = async () => {
    if (await mayLeave()) onCancel();
  };
  return (
    <div className="grid max-w-3xl gap-4">
      <PageTitle tab={t("playbook.edit.title", { title: opened.rule.title })}>
        {t("playbook.edit.title", { title: opened.rule.title })}
      </PageTitle>
      <p className="text-sm text-muted-foreground">{t("playbook.edit.about")}</p>
      {newest && (
        <div
          ref={conflict}
          role="alert"
          tabIndex={-1}
          className="grid gap-2 rounded-md border border-destructive px-3 py-3 text-sm outline-none"
        >
          <p className="font-medium">
            {t("playbook.edit.conflict.title", { version: newest.version })}
          </p>
          <p>
            {t("playbook.edit.conflict.about", {
              parts: namesOfParts(t, changedParts(opened.rule, newest.rule)),
            })}
          </p>
          <p>{t("playbook.edit.conflict.choose", { version: newest.version })}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={save.isPending}
              onClick={startFromNewest}
            >
              {t("playbook.edit.conflict.useNewest", { version: newest.version })}
            </Button>
          </div>
        </div>
      )}
      <form
        key={opened.version}
        ref={form}
        onSubmit={onSubmit}
        onChange={() => mark(true)}
        className="grid gap-6"
      >
        <RuleFields rule={opened.rule} playbook={playbook} refused={refused} />
        {save.error && !isAbout(save.error, "rule_changed") && (
          <p role="alert" className="text-sm text-destructive">
            <Problem error={save.error} shown={Object.keys(refused)} />
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {t(newest ? "playbook.edit.conflict.submit" : "playbook.edit.submit", {
              version: next,
            })}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => void cancel()}
          >
            {t("actions.cancel")}
          </Button>
        </div>
      </form>
      {dialog}
    </div>
  );
}

const isAbout = (error: unknown, code: string) => error instanceof ApiError && error.code === code;

/** `shown` are the refused fields that say so themselves. */
function Problem({ error, shown }: { error: unknown; shown: string[] }) {
  const { t } = useTranslation();
  if (!(error instanceof ApiError) || !isAbout(error, "invalid_input")) return errorText(t, error);
  const elsewhere = error.fields.filter((path) => !shown.includes(path));
  const parts = [...new Set(elsewhere.flatMap((path) => partOf(path) ?? []))];
  if (parts.length > 0) {
    return t("playbook.edit.refusedElsewhere", { parts: namesOfParts(t, parts) });
  }
  return shown.length > 0 ? t("playbook.edit.refused") : errorText(t, error);
}

type FieldsProps = { rule: Rule; playbook: Playbook; refused: Record<string, string> };

function RuleFields({ rule, playbook, refused }: FieldsProps) {
  const { t } = useTranslation();
  const textOf = (path: string) => String(shownAs(rule, { path, kind: "text" }));
  const at = (path: string) => ({
    label: nameOfField(t, path),
    name: path,
    defaultValue: textOf(path),
    error: refused[path],
  });
  return (
    <>
      <Group title={t("playbook.edit.rule")}>
        <TextField {...at("title")} required maxLength={80} autoComplete="off" />
        <TextAreaField {...at("statement")} required />
        <div className="flex flex-wrap gap-4">
          <SelectField
            {...at("skill")}
            options={playbook.skills.map(({ id, name }) => ({ value: id, text: name }))}
          />
          <SelectField
            {...at("severity")}
            options={SEVERITIES.map((one) => ({
              value: one,
              text: t(`playbook.severities.${one}`),
            }))}
          />
          <SelectField
            {...at("source.document")}
            options={playbook.documents.map(({ id }) => ({ value: id, text: id }))}
          />
          <TextField {...at("source.section")} required autoComplete="off" />
        </div>
      </Group>
      <Group title={t("playbook.edit.check")} about={t("playbook.edit.fixed")}>
        {rule.check.type === "ai_judged" && (
          <>
            <TextAreaField {...at("applies_when.judged")} />
            <TextAreaField {...at("check.criterion")} required />
          </>
        )}
        {checkFields(rule).map((field) => (
          <SettingField
            key={field.path}
            label={nameOfSetting(t, rule, field.name)}
            field={field}
            value={shownAs(rule, field)}
            error={refused[field.path]}
          />
        ))}
      </Group>
      <Group title={t("playbook.edit.examples")}>
        <TextAreaField {...at("examples.good")} required />
        <TextAreaField {...at("examples.bad")} required />
      </Group>
      <Group title={t("playbook.edit.questions")} about={t("playbook.edit.questionsAbout")}>
        <TextAreaField {...at("questions.0")} maxLength={160} />
        <TextAreaField {...at("questions.1")} maxLength={160} />
      </Group>
    </>
  );
}

function Group({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-md border px-4 pt-2 pb-4">
      <legend className="px-1 font-semibold">{title}</legend>
      {about && <p className="text-sm text-muted-foreground">{about}</p>}
      {children}
    </fieldset>
  );
}

type SettingProps = {
  label: string;
  field: Field;
  value: string | string[];
  error: string | undefined;
};

/** One setting of the check, with the control that fits its kind. */
function SettingField({ label, field, value, error }: SettingProps) {
  const { t } = useTranslation();
  const { path: name, kind, choices = [], optional } = field;
  const options = choices.map((choice) => ({ value: choice, text: nameOfChoice(t, choice) }));
  if (Array.isArray(value)) {
    return <CheckGroup label={label} name={name} options={options} chosen={value} error={error} />;
  }
  if (kind === "flag")
    return <CheckField label={label} name={name} defaultChecked={value !== ""} />;
  const shared = { label, name, defaultValue: value, error };
  switch (kind) {
    case "choice":
      return <SelectField {...shared} options={options} />;
    case "number":
      return <TextField {...shared} type="number" min={0} step="any" required />;
    case "line":
      return <TextField {...shared} required autoComplete="off" />;
    case "pattern":
      return (
        <TextAreaField
          {...shared}
          hint={t("playbook.patternAbout")}
          required={!optional}
          spellCheck={false}
          className="font-mono"
        />
      );
    default:
      return <TextAreaField {...shared} required={kind === "text"} />;
  }
}
