/**
 * The uploaded sheet, read-only. Every cell carries its address (`data-cell="B11"`), so the
 * cells of a finding can be marked, empty ones too.
 */
import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import { useTranslation } from "react-i18next";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { amount } from "@/dates";
import { cn } from "@/lib/utils";
import type { MarkedCells } from "./marked-cells";
import { NUMBER, numbersOf } from "./marked-text";
import type { WorkpaperContent } from "./work-items";

const COLUMNS = ["A", "B", "C", "D", "E", "F"] as const;
type Value = string | number | null;
/** The row "9" of the template: the headings of the table. */
const TABLE_HEADER_ROW = 9;

type Kind = MarkedCells["kind"];
type OnChoose = (findingIds: string[]) => void;
/** What a cell gets besides its value: for a page that marks cells in its own way. */
export type CellExtras = (cell: string) => ComponentProps<"td"> & { "data-number"?: string };
/** The marks by the address of their cells. */
const Marks = createContext<{
  at: ReadonlyMap<string, MarkedCells[]>;
  onChoose?: OnChoose | undefined;
  extras?: CellExtras | undefined;
}>({ at: new Map() });

/** A problem has a solid border, a question a dashed one and a "?". */
const MARKED: Record<Kind, string> = {
  problem: "bg-amber-100 outline-amber-600 outline-solid",
  question: "bg-sky-50 outline-sky-700 outline-dashed",
};

type Props = {
  content: WorkpaperContent;
  marks?: MarkedCells[];
  onChoose?: OnChoose;
  extras?: CellExtras;
  /** For a sheet whose cells can be chosen with the arrow keys. */
  role?: "grid";
  label?: string;
};

