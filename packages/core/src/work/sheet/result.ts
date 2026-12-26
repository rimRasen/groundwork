/** Puts the answer together: what is open is left out, and what nobody used is named. */
import type { Found, SheetAnswer, SheetParts } from "./answer.js";
import type { Desk } from "./desk.js";

export function answerOf(desk: Desk, found: SheetParts, missing: string[]): SheetAnswer {
  const { questions } = desk;
  // Where only the firm's setting is unknown, the cells are certain.
  const open = new Set(questions.flatMap(({ about, options }) => (options ? [] : about)));
  const workpaper = withoutOpen(found, open);
  const not_found = missing.filter((name) => !open.has(name));
  const rest = { not_found, unused: unusedCells(desk, workpaper) };
  return questions.length === 0
    ? { answer: "read", workpaper, ...rest }
    : { answer: "ask", questions, so_far: workpaper, ...rest };
}

/** Leaves out all that a question is about, so that nobody can take it for read. */
function withoutOpen(parts: SheetParts, open: Set<string>): SheetParts {
  const { table, totals, others, other_signoffs } = parts;
  const without = <T extends object>(from: T) =>
    Object.fromEntries(Object.entries(from).filter(([name]) => !open.has(name))) as T;
  const kept = Object.entries(parts).map(([name, part]) => [name, open.has(name) ? null : part]);
  return {
    ...(Object.fromEntries(kept) as SheetParts),
    table: table && { ...table, columns: without(table.columns) },
    lines: open.has("lines")
      ? []
      : parts.lines.map((line) => ({ ...without(line), others: without(line.others) })),
    totals: totals && !open.has("totals") ? without(totals) : null,
    others: without(others),
    other_signoffs: without(other_signoffs),
  };
}

export function unusedCells({ grid, show }: Desk, workpaper: SheetParts): Found[] {
  const { table, ...parts } = workpaper;
  const headers = Object.values(table?.columns ?? {}).map((name) => `${name}${table?.header_row}`);
  const used = new Set([...headers, ...cellsIn(parts)]);
  const unused: Found[] = [];
  for (let row = 1; row <= grid.rows; row++) {
    for (const column of grid.filled(row)) {
      const found = show({ row, column });
      if (!used.has(found.cell)) unused.push(found);
    }
  }
  return unused;
}

/** The names of all cells in these parts. */
function cellsIn(part: unknown): string[] {
  if (Array.isArray(part)) return part.flatMap(cellsIn);
  if (!part || typeof part !== "object") return [];
  return Object.entries(part).flatMap(([key, one]) => {
    if (key === "cell" || key === "label") return [one as string];
    return key === "more_cells" ? (one as string[]) : cellsIn(one);
  });
}
