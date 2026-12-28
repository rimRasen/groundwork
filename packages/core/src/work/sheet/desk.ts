/** What the steps of reading share: the cells, the firm's words, and the questions so far. */
import type { Found, Question } from "./answer.js";
import { type Choices, choicesOf, type SheetChoice } from "./choices.js";
import { written } from "./dates.js";
import { cellName, type Grid, gridOf, type Place, type SheetCell } from "./grid.js";
import { asLabel, byWord, type SheetWords } from "./words.js";

export const asText = (cell: SheetCell): string =>
  cell === null ? "" : typeof cell === "object" ? cell.date : String(cell);

export type Desk = {
  grid: Grid;
  /** The part this cell's text is a word for. */
  labelAt: (place: Place) => string | undefined;
  /** The column this cell's text is a word for. */
  columnOf: (place: Place) => string | undefined;
  /** The cell for an answer, with a date as the firm writes it. */
  show: (place: Place) => Found;
  ask: (question: Question) => void;
  questions: Question[];
  /** What a person answered to earlier questions. */
  choices: Choices;
};

export function deskFor(
  cells: SheetCell[][],
  words: SheetWords,
  choices: readonly SheetChoice[],
): Desk {
  const grid = gridOf(cells);
  const { others } = words;
  const parts = byWord(words.parts, others.parts, others.signoffs);
  const columns = byWord(words.columns, others.columns);
  const questions: Question[] = [];

  const wordAt = (known: Map<string, string>) => (place: Place) => {
    const value = grid.at(place);
    return typeof value === "string" ? known.get(asLabel(value)) : undefined;
  };
  const show = (place: Place): Found => {
    const value = grid.at(place);
    const shown = value && typeof value === "object" ? written(value.date, words.dates) : value;
    return { cell: cellName(place), value: shown };
  };
  return {
    ...{ grid, questions, show, choices: choicesOf(choices) },
    labelAt: wordAt(parts),
    columnOf: wordAt(columns),
    ask(question) {
      questions.push(question);
    },
  };
}
