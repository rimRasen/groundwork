/**
 * Parts with a label of their own: fields, sign-offs and the legend. A value stands beside its
 * label, or below a label that stands alone. Where the cells allow another reading, they ask.
 */
import type { Field, FoundDate, SheetParts, SignOff } from "./answer.js";
import { isDate } from "./dates.js";
import { asText, type Desk } from "./desk.js";
import type { Place } from "./grid.js";
import type { Labels } from "./labels.js";

type Sheet = { desk: Desk; labels: Labels };
const right = ({ row, column }: Place, by = 1): Place => ({ row, column: column + by });
const below = ({ row, column }: Place, by = 1): Place => ({ row: row + by, column });

/** Filled cells in the label's row that belong to nobody: perhaps its value, moved. */
const strays = ({ desk, labels }: Sheet, { row }: Place) =>
  desk.grid
    .filled(row)
    .map((column) => ({ row, column }))
    .filter((place) => !labels.isLabel(place) && !labels.isValue(place));

/** The label's neighbour is a word of the firm too: a label without a value, or the value? */
function hasLabelBeside({ desk, labels }: Sheet, name: string, label: Place): boolean {
  const pairs = [
    [label, right(label)],
    [right(label, -1), label],
  ] as const;
  const pair = pairs.find((places) => places.every(labels.isLabel));
  if (!pair) return false;
  const about = pair.map((place) => desk.labelAt(place) ?? name);
  // Answered for the first one: its value is somewhere else, so the second is a label.
  if (about.some((one) => desk.choices.cells(one, "value"))) return false;
  // Both labels come here with the same pair.
  const candidates = [desk.show(pair[1])];
  const isAsked = desk.questions.some(
    ({ why, candidates: [one] }) => why === "label_or_value" && one?.cell === candidates[0]?.cell,
  );
  if (!isAsked) desk.ask({ about, why: "label_or_value", candidates });
  return true;
}

function askForValue({ desk }: Sheet, name: string, places: Place[]) {
  desk.ask({ about: [name], why: "unclear_value", candidates: places.map(desk.show) });
}

/** The cells of the value: one beside the label, or a text of one or more rows below it. */
function cellsOfValue(sheet: Sheet, name: string, label: Place): Place[] | undefined {
  const { desk, labels } = sheet;
  const { at } = desk.grid;
  const beside = right(label);
  const next = below(label);
  if (at(beside)) {
    // More text under the value, with nothing under the label: the same text, or another?
    const goesOn = at(below(beside)) && !at(next) && !labels.isBoundary(next.row);
    // Or right after it, such as "Period end | 01.01.2026 | 31.12.2026".
    const second = right(label, 2);
    const more = [
      ...(goesOn ? [below(beside)] : []),
      ...(at(second) && !labels.isLabel(second) ? [second] : []),
    ];
    if (more.length === 0) return [beside];
    askForValue(sheet, name, [beside, ...more]);
    return undefined;
  }
  const others = strays(sheet, label);
  if (others.length > 0) {
    askForValue(sheet, name, others);
    return undefined;
  }
  if (isAboveLoneLabel(sheet, label)) {
    const about = [name, desk.labelAt(next) ?? name];
    desk.ask({ about, why: "label_or_value", candidates: [desk.show(next)] });
    return undefined;
  }
  const text = textBelow(sheet, label);
  if (text === "unclear") {
    const inColumn = rowsBelow(sheet, label);
    askForValue(sheet, name, inColumn.length > 0 ? inColumn : cellsBelow(sheet, label));
    return undefined;
  }
  return text;
}

const isAlone = ({ desk }: Sheet, { row }: Place) => desk.grid.filled(row).length === 1;

/** "Conclusion" and below it only "Client": another label without a value, or the text? */
function isAboveLoneLabel(sheet: Sheet, label: Place): boolean {
  const { isLabel } = sheet.labels;
  const next = below(label);
  const isInStack = isLabel(below(label, -1)) || isLabel(below(next));
  return !isInStack && isLabel(next) && isAlone(sheet, label) && isAlone(sheet, next);
}