export function Sheet({ content, marks = [], onChoose, extras, role, label }: Props) {
  const { t } = useTranslation();
  const { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion } =
    content;
  const top = [
    [t("work.sheet.client"), header.client],
    [t("work.sheet.periodEnd"), header.period_end],
    [t("work.sheet.reference"), header.reference],
    [t("work.sheet.title"), header.title],
    [t("work.sheet.objective"), header.objective],
  ];
  const at = new Map<string, MarkedCells[]>();
  for (const mark of marks) {
    for (const cell of mark.cells) at.set(cell, [...(at.get(cell) ?? []), mark]);
  }
  return (
    <Marks value={{ at, onChoose, extras }}>
      <Table
        aria-label={label ?? t("work.sheet.label")}
        className="min-w-[44rem] border"
        {...(role && { role })}
      >
        <TableHeader>
          <TableRow>
            <TableHead className={ROW_NUMBER}>
              <span className="sr-only">{t("work.sheet.row")}</span>
            </TableHead>
            {COLUMNS.map((column) => (
              <TableHead key={column} className="border-l bg-muted">
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {top.map(([label, value], i) => (
            <Row key={label} row={i + 1} values={[label ?? "", value ?? ""]} wide="B" />
          ))}
          <Row
            row={6}
            values={[t("work.sheet.preparedBy"), signoff.preparer.initials, signoff.preparer.date]}
          />
          <Row
            row={7}
            values={[t("work.sheet.reviewedBy"), signoff.reviewer.initials, signoff.reviewer.date]}
          />
          <Row
            row={TABLE_HEADER_ROW}
            isHeading
            className="font-medium"
            values={[
              t("work.sheet.description"),
              t("work.sheet.source"),
              t("work.sheet.perClient"),
              t("work.sheet.perAudit"),
              t("work.sheet.difference"),
              t("work.sheet.tick"),
            ]}
          />
          {lines.map(({ row, description, source, per_client, per_audit, difference, tick }) => (
            <Row
              key={row}
              row={row}
              values={[description, source, per_client, per_audit, difference, tick]}
            />
          ))}
          <Row
            row={totals.row}
            className="font-medium"
            values={[
              t("work.sheet.total"),
              "",
              totals.per_client,
              totals.per_audit,
              totals.difference,
              totals.tick,
            ]}
          />
          <Row
            row={trial_balance.row}
            values={[
              t("work.sheet.trialBalance"),
              trial_balance.reference,
              "",
              trial_balance.amount,
              "",
              trial_balance.tick,
            ]}
          />
          <Row
            row={unreconciled.row}
            values={[t("work.sheet.unreconciled"), "", "", unreconciled.amount]}
          />
          <Section>{t("work.sheet.legend")}</Section>
          {legend.map(({ row, symbol, meaning }) => (
            <Row key={row} row={row} values={[symbol, meaning]} wide="B" />
          ))}
          <Section>{t("work.sheet.conclusion")}</Section>
          <Row row={conclusion.row} values={[conclusion.text]} wide="A" />
        </TableBody>
      </Table>
    </Marks>
  );
}

const ROW_NUMBER = "w-10 bg-muted text-center text-muted-foreground";

type RowProps = {
  row: number;
  /** From column A on. The rest of the row is empty. */
  values: Value[];
  /** The column that takes the rest of the row, for long text. */
  wide?: "A" | "B";
  /** The template's own headings, which nobody fills in. */
  isHeading?: boolean;
  className?: string;
};

function Row({ row, values, wide, isHeading, className }: RowProps) {
  const { t } = useTranslation();
  const { at, onChoose, extras } = useContext(Marks);
  const last = wide ? COLUMNS.indexOf(wide) : COLUMNS.length - 1;
  return (
    <TableRow className={className}>
      <TableHead scope="row" className={ROW_NUMBER}>
        {row}
      </TableHead>
      {COLUMNS.slice(0, last + 1).map((column, i) => {
        const value = values[i] ?? "";
        const isNumber = typeof value === "number";
        const here = at.get(`${column}${row}`) ?? [];
        const mark = here.find(({ kind }) => kind === "problem")?.kind ?? here[0]?.kind;
        const number = numbersOf(here);
        const choose = () => onChoose?.(here.map(({ id }) => id));
        const {
          className: extra,
          children,
          ...more
        } = (!isHeading && extras?.(`${column}${row}`)) || {};
        return (
          <TableCell
            key={column}
            data-cell={`${column}${row}`}
            {...(wide === column ? { colSpan: COLUMNS.length - i } : {})}
            className={cn(
              "border-l align-top whitespace-pre-wrap",
              isNumber && "text-right tabular-nums",
              mark && "relative outline-2 -outline-offset-2 focus:ring-4 focus:ring-ring/50",
              mark && MARKED[mark],
              // Its conversation waits, or an admin decides about it: only the border stays.
              mark && here.every(({ look }) => look?.light) && "bg-transparent outline-1",
              here.some(({ look }) => look?.isChosen) && "outline-3",
              number && `${NUMBER} before:top-0.5 before:right-0.5`,
              number && mark === "question" && "before:right-4.5",
              extra,
            )}
            {...(mark ? { "data-kind": mark, tabIndex: -1, onClick: choose } : {})}
            {...(mark && {
              onKeyDown: (event) => {
                if (event.key === "Enter") choose();
              },
            })}
            {...(number && { "data-number": number })}
            {...more}
          >
            {isNumber ? amount(value) : value}
            {children}
            {mark && <span className="sr-only"> {t(`work.check.places.cell.${mark}`)}</span>}
            {mark === "question" && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 right-0.5 size-3.5 rounded-full bg-sky-700 text-center text-[10px] leading-3.5 font-bold text-white"
              >
                ?
              </span>
            )}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

/** The label above the legend and the conclusion. The API doesn't say which row it was in. */
function Section({ children }: { children: ReactNode }) {
  return (
    <TableRow>
      <TableHead className={ROW_NUMBER} />
      <TableCell colSpan={COLUMNS.length} className="border-l font-medium">
        {children}
      </TableCell>
    </TableRow>
  );
}
