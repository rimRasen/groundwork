/**
 * One question about a sheet that wasn't clear (M17.6): the cells it can be about, with what
 * stands in them, and the part of the sheet around them. A part of a form; `sheet-answers.ts`
 * reads what was filled in.
 */
import type { SheetName } from "@groundwork/core";
import type { TFunction } from "i18next";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckField } from "@/components/check-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { amount, listOf, utcDate } from "@/dates";
import en from "@/locales/en.json";
import { SheetPiece } from "./sheet";
import {
  type AskedQuestion,
  type Asks,
  canHaveSeveral,
  dateChoices,
  type Problem,
  rowText,
  type Unclear,
  valuesBelow,
} from "./sheet-answers";

/** Where a name begins a line. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Not one that only this firm has. */
export const isOurs = (name: string): name is SheetName => Object.hasOwn(en.sheet.names, name);

/** What people call a part or column: our words, or the firm's for a part of its own. */
export const partName = (t: TFunction, name: string, word = name) =>
  isOurs(name) ? t(`sheet.names.${name}`) : t("sheet.own", { word });

type Props = {
  unclear: Unclear;
  /** The first one is 1. */
  number: number;
  problem: Problem | "refused" | undefined;
  onBack: (() => void) | undefined;
  onOtherFile: (() => void) | undefined;
};