/** Every filled cell below the label, down to the next label or the table. */
function cellsBelow({ desk, labels }: Sheet, label: Place): Place[] {
  const found: Place[] = [];
  for (let row = label.row + 1; row <= desk.grid.rows && !labels.isBoundary(row); row++) {
    for (const column of desk.grid.filled(row)) found.push({ row, column });
  }
  return found;
}
const rowsBelow = (sheet: Sheet, label: Place) =>
  cellsBelow(sheet, label).filter(({ column }) => column === label.column);

function textBelow(sheet: Sheet, label: Place): Place[] | "unclear" {
  const { desk, labels } = sheet;
  const isUnderLabel = labels.isLabel(below(label, -1));
  const found = rowsBelow(sheet, label);
  const [first] = found;
  if (!first) {
    const [other] = cellsBelow(sheet, label);
    // Text below, but in another column.
    if (other && (!isUnderLabel || other.row === label.row + 1)) return "unclear";
    // Nothing there. The mark for a missing text goes where the text would be.
    const isHeading = !isUnderLabel && !labels.isLabel(below(label)) && isAlone(sheet, label);
    return [isHeading ? below(label) : right(label)];
  }
  if (isUnderLabel) {
    // One of several labels with their values beside them. A row of two cells directly below is
    // another entry, with a label of its own that we don't know.
    const isNext = first.row === label.row + 1 && isAlone(sheet, first);
    return isNext ? "unclear" : [right(label)];
  }
  const last = found.at(-1) as Place;
  const isOneText =
    last.row - first.row === found.length - 1 && found.every((place) => isAlone(sheet, place));
  // Directly under the text comes another label, so it could also be a note between two labels.
  const isFollowed = labels.isBoundary(last.row + 1) || desk.grid.filled(last.row + 1).length > 0;
  return isOneText && !isFollowed ? found : "unclear";
}

export function readField(sheet: Sheet, name: string): Field | null {
  const { desk, labels } = sheet;
  const chosen = desk.choices.cells(name, "value")?.filter((place) => place !== null);
  const label = chosen ? labels.word(name) : labels.find(name);
  if (!label || (!chosen && hasLabelBeside(sheet, name, label))) return null;
  const isBlank = chosen?.length === 0;
  const places = isBlank ? [] : (chosen ?? cellsOfValue(sheet, name, label));
  if (!places) return null;
  if (isBlank) {
    // Something else may stand beside the label: that is why it was asked.
    const empty = desk.grid.at(right(label)) === null ? right(label) : below(label);
    return { label: desk.show(label).cell, cell: desk.show(empty).cell, value: null };
  }
  const { cell } = desk.show(label);
  const [first, ...more] = places.map(desk.show);
  if (!first) return null;
  if (more.length === 0) return { label: cell, ...first };
  const value = [first, ...more].map((found) => found.value).join("\n");
  return { label: cell, cell: first.cell, value, more_cells: more.map((found) => found.cell) };
}

/** What it means is filled in when all dates of the sheet are known (read-sheet.ts). */
const asDate = (desk: Desk, place: Place): FoundDate => ({ ...desk.show(place), means: null });

export function readSignOff(sheet: Sheet, name: string): SignOff | null {
  const { desk, labels } = sheet;
  const chosen = desk.choices.cells(name, "value");
  const label = chosen ? labels.word(name) : labels.find(name);
  if (!label || (!chosen && hasLabelBeside(sheet, name, label))) return null;
  if (chosen) return chosenSignOff(desk, label, chosen);
  const cells = initialsAndDate(sheet, label);
  if (Array.isArray(cells)) {
    askForValue(sheet, name, cells);
    return null;
  }
  return {
    label: desk.show(label).cell,
    initials: desk.show(cells.initials),
    date: asDate(desk, cells.date),
  };
}

