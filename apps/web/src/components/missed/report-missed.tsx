/**
 * Reports a problem that the check missed. The junior and a manager get the same form; who
 * reads the report is said by the page around it. The words are marked by selecting them in a
 * plain box, which works with a mouse, a finger and the keyboard.
 */
import { useQuery } from "@tanstack/react-query";
import { type ReactElement, type SyntheticEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/form-dialog";
import { playbookQuery } from "@/components/playbook/rules";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { Sheet } from "@/components/work/sheet";
import type { AnyWork } from "@/components/work/work-items";

type Field = "subject" | "body";
export type NewReport = {
  rule: string | null;
  place: { field: Field; start: number; end: number } | { cells: string[] } | null;
  note: string;
};
type Where = Field | "cells" | "missing";

type Props = {
  trigger: ReactElement;
  work: AnyWork;
  /** Who will read it. */
  about: string;
  send: (report: NewReport) => Promise<unknown>;
  onDone: (message: string) => void;
};

export function ReportMissed({ trigger, work, about, send, onDone }: Props) {
  const { t } = useTranslation();
  const [where, setWhere] = useState<Where>("body");
  const [marked, setMarked] = useState<{ start: number; end: number }>();
  const [cells, setCells] = useState("");
  const [note, setNote] = useState("");
  const isEmail = work.type === "email";
  const list = cells
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter(Boolean);
  const text = isEmail && (where === "subject" || where === "body") ? work.content[where] : "";
  const words = marked ? text.slice(marked.start, marked.end) : "";

  const place = (): NewReport["place"] | undefined => {
    if (where === "missing") return null;
    if (where === "cells") return list.length > 0 ? { cells: list } : undefined;
    return marked && words.trim() ? { field: where, ...marked } : undefined;
  };
  const choose = (next: Where) => {
    setWhere(next);
    setMarked(undefined);
  };
  const places: Where[] = isEmail ? ["body", "subject", "missing"] : ["cells", "missing"];
  return (
    <FormDialog
      trigger={trigger}
      title={t("missed.report.title")}
      description={about}
      submit={t("missed.report.submit")}
      ready={place() !== undefined && note.trim() !== ""}
      onOpen={() => {
        choose(isEmail ? "body" : "cells");
        setCells("");
        setNote("");
      }}
      fields={["place", "note"]}
      send={async (form) => {
        const rule = String(form.get("rule") ?? "") || null;
        await send({ rule, place: place() ?? null, note });
        return t("missed.report.done");
      }}
      onDone={onDone}
    >
      {(wrong) => (
        <>
          <SelectField
            label={t("missed.report.where")}
            name="where"
            value={where}
            onChange={(event) => choose(event.target.value as Where)}
            options={places.map((value) => ({ value, text: t(`missed.report.places.${value}`) }))}
          />
          {isEmail && where !== "missing" && (
            <div className="grid gap-2">
              <TextAreaField
                key={where}
                label={t("missed.report.words")}
                hint={t("missed.report.wordsAbout")}
                // Not `readOnly`: browsers show no caret there, so the keyboard couldn't select.
                // What is typed is undone, because the value stays.
                aria-readonly
                inputMode="none"
                spellCheck={false}
                onChange={() => {}}
                className={where === "body" ? "max-h-60 min-h-40" : "min-h-0"}
                value={text}
                error={wrong("place") ? t("missed.report.wrongPlace") : undefined}
                onSelect={({ currentTarget }: SyntheticEvent<HTMLTextAreaElement>) => {
                  const { selectionStart: start, selectionEnd: end } = currentTarget;
                  // Leaving the box or clicking in it must not lose what was marked.
                  if (end > start) setMarked({ start, end });
                }}
              />
              <p role="status" className="text-sm wrap-anywhere">
                {words.trim() ? t("missed.report.marked", { words }) : t("missed.report.nothing")}
              </p>
            </div>
          )}
          {!isEmail && where === "cells" && (
            <div className="grid grid-cols-1 gap-2">
              <TextField
                label={t("missed.report.cells")}
                autoComplete="off"
                value={cells}
                error={wrong("place") ? t("missed.report.wrongCells") : undefined}
                onChange={(event) => setCells(event.target.value)}
              />
              <div className="max-h-72 min-w-0 overflow-auto">
                <Sheet
                  content={work.content}
                  marks={[{ id: "chosen", kind: "problem", cells: list }]}
                />
              </div>
            </div>
          )}
          <RuleChoice type={work.type} />
          <TextAreaField
            label={t("missed.report.note")}
            hint={t("missed.report.noteAbout")}
            value={note}
            error={wrong("note") ? t("work.share.noteTooLong") : undefined}
            onChange={(event) => setNote(event.target.value)}
          />
        </>
      )}
    </FormDialog>
  );
}

/** On its own, so that the playbook is only read once somebody opens the form. */
function RuleChoice({ type }: { type: AnyWork["type"] }) {
  const { t } = useTranslation();
  const { data: playbook } = useQuery(playbookQuery);
  const rules = (playbook?.rules ?? [])
    .filter(({ rule }) => rule.applies_to === type)
    .sort((a, b) => a.rule.title.localeCompare(b.rule.title));
  return (
    <SelectField
      label={t("missed.report.rule")}
      name="rule"
      options={[
        { value: "", text: t("missed.report.noRule") },
        ...rules.map(({ id, rule }) => ({ value: id, text: rule.title })),
      ]}
    />
  );
}