export function SheetQuestion({ unclear, number, problem, onBack, onOtherFile }: Props) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const piece = useRef<HTMLDivElement>(null);
  const [question] = unclear.questions;
  // The one before is gone, and the focus with it.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest("[role=dialog]")?.scrollTo?.({ top: 0 });
    // On a small screen the columns in question can be out of sight.
    const cell = piece.current?.querySelector<HTMLElement>("[data-asked]");
    const table = cell?.closest("table")?.parentElement;
    if (cell && table) table.scrollLeft = cell.offsetLeft - table.clientWidth / 3;
  }, []);
  if (!question) return null;
  const { asks, candidates } = question;
  const isAsked = new Set(candidates.map(({ cell }) => cell));
  return (
    <div className="grid min-w-0 gap-4">
      <p className="text-sm text-muted-foreground">{t("sheet.ask.about")}</p>
      <div className="grid gap-1">
        <h3 ref={heading} tabIndex={-1} className="font-medium outline-none">
          <span className="block text-sm font-normal text-muted-foreground">
            {t("sheet.ask.step", { number })}
          </span>{" "}
          {titleOf(t, question)}
        </h3>
        <Help question={question} />
      </div>
      {unclear.around.length > 0 && (
        <div ref={piece} className="grid min-w-0 gap-1">
          <SheetPiece
            cells={unclear.around}
            label={t("sheet.ask.around")}
            extras={(cell) => ({
              ...(isAsked.has(cell) && { "data-asked": true }),
              className: isAsked.has(cell)
                ? "bg-sky-100 outline-2 -outline-offset-2 outline-sky-700 dark:bg-sky-900/60 dark:outline-sky-300"
                : "",
            })}
          />
          <p className="text-sm text-muted-foreground">{t("sheet.ask.aroundHelp")}</p>
        </div>
      )}
      {asks.map((asked, i) => (
        <Answer
          key={`${asked.about} ${asked.wants}`}
          {...{ question, asked, around: unclear.around, name: `a${i}` }}
          isAlone={asks.length === 1}
          wrong={typeof problem === "object" && problem.at === i ? problem.why : undefined}
        />
      ))}
      {problem === "refused" && (
        <p role="alert" className="text-sm text-destructive">
          {t("sheet.ask.refused")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {onBack && (
          <Button type="button" size="sm" variant="outline" onClick={onBack}>
            {t("sheet.ask.back")}
          </Button>
        )}
        {onOtherFile && (
          <Button type="button" size="sm" variant="outline" onClick={onOtherFile}>
            {t("sheet.ask.other")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Nobody can answer it here: the sheet has to be corrected. */
export const isAnswerable = ({ questions: [first] }: Unclear) =>
  first?.asks.every(({ wants }) => wants !== "correction") ?? false;

function titleOf(t: TFunction, { asks }: AskedQuestion): string {
  const [first] = asks;
  if (!first) return "";
  if (asks.length > 1) return t("sheet.ask.columns");
  return askText(t, first);
}

function askText(t: TFunction, asked: Asks): string {
  const { about, wants, word } = asked;
  const part = partName(t, about, word);
  if (wants === "sheet") return t("sheet.ask.sheets");
  if (wants === "header_row" || wants === "total") return t(`sheet.ask.${wants}`);
  if (wants === "lines") return t("sheet.ask.lines");
  if (wants === "correction") return t("sheet.ask.not_a_number");
  if (wants === "setting") return t(`sheet.ask.${about === "dates" ? "dates" : "difference"}`);
  if (wants === "column" || wants === "label") return t(`sheet.ask.${wants}`, { part });
  if (about === "legend") return t("sheet.ask.marks");
  return t(asked.isSignOff ? "sheet.ask.values" : "sheet.ask.value", { part });
}

function Help({ question: { asks } }: { question: AskedQuestion }) {
  const { t } = useTranslation();
  const [first] = asks;
  const wants = first?.wants;
  const about = {
    header_row: "sheet.ask.headerHelp",
    lines: "sheet.ask.linesHelp",
    column: "sheet.ask.columnsHelp",
    label: "sheet.ask.labelHelp",
    correction: "sheet.ask.not_a_numberHelp",
  } as const;
  const key = about[wants as keyof typeof about];
  return key ? <p className="text-sm">{t(key)}</p> : null;
}

type AnswerProps = {
  question: AskedQuestion;
  asked: Asks;
  around: Unclear["around"];
  name: string;
  /** The heading asks it already. */
  isAlone: boolean;
  wrong: Problem["why"] | undefined;
};

function Answer({ question, asked, around, name, isAlone, wrong }: AnswerProps) {
  const { t } = useTranslation();
  const [isAbsent, setAbsent] = useState(false);
  const { candidates, options = [] } = question;
  const { about, wants, word, isSignOff } = asked;
  const several = canHaveSeveral(asked);
  const legend = askText(t, asked);
  const hint =
    word && wants !== "total" && wants !== "label" ? t("sheet.ask.usually", { word }) : undefined;
  const said = (value: string | number | null) =>
    value === null || value === ""
      ? t("sheet.ask.empty")
      : typeof value === "number"
        ? amount(value)
        : value;
  const row = (cell: string) =>
    t("sheet.ask.row", {
      row: /\d+/.exec(cell)?.[0],
      text: rowText(around, cell).map(said).join(" · "),
    });
  const cellText = ({ cell, value }: (typeof candidates)[number]) =>
    t("sheet.ask.cell", { cell, text: said(value) });
  const cells = candidates.map((one) => ({ value: one.cell, text: cellText(one) }));
  /** The answers that the question itself brings along. */
  function offered(): Choice[] {
    if (wants === "sheet") return options.map((option) => ({ value: option, text: option }));
    if (wants === "setting") return settings(t, about, candidates[0]?.value);
    if (wants === "header_row" || wants === "total") {
      return candidates.map(({ cell }) => ({ value: cell, text: row(cell) }));
    }
    if (wants === "column") {
      return candidates.map((one) => {
        const values = valuesBelow(around, one.cell).map(said).join("; ");
        const more = values ? { more: t("sheet.ask.below", { values }) } : {};
        return { value: one.cell, text: cellText(one), ...more };
      });
    }
    if (!several || candidates.length < 2) return cells;
    const all = listOf(candidates.map(({ cell }) => cell));
    return [
      { value: "all", text: t("sheet.ask.all", { cells: all }) },
      ...candidates.map(({ cell, value }) => ({
        ...{ value: cell, text: t("sheet.ask.only", { cell, text: said(value) }) },
      })),
    ];
  }
  if (wants === "correction") return null;
  if (wants === "lines") {
    return (
      <fieldset className="grid gap-2">
        <legend className="sr-only">{legend}</legend>
        {candidates.map(({ cell }) => (
          <CheckField key={cell} label={row(cell)} name={name} value={cell} />
        ))}
      </fieldset>
    );
  }
  const example = candidates[0]?.cell ?? "B12";
  const group = { legend, hideLegend: isAlone, hint, wrong, example };
  const absent = asked.can_be_absent;
  if (isSignOff && wants === "value") {
    return (
      <div className="grid gap-4">
        {!isAbsent &&
          (["initials", "date"] as const).map((half) => (
            <Choices
              key={half}
              {...group}
              legend={t(`sheet.ask.${half}`)}
              hideLegend={false}
              hint={undefined}
              name={`${name}.${half}`}
              choices={[...cells, { value: "blank", text: t("sheet.ask.blank") }]}
              other="one"
            />
          ))}
        {absent && (
          <CheckField
            label={t("sheet.ask.absent")}
            name={name}
            value="absent"
            checked={isAbsent}
            onChange={(event) => setAbsent(event.target.checked)}
          />
        )}
      </div>
    );
  }
  const more: Choice[] = [
    ...(wants === "value" ? [{ value: "blank", text: t("sheet.ask.blank") }] : []),
    ...(absent
      ? [{ value: "absent", text: t("sheet.ask.absent"), more: t("sheet.ask.absentHelp") }]
      : []),
  ];
  return (
    <Choices
      {...group}
      name={name}
      choices={[...offered(), ...more]}
      other={asked.from === "any_cell" ? (several ? "several" : "one") : undefined}
    />
  );
}

function settings(t: TFunction, about: string, found: string | number | null | undefined) {
  if (about !== "dates") {
    return [
      { value: "per_client - per_audit", text: t("sheet.ask.clientFirst") },
      { value: "per_audit - per_client", text: t("sheet.ask.auditFirst") },
    ];
  }
  const written = String(found ?? "");
  return dateChoices(written).map(({ option, order, means }) => ({
    value: option,
    text: means
      ? t(`sheet.ask.${order}Means`, { written, date: utcDate(means) })
      : t(`sheet.ask.${order}`),
  }));
}

type Choice = { value: string; text: string; more?: string };
type ChoicesProps = {
  legend: string;
  hideLegend: boolean;
  hint: string | undefined;
  name: string;
  choices: Choice[];
  /** Cells that nobody offered can be typed. */
  other: "one" | "several" | undefined;
  wrong: Problem["why"] | undefined;
  example: string;
};

function Choices(props: ChoicesProps) {
  const { legend, hideLegend, hint, name, choices, other, wrong, example } = props;
  const { t } = useTranslation();
  const id = useId();
  const [chosen, setChosen] = useState<string>();
  const isWrong = wrong && { "aria-invalid": true, "aria-describedby": `${id}-error` };
  const radio = (value: string, text: string, more?: string, below?: ReactNode) => (
    <div key={value} className="flex items-start gap-2">
      <input
        id={`${id}-${value}`}
        type="radio"
        name={name}
        value={value}
        required
        className="mt-0.5 size-4 shrink-0"
        checked={chosen === value}
        onChange={() => setChosen(value)}
        {...(more && !isWrong && { "aria-describedby": `${id}-${value}-more` })}
        {...isWrong}
      />
      <div className="grid min-w-0 gap-1">
        <Label htmlFor={`${id}-${value}`} className="block leading-snug font-normal wrap-anywhere">
          {text}
        </Label>
        {more && (
          <p id={`${id}-${value}-more`} className="text-sm text-muted-foreground">
            {more}
          </p>
        )}
        {below}
      </div>
    </div>
  );
  const exampleOf = other === "several" ? `${example}, ${nextRow(example)}` : example;
  const typing = t(`sheet.ask.${other === "several" ? "otherCellsName" : "otherCellName"}`, {
    example: exampleOf,
  });
  const cellsOffered = choices.filter(({ value }) => value !== "blank" && value !== "absent");
  const rest = choices.filter((one) => !cellsOffered.includes(one));
  return (
    <fieldset className="grid gap-2">
      <legend className={hideLegend ? "sr-only" : "mb-1 text-sm font-medium"}>{legend}</legend>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {cellsOffered.map(({ value, text, more }) => radio(value, text, more))}
      {other &&
        radio(
          "other",
          t(other === "several" ? "sheet.ask.otherCells" : "sheet.ask.otherCell"),
          undefined,
          chosen === "other" && (
            <Input
              name={`${name}.other`}
              aria-label={typing}
              placeholder={typing}
              autoComplete="off"
              autoCapitalize="characters"
              required
              className="max-w-72"
              {...(wrong === "address" && isWrong)}
            />
          ),
        )}
      {rest.map(({ value, text, more }) => radio(value, text, more))}
      {wrong && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {t(`sheet.ask.${wrong}`, { example })}
        </p>
      )}
    </fieldset>
  );
}

const nextRow = (cell: string) => cell.replace(/\d+$/, (row) => String(Number(row) + 1));
