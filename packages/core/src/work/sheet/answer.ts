/** What the reader answers (M17.2). */
import type { SheetColumn } from "./words.js";

/** What stands in a cell. Null: the cell is there, and nobody filled it in. */
export type Found<Value = string | number | null> = {
  cell: string;
  value: Value;
  /** The other cells of a text that goes over several rows. */
  more_cells?: string[];
};
/** `means` is the day, 2027-01-08. Null when it is blank or can't be understood. */
export type FoundDate = Found & { means: string | null };
type Labelled = { label: string };
export type Field = Labelled & Found;
export type SignOff = Labelled & { initials: Found; date: FoundDate };
export type Row = { row: number; others: Record<string, Found> } & {
  [Column in SheetColumn]?: Found<
    Column extends "per_client" | "per_audit" | "difference"
      ? number | null
      : string | number | null
  >;
};
/** The amount is null when the row has none. */
type Balance = Labelled & { row: number; amount: Found<number> | null };

/** Null: not on the sheet, or part of a question. `not_found` and `questions` say which. */
export type SheetParts = {
  client: Field | null;
  title: Field | null;
  reference: Field | null;
  period_end: (Labelled & FoundDate) | null;
  objective: Field | null;
  conclusion: Field | null;
  preparer: SignOff | null;
  reviewer: SignOff | null;
  table: { header_row: number; columns: Record<string, string> } | null;
  lines: Row[];
  totals: (Labelled & Omit<Row, "others" | "description" | "source">) | null;
  trial_balance: (Balance & { reference?: Found; tick?: Found }) | null;
  unreconciled: Balance | null;
  legend: (Labelled & { rows: { row: number; symbol: Found; meaning: Found }[] }) | null;
  /** The firm's own parts, by the names it gave them. */
  others: Record<string, Field>;
  other_signoffs: Record<string, SignOff>;
};

export type Question = {
  /** The parts and columns that are open until this is answered. */
  about: string[];
  why:
    | "several_sheets" // more than one sheet of the file can be read
    | "unknown_header" // no row has two words of the firm's columns
    | "several_labels" // the word stands at several places
    | "label_or_value" // two labels side by side: is the second one the value of the first?
    | "unexpected_place" // the word stands where this part can't be read
    | "unclear_value" // it isn't certain which cells belong to the label
    | "unknown_column" // a column nobody can name, while a known one is missing
    | "no_total" // where the lines end is unknown
    | "line_or_sum" // a row such as "Total hotels" among the lines
    | "not_a_number"
    | "date_order"
    | "difference_sign";
  candidates: { cell: string; value: string | number | null }[];
  /** For what no cell can answer: the possible settings of the firm. */
  options?: readonly string[];
};

export type Refusal = "no_table" | "no_amounts" | "no_lines";

type Rest = {
  not_found: string[];
  /** Every filled cell that is in no part, also those a question names. */
  unused: { cell: string; value: string | number | null }[];
};
export type SheetAnswer =
  | ({ answer: "read"; workpaper: SheetParts } & Rest)
  /**
   * `so_far` is not a reading: where headers were mixed up, a part that no question names can hold
   * another part's value. So it has another name, and is only for showing beside the questions.
   */
  | ({ answer: "ask"; questions: Question[]; so_far: SheetParts } & Rest)
  | { answer: "refused"; why: Refusal };
