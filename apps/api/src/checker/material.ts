/**
 * A work item as text for a model, and the way back: from words the model quotes to their
 * exact place in the work (M4.4).
 */
import {
  type Location,
  type Problem,
  placeOf,
  placesOf,
  type SheetLayout,
  type SheetPlaces,
  type Work,
  type WorkpaperContent,
} from "@groundwork/core";

/** Words of the junior inside the text. The rest is labels, which can't be evidence. */
type Piece = {
  start: number;
  end: number;
  location: Location;
  /** Workpapers only. */
  cell?: string;
};
export type Material = {
  type: Work["type"];
  /** The text to show. As long as `original`, so places are the same in both. */
  text: string;
  original: string;
  pieces: Piece[];
};

/** Without this a work text could close the <work> tag it is shown in. */
const defuseTags = (text: string) => text.replace(/<(?=\s*\/?\s*work\b)/gi, "‹");

export function materialOf(work: Work): Material {
  const pieces: Piece[] = [];
  let original = "";
  const label = (text: string) => {
    original += text;
  };
  const write = (value: string | number | null, location: Location, cell?: string) => {
    const start = original.length;
    original += value ?? "";
    if (original.length > start) {
      pieces.push({ start, end: original.length, location, ...(cell ? { cell } : {}) });
    }
  };

  if (work.type === "email") {
    const { to, subject, body, attachments } = work.content;
    label(`Email to: ${to.name} (${to.type})\nSubject: `);
    write(subject, "email.subject");
    label(`\nAttachments: ${attachments.join(", ") || "none"}\n\n`);
    write(body, "email.body");
  } else if (work.content.layout) {
    writeSheet(work.content, work.content.layout, label, write);
  } else {
    const { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion } =
      work.content;
    const field = (name: string, value: string, location: Location, cell: string) => {
      label(`${name}: `);
      write(value, location, cell);
      label("\n");
    };
    const signed = (name: string, row: 6 | 7, location: Location) => {
      const { initials, date } = row === 6 ? signoff.preparer : signoff.reviewer;
      label(`${name}: `);
      write(initials, location, `B${row}`);
      label(" ");
      write(date, location, `C${row}`);
      label("\n");
    };
    const amounts = (row: typeof totals, location: Location, tick: Location) => {
      write(row.per_client, location, `C${row.row}`);
      label(" | ");
      write(row.per_audit, location, `D${row.row}`);
      label(" | ");
      write(row.difference, location, `E${row.row}`);
      label(" | ");
      write(row.tick, tick, `F${row.row}`);
      label("\n");
    };

    field("Client", header.client, "wp.header", "B1");
    field("Period end", header.period_end, "wp.header", "B2");
    field("Workpaper", header.reference, "wp.header", "B3");
    field("Title", header.title, "wp.header", "B4");
    field("Objective", header.objective, "wp.header.objective", "B5");
    signed("Prepared by", 6, "wp.signoff.preparer");
    signed("Reviewed by", 7, "wp.signoff.reviewer");
    label("\nDescription | Source | Per client | Per audit | Difference | Tick\n");
    for (const line of lines) {
      write(line.description, "wp.lines", `A${line.row}`);
      label(" | ");
      write(line.source, "wp.lines", `B${line.row}`);
      label(" | ");
      amounts(line, "wp.lines", "wp.lines.tick");
    }
    label("Total | | ");
    amounts(totals, "wp.totals", "wp.totals");
    label("Per trial balance | ");
    write(trial_balance.reference, "wp.totals", `B${trial_balance.row}`);
    label(" | | ");
    write(trial_balance.amount, "wp.totals", `D${trial_balance.row}`);
    label(" | | ");
    write(trial_balance.tick, "wp.totals", `F${trial_balance.row}`);
    label("\nUnreconciled difference: ");
    write(unreconciled.amount, "wp.totals", `D${unreconciled.row}`);
    label("\n\nTick mark legend:\n");
    for (const entry of legend) {
      write(entry.symbol, "wp.legend", `A${entry.row}`);
      label(": ");
      write(entry.meaning, "wp.legend", `B${entry.row}`);
      label("\n");
    }
    label("\nConclusion: ");
    write(conclusion.text, "wp.conclusion", `A${conclusion.row}`);
  }
  return { type: work.type, text: defuseTags(original), original, pieces };
}

type Write = (value: string | number | null, location: Location, cell?: string) => void;

/**
 * A sheet in another layout, as the firm has it: its own labels, its parts from top to bottom
 * and its columns from left to right, and nothing it doesn't have (M17.5). Never for our
 * template, whose text has to stay the same to the letter: saved answers depend on it.
 */