/** A blank one gets the first cell beside the label that the other isn't in. */
function chosenSignOff(desk: Desk, label: Place, chosen: (Place | null)[]): SignOff {
  const [initials, date] = chosen;
  const isAt = (one: Place, other?: Place | null) =>
    one.row === other?.row && one.column === other.column;
  const free = [right(label), right(label, 2)].filter(
    (place) => !isAt(place, initials) && !isAt(place, date),
  );
  const blank = (place: Place | undefined) => ({
    ...desk.show(place ?? right(label)),
    value: null,
  });
  return {
    label: desk.show(label).cell,
    initials: initials ? desk.show(initials) : blank(free[0]),
    date: date
      ? asDate(desk, date)
      : { ...blank(initials ? free[0] : (free[1] ?? free[0])), means: null },
  };
}

/** The two cells after the label, in either order. Or, if that isn't certain, all it could be. */
function initialsAndDate(sheet: Sheet, label: Place) {
  const { desk, labels } = sheet;
  const { at, filled } = desk.grid;
  const text = (place: Place) => (labels.isLabel(place) ? "" : asText(at(place)));
  const isName = (place: Place) => text(place) !== "" && !/\d/.test(text(place));
  const isDay = (place: Place) => isDate(text(place));
  const [first, second] = [right(label), right(label, 2)];
  const inOrder = { initials: first, date: second };

  if (text(first) && text(second)) {
    if (isName(first) && !isName(second)) return inOrder;
    if (isName(second) && isDay(first)) return { initials: second, date: first };
    return [first, second];
  }
  // One is blank, or both. Then nothing else near the label may look like what is missing.
  const next = label.row + 1;
  const nearby = labels.isBoundary(next)
    ? []
    : filled(next).map((column) => ({ row: next, column }));
  const isNote = nearby.length > 1 && nearby[0]?.column === label.column;
  const doubts = [
    ...strays(sheet, label),
    ...(isNote ? [] : nearby.filter(({ column }) => Math.abs(column - label.column) <= 2)),
  ];
  const given = [first, second].filter((place) => text(place));
  if (doubts.length > 0) return [...given, ...doubts];
  if (!text(first) && !text(second)) return inOrder;
  if (isName(first) || isDay(second)) return inOrder;
  if (isDay(first)) return { initials: second, date: first };
  return given;
}

export function readLegend(sheet: Sheet): SheetParts["legend"] {
  const { desk, labels } = sheet;
  const chosen = desk.choices.cells("legend", "value")?.filter((place) => place !== null);
  const label = chosen ? labels.word("legend") : labels.find("legend");
  if (!label || (!chosen && hasLabelBeside(sheet, "legend", label))) return null;
  if (chosen) return legendOf(desk, label, chosen);
  const rows: Place[] = [];
  for (let row = label.row + 1; row <= desk.grid.rows && !labels.isBoundary(row); row++) {
    if (desk.grid.filled(row).length > 0) rows.push({ row, column: label.column });
  }
  if (!isLegend(sheet, label, rows)) {
    const cells = [label, ...rows].flatMap(({ row }) =>
      desk.grid.filled(row).map((column) => ({ row, column })),
    );
    const isOwn = ({ row, column }: Place) => row === label.row && column === label.column;
    askForValue(
      sheet,
      "legend",
      cells.filter((place) => !isOwn(place)),
    );
    return null;
  }
  return legendOf(desk, label, rows);
}

const legendOf = (desk: Desk, label: Place, rows: Place[]) => ({
  label: desk.show(label).cell,
  rows: [...rows]
    .sort((a, b) => a.row - b.row)
    .map((place) => ({
      ...{ row: place.row, symbol: desk.show(place), meaning: desk.show(right(place)) },
    })),
});

/** Rows without a gap, each with a mark (one word, as in the table) and what it means. */
function isLegend({ desk }: Sheet, label: Place, rows: Place[]): boolean {
  const { at, filled } = desk.grid;
  const [first, last] = [rows[0], rows.at(-1)];
  if (filled(label.row).length > 1) return false;
  if (!first || !last) return true;
  if (last.row - first.row !== rows.length - 1) return false;
  return rows.every((place) => {
    const isMark = at(place) !== null && !/\s/.test(asText(at(place)));
    const isMeant = at(right(place)) !== null || filled(place.row).length === 1;
    return isMark && isMeant;
  });
}
