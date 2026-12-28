/**
 * Accepts a report with a fictional example of the same problem. Every field starts empty: a
 * copy of the work to edit would keep too much of it. The API refuses what repeats the work,
 * and stores nothing when the current checker finds the problem in the example.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { answer, api } from "@/api";
import { CheckField } from "@/components/check-fields";
import { FormDialog } from "@/components/form-dialog";
import { TextAreaField } from "@/components/text-area-field";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import { atFileField, FileField, readFile } from "@/components/work/file-field";
import { isAnswerable, SheetQuestion } from "@/components/work/sheet-question";
import { useSheetQuestions } from "@/components/work/use-sheet-questions";
import { type DecideProps, RuleField, unlessOver } from "./missed-card";
import { Repeated } from "./repeated";

const missedApi = api.admin["missed-problems"][":id"];

export function AddExample({ missed, title, rules, onDone }: DecideProps) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File>();
  const questions = useSheetQuestions();
  const { unclear, number, problem, back } = questions;
  const choose = (next: File | undefined) => {
    setFile(next);
    questions.forget();
  };
  const isEmail = missed.type === "email";
  const param = { id: missed.id };

  async function send(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const rule = text("rule");
    if (!isEmail) {
      const sheet = {
        ...{ rule, file: await readFile(file), cells: text("cells") },
        ...{ references: text("references"), initials: text("initials") },
      };
      return questions.send(form, (how) =>
        atFileField(answer(missedApi.workpaper.$put({ param, form: { ...sheet, ...how } }))),
      );
    }
    const example = {
      ...{ client: text("client") || null, recipient: text("recipient"), sender: text("sender") },
      ...{ subject: text("subject"), body: text("body"), quote: text("quote") || null },
      attachments: text("attachments")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      auditReportSigned: form.has("auditReportSigned"),
    };
    return answer(missedApi.$put({ param, json: { decision: "accepted", rule, example } }));
  }
  return (
    <FormDialog
      trigger={
        <Button aria-label={t("missed.example.openFor", { title })}>
          {t("missed.example.open")}
        </Button>
      }
      title={t("missed.example.title")}
      description={t("missed.example.about")}
      submit={t(unclear ? "sheet.ask.next" : "missed.example.submit")}
      wide={unclear !== undefined}
      ready={isEmail || (file !== undefined && (!unclear || isAnswerable(unclear)))}
      onOpen={() => choose(undefined)}
      fields={["file", "sheet", "cells", "example.quote"]}
      send={(form) =>
        unlessOver(
          t,
          send(form).then((result) =>
            t(
              "ruleApplied" in result && !result.ruleApplied
                ? "missed.example.doneNotApplied"
                : "missed.example.done",
            ),
          ),
        )
      }
      onDone={onDone}
    >
      {(wrong, error) => (
        <>
          {unclear && (
            <SheetQuestion
              key={number}
              {...{ unclear, number, problem }}
              onBack={back}
              onOtherFile={questions.forget}
            />
          )}
          <div className={unclear ? "hidden" : "grid gap-4"}>
            <p className="rounded-md border bg-muted px-3 py-2 text-sm">
              {t("missed.example.fictional")}
            </p>
            <RuleField missed={missed} rules={rules} />
            {isEmail ? (
              <EmailFields quoteIsWrong={wrong("example.quote")} />
            ) : (
              <>
                <p className="text-sm">{t("missed.example.sheet")}</p>
                <FileField error={error} onChoose={(chosen) => choose(chosen?.file)} />
                <TextField
                  label={t("missed.example.cells")}
                  name="cells"
                  autoComplete="off"
                  error={wrong("cells") ? t("missed.report.wrongCells") : undefined}
                />
                <TextField
                  label={t("missed.example.references")}
                  name="references"
                  autoComplete="off"
                />
                <TextField
                  label={t("missed.example.initials")}
                  name="initials"
                  autoComplete="off"
                />
              </>
            )}
          </div>
          <Repeated error={error} />
        </>
      )}
    </FormDialog>
  );
}

function EmailFields({ quoteIsWrong }: { quoteIsWrong: boolean }) {
  const { t } = useTranslation();
  const field = (name: "client" | "recipient" | "sender" | "subject", required = true) => (
    <TextField
      label={t(`missed.example.${name}`)}
      name={name}
      required={required}
      autoComplete="off"
    />
  );
  return (
    <>
      {field("client", false)}
      {field("recipient")}
      {field("sender")}
      {field("subject", false)}
      <TextAreaField
        label={t("missed.example.body")}
        name="body"
        required
        className="min-h-40"
        hint={t("missed.example.bodyAbout")}
      />
      <TextAreaField
        label={t("missed.example.quote")}
        name="quote"
        hint={t("missed.example.quoteAbout")}
        error={quoteIsWrong ? t("missed.example.quoteWrong") : undefined}
      />
      <TextAreaField
        label={t("missed.example.attachments")}
        name="attachments"
        hint={t("work.email.attachmentsAbout")}
      />
      <CheckField label={t("missed.example.signed")} name="auditReportSigned" />
    </>
  );
}