function writeSheet(
  content: WorkpaperContent,
  layout: SheetLayout,
  label: (text: string) => void,
  write: Write,
): void {
  const { lines, legend, totals, trial_balance, unreconciled } = content;
  const { at, cell } = placesOf(content);
  const say = (name: string | undefined) => {
    const place = name === undefined ? undefined : at.get(name);
    if (place) write(place.value, place.location, place.cell);
  };
  const columns = Object.entries(layout.columns).sort(
    ([, a], [, b]) => placeOf(`${a.letter}1`).column - placeOf(`${b.letter}1`).column,
  );
  const row = (cells: (string | undefined)[]) => {
    cells.forEach((one, i) => {
      if (i > 0) label(" | ");
      say(one);
    });
    label("\n");
  };
  /** A row below the lines, with its label and what it has in each column. */
  const rowOfPart = (word: string, number: number) => {
    label(`${word}: `);
    row(columns.map(([, { letter }]) => valueCell(at, `${letter}${number}`)));
  };
  const field = (word: string, cells: (string | undefined)[]) => {
    label(`${word}: `);
    row(cells);
  };

  const blocks: { row: number; write: () => void }[] = [
    {
      row: layout.header_row,
      write() {
        label(`\n${columns.map(([, { word }]) => word).join(" | ")}\n`);
        for (const line of lines) row(columns.map(([name]) => cell(`lines.${name}`, line.row)));
      },
    },
  ];
  const add = (from: { label: string }, write: () => void) =>
    blocks.push({ row: placeOf(from.label).row, write });
  const rows = { totals, trial_balance, unreconciled };
  for (const [name, part] of Object.entries(layout.parts)) {
    if (!part) continue;
    if (name in rows) {
      add(part, () => rowOfPart(part.word, rows[name as keyof typeof rows].row));
    } else if (name === "legend") {
      add(part, () => {
        label(`\n${part.word}:\n`);
        for (const entry of legend) {
          say(cell("legend.symbol", entry.row));
          label(": ");
          say(cell("legend.meaning", entry.row));
          label("\n");
        }
      });
    } else if (name === "preparer" || name === "reviewer") {
      add(part, () => field(part.word, [cell(`${name}.initials`), cell(`${name}.date`)]));
    } else add(part, () => field(part.word, [cell(name)]));
  }
  for (const [name, own] of Object.entries(layout.own.fields)) {
    add(own, () => field(own.word, [cell(`own.${name}`)]));
  }
  for (const [name, own] of Object.entries(layout.own.signoffs)) {
    add(own, () => field(own.word, [cell(`own.${name}.initials`), cell(`own.${name}.date`)]));
  }
  for (const block of blocks.sort((a, b) => a.row - b.row)) block.write();
}

/** The cell, unless it holds the label of its row, which is already there. */
const valueCell = (at: SheetPlaces["at"], cell: string) =>
  at.get(cell)?.part.endsWith(".label") ? undefined : cell;

/**
 * Where the quoted words are, or undefined when the junior didn't write them. Whitespace
 * may differ, nothing else. If they are there several times, the rule's own part wins.
 */
export function locate(material: Material, quote: string, wanted: Location): Problem | undefined {
  const words = defuseTags(quote).trim().split(/\s+/).map(literal).join("\\s+");
  if (words === "") return undefined;
  // Whole words only: "it" is not in "with". Punctuation at the ends is free.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}](?=[\\p{L}\\p{N}]))${words}(?!(?<=[\\p{L}\\p{N}])[\\p{L}\\p{N}])`,
    "gu",
  );
  const isWanted = (piece: Piece) =>
    material.type === "email"
      ? (piece.location === "email.subject") === (wanted === "email.subject")
      : piece.location === wanted || piece.location.startsWith(`${wanted}.`);

  let elsewhere: Problem | undefined;
  for (const match of material.text.matchAll(pattern)) {
    const from = match.index;
    const to = from + match[0].length;
    const touched = material.pieces.filter((piece) => piece.start < to && piece.end > from);
    const own = touched.filter(isWanted);
    const found = own.length > 0 ? own : touched;
    // A span in an email lies in one text: the subject or the body.
    const pieces = material.type === "email" ? found.slice(0, 1) : found;
    const [first, last] = [pieces[0], pieces.at(-1)];
    if (!first || !last) continue;
    const start = Math.max(from, first.start);
    const end = Math.min(to, last.end);
    const problem: Problem = {
      location: own.length > 0 ? wanted : first.location,
      span:
        material.type === "email"
          ? { start: start - first.start, end: end - first.start }
          : { cells: pieces.flatMap(({ cell }) => cell ?? []) },
      quote: material.original.slice(start, end),
    };
    if (own.length > 0) return problem;
    elsewhere ??= problem;
  }
  return elsewhere;
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
