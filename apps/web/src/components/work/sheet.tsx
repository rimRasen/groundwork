/**
 * The uploaded sheet, read-only. Every cell carries its address (`data-cell="B11"`), so M4.6
 * can mark the cells of a finding, empty ones too.
 */
import type { ReactNode } from "react";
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
import type { WorkpaperContent } from "./work-items";

const COLUMNS = ["A", "B", "C", "D", "E", "F"] as const;
type Value = string | number | null;
/** The row "9" of the template: the headings of the table. */
const TABLE_HEADER_ROW = 9;

export function Sheet({ content }: { content: WorkpaperContent }) {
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
  return (
    <Table aria-label={t("work.sheet.label")} className="min-w-[44rem] border">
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
  );
}

const ROW_NUMBER = "w-10 bg-muted text-center text-muted-foreground";

type RowProps = {
  row: number;
  /** From column A on. The rest of the row is empty. */
  values: Value[];
  /** The column that takes the rest of the row, for long text. */
  wide?: "A" | "B";
  className?: string;
};

function Row({ row, values, wide, className }: RowProps) {
  const last = wide ? COLUMNS.indexOf(wide) : COLUMNS.length - 1;
  return (
    <TableRow className={className}>
      <TableHead scope="row" className={ROW_NUMBER}>
        {row}
      </TableHead>
      {COLUMNS.slice(0, last + 1).map((column, i) => {
        const value = values[i] ?? "";
        const isNumber = typeof value === "number";
        return (
          <TableCell
            key={column}
            data-cell={`${column}${row}`}
            {...(wide === column ? { colSpan: COLUMNS.length - i } : {})}
            className={cn(
              "border-l align-top whitespace-pre-wrap",
              isNumber && "text-right tabular-nums",
            )}
          >
            {isNumber ? amount(value) : value}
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
